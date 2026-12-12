import { Router, Request, Response } from 'express';
import { db } from '../db';
import { rateLimiter } from '../automation/rateLimiter';
import { automationQueue } from '../automation/queue';
import { validateSettingsBody } from '../middleware/validation';
import { asyncHandler } from '../middleware/errorHandler';
import { CLOUD_AI_PROVIDERS } from '../../../shared/types';
import { AISettings } from '../types';
import { isMaskedProviderKey, PROVIDER_SECRET_FIELDS, SETTINGS_FIELDS } from '../utils/providerSettings';
import { redactCredentialText } from '../utils/credentialRedaction';
import { getCloudProviderApiKey, getOllamaConfiguration } from '../ai/providers';

const router = Router();
router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

const MASK = '••••••••';

export function maskSettings(settings: AISettings): Partial<AISettings> {
  const sanitized: Partial<AISettings> = {};
  const storedKeys = PROVIDER_SECRET_FIELDS.map((field) => settings[field]);
  for (const field of SETTINGS_FIELDS) {
    if (field.endsWith('ApiKey')) continue;
    const value = settings[field];
    if (value === undefined) continue;
    Object.assign(sanitized, {
      [field]: typeof value === 'string' ? redactCredentialText(value, storedKeys) : value,
    });
  }

  for (const provider of CLOUD_AI_PROVIDERS) {
    const key = getCloudProviderApiKey(settings, provider);
    if (key) sanitized[`${provider}ApiKey`] = MASK;
    sanitized[`${provider}Configured`] = Boolean(key);
    sanitized[`${provider}ApiKeyConfigured`] = Boolean(key);
    sanitized[`${provider}ApiKeyStored`] = Boolean(settings[`${provider}ApiKey`]?.trim());
  }
  const ollamaModel = getOllamaConfiguration()?.model;
  sanitized.ollamaModel = ollamaModel ? redactCredentialText(ollamaModel, storedKeys) : null;
  return sanitized;
}

export function pickSettingsUpdate(body: Partial<AISettings>): Partial<AISettings> {
  const updates: Partial<AISettings> = {};
  for (const field of SETTINGS_FIELDS) {
    const value = body[field];
    if (value === undefined) continue;
    const isCredential = field.endsWith('ApiKey');
    if (isCredential && typeof value === 'string' && isMaskedProviderKey(value)) continue;
    Object.assign(updates, {
      [field]: (isCredential || field.endsWith('Model')) && typeof value === 'string' ? value.trim() : value,
    });
  }
  return updates;
}

// GET /api/settings
router.get(
  '/',
  asyncHandler(async (_req: Request, res: Response) => {
    const settings = await db.getSettings();
    res.json({ success: true, data: maskSettings(settings) });
  })
);

// PUT /api/settings
router.put(
  '/',
  validateSettingsBody,
  asyncHandler(async (req: Request, res: Response) => {
    const updates = pickSettingsUpdate(req.body);

    const updated = await db.updateSettings(updates);

    if (req.body.emergencyStop !== undefined) {
      const isStopped = Boolean(req.body.emergencyStop);
      rateLimiter.setEmergencyStop(isStopped);
      if (isStopped) {
        automationQueue.cancelAll();
      } else {
        automationQueue.resume();
      }
    }

    res.json({ success: true, data: maskSettings(updated) });
  })
);

export default router;
