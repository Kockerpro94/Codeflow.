import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    type: {
      type: String,
      enum: [
        'task-assigned',
        'task-completed',
        'task-due-soon',
        'task-overdue',
        'project-invite',
        'comment-added',
        'mention',
        'achievement-earned',
        'workflow-completed',
        'ai-suggestion',
        'system',
      ],
      required: true,
    },
    title: {
      type: String,
      required: true,
    },
    message: {
      type: String,
      required: true,
    },
    link: {
      type: String,
    },
    relatedTo: {
      task: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Task',
      },
      project: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Project',
      },
      workflow: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Workflow',
      },
    },
    read: {
      type: Boolean,
      default: false,
    },
    readAt: {
      type: Date,
    },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high'],
      default: 'medium',
    },
  },
  { timestamps: true }
);

// Indexes for performance
notificationSchema.index({ recipient: 1, read: 1, createdAt: -1 });
notificationSchema.index({ 'relatedTo.task': 1 });
notificationSchema.index({ 'relatedTo.project': 1 });

const Notification = mongoose.model('Notification', notificationSchema);

export default Notification;
