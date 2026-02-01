import express from 'express';
import Project from '../models/Project.js';
import Task from '../models/Task.js';
import { AppError } from '../middleware/errorHandler.js';

const router = express.Router();

// Get all projects
router.get('/', async (req, res, next) => {
  try {
    const projects = await Project.find({
      $or: [
        { owner: req.userId },
        { 'members.user': req.userId },
      ],
    })
      .populate('owner', 'username email avatar')
      .populate('members.user', 'username email avatar')
      .sort({ createdAt: -1 });

    res.json({ success: true, projects });
  } catch (error) {
    next(error);
  }
});

// Get single project
router.get('/:id', async (req, res, next) => {
  try {
    const project = await Project.findById(req.params.id)
      .populate('owner', 'username email avatar')
      .populate('members.user', 'username email avatar');

    if (!project) {
      throw new AppError('Project not found', 404);
    }

    res.json({ success: true, project });
  } catch (error) {
    next(error);
  }
});

// Create project
router.post('/', async (req, res, next) => {
  try {
    const project = await Project.create({
      ...req.body,
      owner: req.userId,
      members: [{ user: req.userId, role: 'owner' }],
    });

    await req.user.updateOne({ $inc: { 'stats.projectsCreated': 1 } });

    res.status(201).json({
      success: true,
      message: 'Project created successfully',
      project,
    });
  } catch (error) {
    next(error);
  }
});

// Update project
router.put('/:id', async (req, res, next) => {
  try {
    const project = await Project.findOneAndUpdate(
      { _id: req.params.id, owner: req.userId },
      req.body,
      { new: true, runValidators: true }
    );

    if (!project) {
      throw new AppError('Project not found or unauthorized', 404);
    }

    res.json({
      success: true,
      message: 'Project updated successfully',
      project,
    });
  } catch (error) {
    next(error);
  }
});

// Delete project
router.delete('/:id', async (req, res, next) => {
  try {
    const project = await Project.findOne({ _id: req.params.id, owner: req.userId });

    if (!project) {
      throw new AppError('Project not found or unauthorized', 404);
    }

    await Task.deleteMany({ project: project._id });
    await project.deleteOne();

    res.json({
      success: true,
      message: 'Project deleted successfully',
    });
  } catch (error) {
    next(error);
  }
});

// Add member to project
router.post('/:id/members', async (req, res, next) => {
  try {
    const { userId, role } = req.body;

    const project = await Project.findById(req.params.id);

    if (!project) {
      throw new AppError('Project not found', 404);
    }

    if (!project.owner.equals(req.userId)) {
      throw new AppError('Only project owner can add members', 403);
    }

    const memberExists = project.members.some(m => m.user.equals(userId));

    if (memberExists) {
      throw new AppError('User is already a member', 400);
    }

    project.members.push({ user: userId, role: role || 'member' });
    await project.save();

    res.json({
      success: true,
      message: 'Member added successfully',
      project,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
