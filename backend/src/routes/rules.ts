import { Router, Request, Response } from 'express';
import { db } from '../db';
import { validateRuleBody } from '../middleware/validation';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();

// GET /api/rules
router.get(
  '/',
  asyncHandler(async (_req: Request, res: Response) => {
    const rules = await db.getRules();
    res.json({ success: true, data: rules });
  })
);

// GET /api/rules/:id
router.get(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const rule = await db.getRuleById(req.params.id as string);
    if (!rule) {
      res.status(404).json({ success: false, error: 'Rule not found' });
      return;
    }
    res.json({ success: true, data: rule });
  })
);

// POST /api/rules
router.post(
  '/',
  validateRuleBody,
  asyncHandler(async (req: Request, res: Response) => {
    const {
      name,
      pattern,
      isRegex,
      triggerContext,
      applicableStages,
      responseTemplates,
      explanation,
      priority,
      enabled,
    } = req.body;

    if (!name || !pattern || !responseTemplates) {
      res.status(400).json({
        success: false,
        error: 'Name, pattern, and responseTemplates are required',
      });
      return;
    }

    const newRule = await db.createRule({
      name,
      pattern,
      isRegex: isRegex ?? false,
      triggerContext: triggerContext || 'general',
      applicableStages: applicableStages || ['talking_stage', 'crush', 'dating'],
      responseTemplates: Array.isArray(responseTemplates) ? responseTemplates : [responseTemplates],
      explanation: explanation || 'Injects playful tension',
      priority: priority !== undefined ? Number(priority) : 50,
      enabled: enabled ?? true,
    });

    res.status(201).json({ success: true, data: newRule });
  })
);

// PUT /api/rules/:id
router.put(
  '/:id',
  validateRuleBody,
  asyncHandler(async (req: Request, res: Response) => {
    const updated = await db.updateRule(req.params.id as string, req.body);
    if (!updated) {
      res.status(404).json({ success: false, error: 'Rule not found' });
      return;
    }
    res.json({ success: true, data: updated });
  })
);

// DELETE /api/rules/:id
router.delete(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const deleted = await db.deleteRule(req.params.id as string);
    if (!deleted) {
      res.status(404).json({ success: false, error: 'Rule not found' });
      return;
    }
    res.json({ success: true, message: 'Rule deleted successfully' });
  })
);

export default router;
