import mongoose from 'mongoose';

const workflowStepSchema = new mongoose.Schema({
  id: {
    type: String,
    required: true,
  },
  type: {
    type: String,
    enum: ['trigger', 'action', 'condition', 'ai-task'],
    required: true,
  },
  name: String,
  config: mongoose.Schema.Types.Mixed,
  position: {
    x: Number,
    y: Number,
  },
  connections: [
    {
      targetStepId: String,
      condition: String,
    },
  ],
});

const workflowSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: '',
    },
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    steps: [workflowStepSchema],
    status: {
      type: String,
      enum: ['draft', 'active', 'paused', 'archived'],
      default: 'draft',
    },
    trigger: {
      type: {
        type: String,
        enum: ['manual', 'schedule', 'event', 'webhook'],
        default: 'manual',
      },
      config: mongoose.Schema.Types.Mixed,
    },
    executions: {
      total: { type: Number, default: 0 },
      successful: { type: Number, default: 0 },
      failed: { type: Number, default: 0 },
      lastRun: Date,
    },
    tags: [String],
  },
  { timestamps: true }
);

// Indexes
workflowSchema.index({ project: 1 });
workflowSchema.index({ createdBy: 1 });
workflowSchema.index({ status: 1 });

const Workflow = mongoose.model('Workflow', workflowSchema);

export default Workflow;
