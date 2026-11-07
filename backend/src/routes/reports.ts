import { Router, Request, Response } from 'express';
import { db } from '../db';
import { reportGenerator } from '../reports/reportGenerator';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();

// GET /api/reports/:contactId
router.get(
  '/:contactId',
  asyncHandler(async (req: Request, res: Response) => {
    const period = req.query.period as string | undefined;
    const reports = await db.getReports(req.params.contactId as string, period);
    res.json({ success: true, data: reports });
  })
);

// POST /api/reports/generate (handles { contactId, period })
router.post(
  '/generate',
  asyncHandler(async (req: Request, res: Response) => {
    const contactId = (req.body?.contactId || req.body?.contact_id) as string;
    const period = (req.body?.period as 'daily' | 'weekly' | 'monthly' | 'yearly') || 'weekly';

    if (!contactId || typeof contactId !== 'string') {
      res.status(400).json({ success: false, error: 'contactId is required' });
      return;
    }

    const contact = await db.getContactById(contactId);
    if (!contact) {
      res.status(404).json({ success: false, error: 'Contact not found' });
      return;
    }

    const messages = await db.getMessages(contactId);
    const reportData = reportGenerator.generateReport(contact, messages, period);
    const saved = await db.saveReport(reportData);

    res.status(201).json({ success: true, data: saved });
  })
);

// POST /api/reports/:contactId/generate
router.post(
  '/:contactId/generate',
  asyncHandler(async (req: Request, res: Response) => {
    const contactId = req.params.contactId as string;
    const period = (req.body?.period as 'daily' | 'weekly' | 'monthly' | 'yearly') || 'weekly';

    const contact = await db.getContactById(contactId);
    if (!contact) {
      res.status(404).json({ success: false, error: 'Contact not found' });
      return;
    }

    const messages = await db.getMessages(contactId);
    const reportData = reportGenerator.generateReport(contact, messages, period);
    const saved = await db.saveReport(reportData);

    res.status(201).json({ success: true, data: saved });
  })
);

export default router;
