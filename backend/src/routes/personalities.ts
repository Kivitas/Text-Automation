import { Router, Request, Response } from 'express';
import { db } from '../db';
import { personalityLibrary } from '../personalities/library';
import { PersonalityPreset } from '../types';
import { validateCustomPresetBody } from '../middleware/validation';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();

// GET /api/personalities
// Returns all presets (built-in 46+ + custom)
router.get(
  '/',
  asyncHandler(async (_req: Request, res: Response) => {
    const custom = await db.getPersonalityPresets();
    const all = personalityLibrary.getAllPresets(custom);
    res.json({ success: true, count: all.length, data: all });
  })
);

// GET /api/personalities/:id
router.get(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const id = req.params.id as string;
    const custom = await db.getPersonalityPresets();
    const preset = personalityLibrary.getPresetById(id, custom);
    if (!preset) {
      res.status(404).json({ success: false, error: `Personality preset '${id}' not found` });
      return;
    }
    res.json({ success: true, data: preset });
  })
);

// POST /api/personalities
// Create or update a custom personality preset
router.post(
  '/',
  validateCustomPresetBody,
  asyncHandler(async (req: Request, res: Response) => {
    const {
      id,
      name,
      category,
      description,
      behavioralRules,
      exampleReplies,
      preferredStrategies,
      defaultTone,
    } = req.body;

    if (!id || !name || !description) {
      res.status(400).json({ success: false, error: 'id, name, and description are required' });
      return;
    }

    const newPreset: PersonalityPreset = {
      id: id.toLowerCase().replace(/[^a-z0-9_]/g, '_'),
      name,
      category: category || 'custom',
      description,
      behavioralRules: Array.isArray(behavioralRules) ? behavioralRules : [],
      exampleReplies: Array.isArray(exampleReplies) ? exampleReplies : [],
      preferredStrategies: Array.isArray(preferredStrategies)
        ? preferredStrategies
        : ['casual_response'],
      defaultTone,
      isCustom: true,
    };

    const saved = await db.savePersonalityPreset(newPreset);
    res.status(201).json({ success: true, data: saved });
  })
);

// DELETE /api/personalities/:id
router.delete(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const id = req.params.id as string;
    const deleted = await db.deletePersonalityPreset(id);
    if (!deleted) {
      res.status(404).json({
        success: false,
        error: 'Custom personality preset not found or built-in preset cannot be deleted',
      });
      return;
    }
    res.json({ success: true, message: `Personality preset '${id}' deleted` });
  })
);

export default router;
