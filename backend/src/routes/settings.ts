import { Router, Request, Response } from 'express';
import { db } from '../db';
import { rateLimiter } from '../automation/rateLimiter';
import { automationQueue } from '../automation/queue';
import { validateSettingsBody } from '../middleware/validation';
import { asyncHandler } from '../middleware/errorHandler';
import { AISettings } from '../types';
import { getOllamaConfiguration } from '../ai/providers';

const router = Router();

function maskApiKey(key?: string): string | undefined {
  if (!key || typeof key !== 'string') return key;
  const trimmed = key.trim();
  if (!trimmed) return trimmed;
  const last4 = trimmed.length >= 4 ? trimmed.slice(-4) : trimmed;
  return `••••${last4}`;
}

export function maskSettings(settings: AISettings) {
  const sanitized: any = { ...settings };
  // Never return ciphertext or keyId fields to callers
  delete sanitized.gemini_api_key_ciphertext;
  delete sanitized.openrouter_api_key_ciphertext;
  delete sanitized.anthropic_api_key_ciphertext;
  delete sanitized.encryption_key_id;
  delete sanitized.geminiApiKeyCiphertext;
  delete sanitized.openrouterApiKeyCiphertext;
  delete sanitized.anthropicApiKeyCiphertext;
  delete sanitized.encryptionKeyId;
  delete sanitized.keyId;

  const geminiConfigured = Boolean(sanitized.geminiApiKey && sanitized.geminiApiKey.trim());
  const openrouterConfigured = Boolean(sanitized.openrouterApiKey && sanitized.openrouterApiKey.trim());
  const anthropicConfigured = Boolean(sanitized.anthropicApiKey && sanitized.anthropicApiKey.trim());

  return {
    ...sanitized,
    geminiApiKey: maskApiKey(sanitized.geminiApiKey),
    openrouterApiKey: maskApiKey(sanitized.openrouterApiKey),
    anthropicApiKey: maskApiKey(sanitized.anthropicApiKey),
    geminiConfigured,
    openrouterConfigured,
    anthropicConfigured,
    geminiApiKeyConfigured: geminiConfigured,
    openrouterApiKeyConfigured: openrouterConfigured,
    anthropicApiKeyConfigured: anthropicConfigured,
    ollamaModel: getOllamaConfiguration()?.model ?? null,
  };
}

function isMaskedKey(val: unknown): boolean {
  if (typeof val !== 'string') return false;
  return val.includes('••••') || /^•+/.test(val) || /^\*+/.test(val);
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
    const updates: Partial<AISettings> = { ...req.body };

    // Ignore masked API keys so real keys are never overwritten by masks
    if (isMaskedKey(updates.geminiApiKey)) delete updates.geminiApiKey;
    if (isMaskedKey(updates.openrouterApiKey)) delete updates.openrouterApiKey;
    if (isMaskedKey(updates.anthropicApiKey)) delete updates.anthropicApiKey;

    // Never accept ciphertext or keyId fields from caller PUT body
    delete (updates as any).gemini_api_key_ciphertext;
    delete (updates as any).openrouter_api_key_ciphertext;
    delete (updates as any).anthropic_api_key_ciphertext;
    delete (updates as any).encryption_key_id;
    delete (updates as any).geminiApiKeyCiphertext;
    delete (updates as any).openrouterApiKeyCiphertext;
    delete (updates as any).anthropicApiKeyCiphertext;
    delete (updates as any).encryptionKeyId;
    delete (updates as any).keyId;

    // The Ollama endpoint and model come from the server environment.
    delete updates.ollamaModel;

    // Remove synthetic configured flags if passed in body
    delete updates.geminiConfigured;
    delete updates.openrouterConfigured;
    delete updates.anthropicConfigured;
    delete updates.geminiApiKeyConfigured;
    delete updates.openrouterApiKeyConfigured;
    delete updates.anthropicApiKeyConfigured;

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
