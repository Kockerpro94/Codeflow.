import express from 'express';
import Workflow from '../models/Workflow.js';
import { AppError } from '../middleware/errorHandler.js';

const router = express.Router();

// Get all workflows
router.get('/', async (req, res, next) => {
  try {
    const workflows = await Workflow.find({ createdBy: req.userId })
      .populate('project', 'name')
      .sort({ createdAt: -1 });

    res.json({ success: true, workflows });
  } catch (error) {
    next(error);
  }
});

// Create workflow
router.post('/', async (req, res, next) => {
  try {
    const workflow = await Workflow.create({
      ...req.body,
      createdBy: req.userId,
    });

    res.status(201).json({
      success: true,
      message: 'Workflow created successfully',
      workflow,
    });
  } catch (error) {
    next(error);
  }
});

// Update workflow
router.put('/:id', async (req, res, next) => {
  try {
    const workflow = await Workflow.findOneAndUpdate(
      { _id: req.params.id, createdBy: req.userId },
      req.body,
      { new: true }
    );

    if (!workflow) {
      throw new AppError('Workflow not found', 404);
    }

    res.json({
      success: true,
      message: 'Workflow updated successfully',
      workflow,
    });
  } catch (error) {
    next(error);
  }
});

// Delete workflow
router.delete('/:id', async (req, res, next) => {
  try {
    const workflow = await Workflow.findOneAndDelete({
      _id: req.params.id,
      createdBy: req.userId,
    });

    if (!workflow) {
      throw new AppError('Workflow not found', 404);
    }

    res.json({
      success: true,
      message: 'Workflow deleted successfully',
    });
  } catch (error) {
    next(error);
  }
});

export default router;
