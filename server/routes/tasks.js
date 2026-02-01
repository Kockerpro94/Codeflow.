import express from 'express';
import Task from '../models/Task.js';
import Project from '../models/Project.js';
import Notification from '../models/Notification.js';
import { AppError } from '../middleware/errorHandler.js';

const router = express.Router();

// Get all tasks for user
router.get('/', async (req, res, next) => {
  try {
    const { projectId, status, priority, assignedTo, search, sortBy, order } = req.query;

    const query = {};

    // Filter by project
    if (projectId) {
      query.project = projectId;
    } else {
      // Get all projects user has access to
      const projects = await Project.find({
        $or: [
          { owner: req.userId },
          { 'members.user': req.userId },
        ],
      }).select('_id');
      query.project = { $in: projects.map(p => p._id) };
    }

    // Filters
    if (status) query.status = status;
    if (priority) query.priority = priority;
    if (assignedTo) query.assignedTo = assignedTo;
    
    // Search
    if (search) {
      query.$or = [
        { title: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
      ];
    }

    // Sorting
    const sort = {};
    if (sortBy) {
      sort[sortBy] = order === 'desc' ? -1 : 1;
    } else {
      sort.createdAt = -1;
    }

    const tasks = await Task.find(query)
      .populate('assignedTo', 'username email avatar')
      .populate('createdBy', 'username email')
      .populate('project', 'name color')
      .sort(sort)
      .lean();

    res.json({
      success: true,
      tasks,
      count: tasks.length,
    });
  } catch (error) {
    next(error);
  }
});

// Get single task
router.get('/:id', async (req, res, next) => {
  try {
    const task = await Task.findById(req.params.id)
      .populate('assignedTo', 'username email avatar')
      .populate('createdBy', 'username email avatar')
      .populate('project', 'name description color owner members')
      .populate('comments.user', 'username avatar')
      .populate('dependencies', 'title status');

    if (!task) {
      throw new AppError('Task not found', 404);
    }

    res.json({
      success: true,
      task,
    });
  } catch (error) {
    next(error);
  }
});

// Create new task
router.post('/', async (req, res, next) => {
  try {
    const taskData = {
      ...req.body,
      createdBy: req.userId,
    };

    // Verify project access
    const project = await Project.findById(taskData.project);
    if (!project) {
      throw new AppError('Project not found', 404);
    }

    const hasAccess = project.owner.equals(req.userId) ||
      project.members.some(m => m.user.equals(req.userId));

    if (!hasAccess) {
      throw new AppError('No access to this project', 403);
    }

    const task = await Task.create(taskData);

    // Update project statistics
    await Project.findByIdAndUpdate(project._id, {
      $inc: { 'statistics.totalTasks': 1, 'statistics.activeTasks': 1 },
    });

    // Create notification if task is assigned
    if (task.assignedTo && !task.assignedTo.equals(req.userId)) {
      await Notification.create({
        recipient: task.assignedTo,
        sender: req.userId,
        type: 'task-assigned',
        title: 'New Task Assigned',
        message: `You have been assigned to task: ${task.title}`,
        link: `/tasks/${task._id}`,
        relatedTo: { task: task._id, project: project._id },
      });

      // Emit socket event
      const io = req.app.get('io');
      io.to(task.assignedTo.toString()).emit('new-notification', {
        type: 'task-assigned',
        taskId: task._id,
      });
    }

    const populatedTask = await Task.findById(task._id)
      .populate('assignedTo', 'username email avatar')
      .populate('createdBy', 'username email avatar')
      .populate('project', 'name color');

    res.status(201).json({
      success: true,
      message: 'Task created successfully',
      task: populatedTask,
    });
  } catch (error) {
    next(error);
  }
});

// Update task
router.put('/:id', async (req, res, next) => {
  try {
    const task = await Task.findById(req.params.id);

    if (!task) {
      throw new AppError('Task not found', 404);
    }

    // Check if status changed to completed
    const wasCompleted = task.status === 'completed';
    const isNowCompleted = req.body.status === 'completed';

    const updatedTask = await Task.findByIdAndUpdate(
      req.params.id,
      { ...req.body },
      { new: true, runValidators: true }
    )
      .populate('assignedTo', 'username email avatar')
      .populate('createdBy', 'username email avatar')
      .populate('project', 'name color');

    // Handle completion
    if (!wasCompleted && isNowCompleted) {
      updatedTask.completedAt = new Date();
      await updatedTask.save();

      // Update project statistics
      await Project.findByIdAndUpdate(task.project, {
        $inc: {
          'statistics.completedTasks': 1,
          'statistics.activeTasks': -1,
        },
      });

      // Update user statistics
      if (task.assignedTo) {
        await req.user.updateOne({ $inc: { 'stats.tasksCompleted': 1 } });
      }

      // Create notification
      if (task.createdBy && !task.createdBy.equals(req.userId)) {
        await Notification.create({
          recipient: task.createdBy,
          sender: req.userId,
          type: 'task-completed',
          title: 'Task Completed',
          message: `Task "${task.title}" has been completed`,
          link: `/tasks/${task._id}`,
          relatedTo: { task: task._id, project: task.project },
        });
      }
    }

    // Emit socket event
    const io = req.app.get('io');
    io.to(task.project.toString()).emit('task-updated', {
      taskId: task._id,
      updates: req.body,
    });

    res.json({
      success: true,
      message: 'Task updated successfully',
      task: updatedTask,
    });
  } catch (error) {
    next(error);
  }
});

// Delete task
router.delete('/:id', async (req, res, next) => {
  try {
    const task = await Task.findById(req.params.id);

    if (!task) {
      throw new AppError('Task not found', 404);
    }

    await task.deleteOne();

    // Update project statistics
    await Project.findByIdAndUpdate(task.project, {
      $inc: {
        'statistics.totalTasks': -1,
        ...(task.status !== 'completed' && { 'statistics.activeTasks': -1 }),
        ...(task.status === 'completed' && { 'statistics.completedTasks': -1 }),
      },
    });

    res.json({
      success: true,
      message: 'Task deleted successfully',
    });
  } catch (error) {
    next(error);
  }
});

// Add comment to task
router.post('/:id/comments', async (req, res, next) => {
  try {
    const { text } = req.body;

    if (!text) {
      throw new AppError('Comment text is required', 400);
    }

    const task = await Task.findByIdAndUpdate(
      req.params.id,
      {
        $push: {
          comments: {
            user: req.userId,
            text,
          },
        },
      },
      { new: true }
    ).populate('comments.user', 'username avatar');

    if (!task) {
      throw new AppError('Task not found', 404);
    }

    // Create notification for task assignee
    if (task.assignedTo && !task.assignedTo.equals(req.userId)) {
      await Notification.create({
        recipient: task.assignedTo,
        sender: req.userId,
        type: 'comment-added',
        title: 'New Comment',
        message: `New comment on task: ${task.title}`,
        link: `/tasks/${task._id}`,
        relatedTo: { task: task._id, project: task.project },
      });
    }

    res.json({
      success: true,
      message: 'Comment added successfully',
      comments: task.comments,
    });
  } catch (error) {
    next(error);
  }
});

// Add/update subtask
router.post('/:id/subtasks', async (req, res, next) => {
  try {
    const { title } = req.body;

    if (!title) {
      throw new AppError('Subtask title is required', 400);
    }

    const task = await Task.findByIdAndUpdate(
      req.params.id,
      {
        $push: {
          subtasks: { title, completed: false },
        },
      },
      { new: true }
    );

    if (!task) {
      throw new AppError('Task not found', 404);
    }

    res.json({
      success: true,
      message: 'Subtask added successfully',
      subtasks: task.subtasks,
    });
  } catch (error) {
    next(error);
  }
});

// Toggle subtask completion
router.put('/:id/subtasks/:subtaskId', async (req, res, next) => {
  try {
    const { id, subtaskId } = req.params;
    const { completed } = req.body;

    const task = await Task.findById(id);

    if (!task) {
      throw new AppError('Task not found', 404);
    }

    const subtask = task.subtasks.id(subtaskId);

    if (!subtask) {
      throw new AppError('Subtask not found', 404);
    }

    subtask.completed = completed;
    if (completed) {
      subtask.completedAt = new Date();
      subtask.completedBy = req.userId;
    } else {
      subtask.completedAt = null;
      subtask.completedBy = null;
    }

    await task.save();

    res.json({
      success: true,
      message: 'Subtask updated successfully',
      subtasks: task.subtasks,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
