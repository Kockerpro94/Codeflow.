import express from 'express';
import Task from '../models/Task.js';
import Project from '../models/Project.js';
import AIInteraction from '../models/AIInteraction.js';
import { AppError } from '../middleware/errorHandler.js';

const router = express.Router();

// Get dashboard analytics
router.get('/dashboard', async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;

    const dateFilter = {};
    if (startDate || endDate) {
      dateFilter.createdAt = {};
      if (startDate) dateFilter.createdAt.$gte = new Date(startDate);
      if (endDate) dateFilter.createdAt.$lte = new Date(endDate);
    }

    // Get user's projects
    const projects = await Project.find({
      $or: [
        { owner: req.userId },
        { 'members.user': req.userId },
      ],
    }).select('_id');

    const projectIds = projects.map(p => p._id);

    // Task statistics
    const [taskStats, tasksByStatus, tasksByPriority, recentTasks] = await Promise.all([
      Task.aggregate([
        {
          $match: {
            project: { $in: projectIds },
            ...dateFilter,
          },
        },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            completed: {
              $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] },
            },
            inProgress: {
              $sum: { $cond: [{ $eq: ['$status', 'in-progress'] }, 1, 0] },
            },
            overdue: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $lt: ['$dueDate', new Date()] },
                      { $ne: ['$status', 'completed'] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]),

      Task.aggregate([
        { $match: { project: { $in: projectIds }, ...dateFilter } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),

      Task.aggregate([
        { $match: { project: { $in: projectIds }, ...dateFilter } },
        { $group: { _id: '$priority', count: { $sum: 1 } } },
      ]),

      Task.find({ project: { $in: projectIds } })
        .sort({ createdAt: -1 })
        .limit(5)
        .populate('project', 'name color')
        .populate('assignedTo', 'username avatar'),
    ]);

    // Project statistics
    const projectStats = await Project.aggregate([
      {
        $match: {
          $or: [
            { owner: req.userId },
            { 'members.user': req.userId },
          ],
          ...dateFilter,
        },
      },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          active: {
            $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] },
          },
          completed: {
            $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] },
          },
          avgProgress: { $avg: '$progress' },
        },
      },
    ]);

    // AI usage stats
    const aiStats = await AIInteraction.aggregate([
      { $match: { user: req.userId, ...dateFilter } },
      {
        $group: {
          _id: null,
          totalQueries: { $sum: 1 },
          totalTokens: { $sum: '$metadata.tokens.total' },
          avgResponseTime: { $avg: '$metadata.responseTime' },
        },
      },
    ]);

    // Productivity trends (last 7 days)
    const last7Days = new Date();
    last7Days.setDate(last7Days.getDate() - 7);

    const productivityTrend = await Task.aggregate([
      {
        $match: {
          project: { $in: projectIds },
          completedAt: { $gte: last7Days },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$completedAt' },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    res.json({
      success: true,
      analytics: {
        tasks: taskStats[0] || {
          total: 0,
          completed: 0,
          inProgress: 0,
          overdue: 0,
        },
        tasksByStatus,
        tasksByPriority,
        projects: projectStats[0] || {
          total: 0,
          active: 0,
          completed: 0,
          avgProgress: 0,
        },
        ai: aiStats[0] || {
          totalQueries: 0,
          totalTokens: 0,
          avgResponseTime: 0,
        },
        productivityTrend,
        recentTasks,
      },
    });
  } catch (error) {
    next(error);
  }
});

// Get project-specific analytics
router.get('/project/:projectId', async (req, res, next) => {
  try {
    const { projectId } = req.params;

    const project = await Project.findById(projectId);
    if (!project) {
      throw new AppError('Project not found', 404);
    }

    const tasks = await Task.find({ project: projectId });

    const analytics = {
      totalTasks: tasks.length,
      completedTasks: tasks.filter(t => t.status === 'completed').length,
      inProgressTasks: tasks.filter(t => t.status === 'in-progress').length,
      overdueTasks: tasks.filter(
        t => t.dueDate < new Date() && t.status !== 'completed'
      ).length,
      avgCompletionTime: 0,
    };

    res.json({
      success: true,
      project: {
        id: project._id,
        name: project.name,
      },
      analytics,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
