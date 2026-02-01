import mongoose from 'mongoose';

const aiInteractionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    conversationId: {
      type: String,
      required: true,
      index: true,
    },
    prompt: {
      type: String,
      required: true,
    },
    response: {
      type: String,
      required: true,
    },
    context: {
      project: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Project',
      },
      task: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Task',
      },
      type: {
        type: String,
        enum: ['general', 'task-related', 'project-analysis', 'code-help', 'workflow', 'other'],
        default: 'general',
      },
    },
    metadata: {
      model: String,
      tokens: {
        input: Number,
        output: Number,
        total: Number,
      },
      responseTime: Number, // in milliseconds
      format: {
        type: String,
        enum: ['text', 'table', 'list', 'code', 'json'],
        default: 'text',
      },
    },
    userFeedback: {
      rating: {
        type: Number,
        min: 1,
        max: 5,
      },
      helpful: Boolean,
      comment: String,
    },
    saved: {
      type: Boolean,
      default: false,
    },
    exported: {
      type: Boolean,
      default: false,
    },
    tags: [String],
  },
  { timestamps: true }
);

// Indexes for analytics and performance
aiInteractionSchema.index({ user: 1, createdAt: -1 });
aiInteractionSchema.index({ conversationId: 1, createdAt: 1 });
aiInteractionSchema.index({ 'context.project': 1 });
aiInteractionSchema.index({ 'context.task': 1 });

const AIInteraction = mongoose.model('AIInteraction', aiInteractionSchema);

export default AIInteraction;
