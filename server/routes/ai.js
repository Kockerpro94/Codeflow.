import express from 'express';
import Anthropic from '@anthropic-ai/sdk';
import AIInteraction from '../models/AIInteraction.js';
import Task from '../models/Task.js';
import Project from '../models/Project.js';
import { aiRateLimiter } from '../middleware/rateLimiter.js';
import { AppError } from '../middleware/errorHandler.js';
import { v4 as uuidv4 } from 'uuid';

const router = express.Router();

// Initialize Anthropic client
const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

const AI_MODEL = process.env.AI_MODEL || 'claude-sonnet-4-20250514';
const MAX_TOKENS = parseInt(process.env.AI_MAX_TOKENS) || 4000;

// Apply rate limiting to all AI routes
router.use(aiRateLimiter);

// 1. Interactive Prompt Input - Send a prompt and get response
router.post('/chat', async (req, res, next) => {
  try {
    const { prompt, conversationId, context, settings } = req.body;

    if (!prompt || typeof prompt !== 'string') {
      throw new AppError('Prompt is required', 400);
    }

    const convId = conversationId || uuidv4();
    const startTime = Date.now();

    // Get conversation history for multi-turn conversations
    let conversationHistory = [];
    if (conversationId) {
      const previousInteractions = await AIInteraction.find({
        conversationId,
        user: req.userId,
      })
        .sort({ createdAt: 1 })
        .limit(10);

      conversationHistory = previousInteractions.flatMap((interaction) => [
        { role: 'user', content: interaction.prompt },
        { role: 'assistant', content: interaction.response },
      ]);
    }

    // Build context-aware system message
    let systemMessage = 'You are a helpful AI assistant integrated into CodeFlow AI, a task management and workflow automation platform.';

    if (context?.projectId) {
      const project = await Project.findById(context.projectId);
      if (project) {
        systemMessage += `\n\nCurrent Project Context: ${project.name} - ${project.description}`;
      }
    }

    if (context?.taskId) {
      const task = await Task.findById(context.taskId).populate('subtasks');
      if (task) {
        systemMessage += `\n\nCurrent Task Context: ${task.title} - Status: ${task.status}, Priority: ${task.priority}`;
      }
    }

    // Apply custom settings
    const maxTokens = settings?.maxTokens || MAX_TOKENS;
    const temperature = settings?.temperature || 1.0;

    // Call Anthropic API
    const response = await anthropic.messages.create({
      model: AI_MODEL,
      max_tokens: maxTokens,
      temperature: temperature,
      system: systemMessage,
      messages: [
        ...conversationHistory,
        {
          role: 'user',
          content: prompt,
        },
      ],
    });

    const aiResponse = response.content[0].text;
    const responseTime = Date.now() - startTime;

    // Format response based on user preference
    let formattedResponse = aiResponse;
    if (settings?.format) {
      formattedResponse = formatResponse(aiResponse, settings.format);
    }

    // Log interaction to database
    const interaction = await AIInteraction.create({
      user: req.userId,
      conversationId: convId,
      prompt,
      response: aiResponse,
      context: {
        project: context?.projectId,
        task: context?.taskId,
        type: context?.type || 'general',
      },
      metadata: {
        model: AI_MODEL,
        tokens: {
          input: response.usage.input_tokens,
          output: response.usage.output_tokens,
          total: response.usage.input_tokens + response.usage.output_tokens,
        },
        responseTime,
        format: settings?.format || 'text',
      },
    });

    // Update user stats
    await req.user.updateOne({ $inc: { 'stats.aiQueriesUsed': 1 } });

    res.json({
      success: true,
      conversationId: convId,
      response: formattedResponse,
      metadata: {
        tokens: response.usage,
        responseTime,
        model: AI_MODEL,
      },
      interactionId: interaction._id,
    });
  } catch (error) {
    console.error('AI Chat Error:', error);
    next(new AppError(error.message || 'AI request failed', 500));
  }
});

// 2. Multi-Turn Conversations - Get conversation history
router.get('/conversations/:conversationId', async (req, res, next) => {
  try {
    const { conversationId } = req.params;

    const interactions = await AIInteraction.find({
      conversationId,
      user: req.userId,
    })
      .sort({ createdAt: 1 })
      .select('-__v');

    res.json({
      success: true,
      conversationId,
      interactions,
      count: interactions.length,
    });
  } catch (error) {
    next(error);
  }
});

// 3. Get all conversations for user
router.get('/conversations', async (req, res, next) => {
  try {
    const conversations = await AIInteraction.aggregate([
      { $match: { user: req.userId } },
      {
        $group: {
          _id: '$conversationId',
          lastInteraction: { $max: '$createdAt' },
          messageCount: { $sum: 1 },
          firstPrompt: { $first: '$prompt' },
        },
      },
      { $sort: { lastInteraction: -1 } },
      { $limit: 50 },
    ]);

    res.json({
      success: true,
      conversations,
    });
  } catch (error) {
    next(error);
  }
});

// 4. Prompt Suggestions - Get AI-generated suggestions based on context
router.post('/suggestions', async (req, res, next) => {
  try {
    const { context, userInput } = req.body;

    let suggestions = [];

    // Context-based suggestions
    if (context?.type === 'task-related') {
      suggestions = [
        'Break down this task into subtasks',
        'Suggest a timeline for completing this task',
        'What are potential blockers for this task?',
        'Recommend team members for this task',
      ];
    } else if (context?.type === 'project-analysis') {
      suggestions = [
        'Analyze project progress and risks',
        'Suggest optimizations for project workflow',
        'Generate project status report',
        'Identify bottlenecks in the project',
      ];
    } else {
      suggestions = [
        'How can I improve my productivity?',
        'Help me prioritize my tasks',
        'Suggest a workflow for my team',
        'What are best practices for project management?',
      ];
    }

    // Add auto-complete suggestions based on partial input
    if (userInput && userInput.length > 3) {
      const relatedSuggestions = await AIInteraction.find({
        user: req.userId,
        prompt: { $regex: userInput, $options: 'i' },
      })
        .limit(3)
        .select('prompt -_id')
        .lean();

      suggestions = [
        ...suggestions,
        ...relatedSuggestions.map((s) => s.prompt),
      ];
    }

    // Remove duplicates
    suggestions = [...new Set(suggestions)];

    res.json({
      success: true,
      suggestions: suggestions.slice(0, 8),
    });
  } catch (error) {
    next(error);
  }
});

// 5. Save AI Response
router.post('/save/:interactionId', async (req, res, next) => {
  try {
    const { interactionId } = req.params;
    const { tags } = req.body;

    const interaction = await AIInteraction.findOneAndUpdate(
      { _id: interactionId, user: req.userId },
      {
        saved: true,
        ...(tags && { tags }),
      },
      { new: true }
    );

    if (!interaction) {
      throw new AppError('Interaction not found', 404);
    }

    res.json({
      success: true,
      message: 'Response saved successfully',
      interaction,
    });
  } catch (error) {
    next(error);
  }
});

// 6. Export AI Response
router.get('/export/:interactionId/:format', async (req, res, next) => {
  try {
    const { interactionId, format } = req.params;

    const interaction = await AIInteraction.findOne({
      _id: interactionId,
      user: req.userId,
    });

    if (!interaction) {
      throw new AppError('Interaction not found', 404);
    }

    let content, contentType, filename;

    switch (format.toLowerCase()) {
      case 'txt':
        content = `Prompt: ${interaction.prompt}\n\nResponse:\n${interaction.response}`;
        contentType = 'text/plain';
        filename = `ai-response-${interactionId}.txt`;
        break;

      case 'json':
        content = JSON.stringify(
          {
            prompt: interaction.prompt,
            response: interaction.response,
            timestamp: interaction.createdAt,
            metadata: interaction.metadata,
          },
          null,
          2
        );
        contentType = 'application/json';
        filename = `ai-response-${interactionId}.json`;
        break;

      case 'csv':
        content = `"Prompt","Response","Timestamp"\n"${interaction.prompt.replace(/"/g, '""')}","${interaction.response.replace(/"/g, '""')}","${interaction.createdAt}"`;
        contentType = 'text/csv';
        filename = `ai-response-${interactionId}.csv`;
        break;

      default:
        throw new AppError('Invalid export format. Use txt, json, or csv', 400);
    }

    // Mark as exported
    interaction.exported = true;
    await interaction.save();

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(content);
  } catch (error) {
    next(error);
  }
});

// 7. Provide Feedback on AI Response
router.post('/feedback/:interactionId', async (req, res, next) => {
  try {
    const { interactionId } = req.params;
    const { rating, helpful, comment } = req.body;

    const interaction = await AIInteraction.findOneAndUpdate(
      { _id: interactionId, user: req.userId },
      {
        userFeedback: {
          rating,
          helpful,
          comment,
        },
      },
      { new: true }
    );

    if (!interaction) {
      throw new AppError('Interaction not found', 404);
    }

    res.json({
      success: true,
      message: 'Feedback submitted successfully',
    });
  } catch (error) {
    next(error);
  }
});

// 8. Analytics - Get AI usage statistics
router.get('/analytics', async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;

    const matchStage = {
      user: req.userId,
    };

    if (startDate || endDate) {
      matchStage.createdAt = {};
      if (startDate) matchStage.createdAt.$gte = new Date(startDate);
      if (endDate) matchStage.createdAt.$lte = new Date(endDate);
    }

    const [stats, contextBreakdown, savedInteractions] = await Promise.all([
      // Overall statistics
      AIInteraction.aggregate([
        { $match: matchStage },
        {
          $group: {
            _id: null,
            totalInteractions: { $sum: 1 },
            totalTokens: { $sum: '$metadata.tokens.total' },
            avgResponseTime: { $avg: '$metadata.responseTime' },
            savedCount: {
              $sum: { $cond: ['$saved', 1, 0] },
            },
          },
        },
      ]),
      
      // Breakdown by context type
      AIInteraction.aggregate([
        { $match: matchStage },
        {
          $group: {
            _id: '$context.type',
            count: { $sum: 1 },
          },
        },
      ]),

      // Get saved interactions
      AIInteraction.find({ ...matchStage, saved: true })
        .sort({ createdAt: -1 })
        .limit(10)
        .select('prompt response createdAt tags'),
    ]);

    res.json({
      success: true,
      analytics: {
        overview: stats[0] || {
          totalInteractions: 0,
          totalTokens: 0,
          avgResponseTime: 0,
          savedCount: 0,
        },
        byContextType: contextBreakdown,
        recentSaved: savedInteractions,
      },
    });
  } catch (error) {
    next(error);
  }
});

// 9. Task-Aware AI - Generate task breakdown
router.post('/task-assist/:taskId', async (req, res, next) => {
  try {
    const { taskId } = req.params;
    const { action } = req.body;

    const task = await Task.findById(taskId).populate('project');

    if (!task) {
      throw new AppError('Task not found', 404);
    }

    let prompt = '';

    switch (action) {
      case 'breakdown':
        prompt = `Break down the following task into specific, actionable subtasks:\nTask: ${task.title}\nDescription: ${task.description}\nProvide 5-7 clear subtasks.`;
        break;
      case 'estimate':
        prompt = `Estimate the time required to complete this task:\nTask: ${task.title}\nDescription: ${task.description}\nProvide realistic time estimates in hours.`;
        break;
      case 'blockers':
        prompt = `Identify potential blockers and risks for this task:\nTask: ${task.title}\nDescription: ${task.description}\nList possible challenges and mitigation strategies.`;
        break;
      default:
        throw new AppError('Invalid action', 400);
    }

    const response = await anthropic.messages.create({
      model: AI_MODEL,
      max_tokens: MAX_TOKENS,
      messages: [{ role: 'user', content: prompt }],
    });

    const aiResponse = response.content[0].text;

    // Log interaction
    await AIInteraction.create({
      user: req.userId,
      conversationId: uuidv4(),
      prompt,
      response: aiResponse,
      context: {
        task: taskId,
        project: task.project?._id,
        type: 'task-related',
      },
      metadata: {
        model: AI_MODEL,
        tokens: {
          input: response.usage.input_tokens,
          output: response.usage.output_tokens,
          total: response.usage.input_tokens + response.usage.output_tokens,
        },
      },
    });

    res.json({
      success: true,
      task: {
        id: task._id,
        title: task.title,
      },
      action,
      response: aiResponse,
    });
  } catch (error) {
    next(error);
  }
});

// 10. Delete conversation
router.delete('/conversations/:conversationId', async (req, res, next) => {
  try {
    const { conversationId } = req.params;

    const result = await AIInteraction.deleteMany({
      conversationId,
      user: req.userId,
    });

    res.json({
      success: true,
      message: 'Conversation deleted successfully',
      deletedCount: result.deletedCount,
    });
  } catch (error) {
    next(error);
  }
});

// Helper function to format responses
function formatResponse(response, format) {
  switch (format) {
    case 'table':
      // Attempt to detect and format tabular data
      return response;
    case 'list':
      // Ensure list formatting
      return response;
    case 'code':
      // Wrap in code block if not already
      if (!response.includes('```')) {
        return `\`\`\`\n${response}\n\`\`\``;
      }
      return response;
    default:
      return response;
  }
}

export default router;
