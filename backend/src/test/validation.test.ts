import fs from 'fs';
import os from 'os';
import path from 'path';

const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-validation-test-'));
process.env.VIBE_DATA_DIR = testDataDir;
process.env.NODE_ENV = 'test';

import test from 'node:test';
import assert from 'node:assert/strict';
import { Request, Response, NextFunction } from 'express';
import {
  isValidPlatform,
  validatePlatform,
  validateNavigateBody,
  validateContactBody,
  validateIncomingMessageBody,
  validateSendMessageBody,
  validateSettingsBody,
  ALLOWED_PLATFORMS,
} from '../middleware/validation';

test.after(() => {
  try {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  } catch {}
});

function testMiddleware(
  middleware: (req: Request, res: Response, next: NextFunction) => void,
  reqOptions: {
    method?: string;
    url?: string;
    path?: string;
    body?: unknown;
    params?: Record<string, string>;
    query?: Record<string, string>;
  }
) {
  let statusCode: number | null = null;
  let responseData: unknown = null;
  let nextCalled = false;

  const req = {
    method: reqOptions.method || 'POST',
    url: reqOptions.url || '/',
    path: reqOptions.path || reqOptions.url || '/',
    body: reqOptions.body,
    params: reqOptions.params || {},
    query: reqOptions.query || {},
  } as unknown as Request;

  const res = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(data: unknown) {
      responseData = data;
      return this;
    },
  } as unknown as Response;

  const next = () => {
    nextCalled = true;
  };

  middleware(req, res, next);

  return {
    calledNext: nextCalled,
    statusCode,
    responseData,
  };
}

test('Platform checks: isValidPlatform and validatePlatform', () => {
  for (const p of ALLOWED_PLATFORMS) {
    assert.equal(isValidPlatform(p), true);
  }
  assert.equal(isValidPlatform('unsupported_app'), false);
  assert.equal(isValidPlatform(123), false);
  assert.equal(isValidPlatform(null), false);

  // validatePlatform passes for allowed platforms
  const okResult = testMiddleware(validatePlatform, {
    body: { platform: 'instagram' },
  });
  assert.equal(okResult.calledNext, true);

  // validatePlatform rejects disallowed platforms
  const badResult = testMiddleware(validatePlatform, {
    body: { platform: 'unknown_app' },
  });
  assert.equal(badResult.calledNext, false);
  assert.equal(badResult.statusCode, 400);
});

test('validateNavigateBody accepts allowed platforms and destinations', () => {
  // Valid platform only
  const platformRes = testMiddleware(validateNavigateBody, {
    body: { platform: 'whatsapp' },
  });
  assert.equal(platformRes.calledNext, true);

  // Valid HTTPS allowed host
  const hostRes = testMiddleware(validateNavigateBody, {
    body: { url: 'https://instagram.com/direct/inbox' },
  });
  assert.equal(hostRes.calledNext, true);

  const discordRes = testMiddleware(validateNavigateBody, {
    body: { url: 'https://discord.com/channels/@me' },
  });
  assert.equal(discordRes.calledNext, true);
});

test('validateNavigateBody rejects private IPs, loopback, and unlisted domains', () => {
  const forbiddenUrls = [
    'https://localhost:3000',
    'https://127.0.0.1:8080',
    'https://10.0.0.1/admin',
    'https://192.168.1.1',
    'https://172.16.0.1',
    'https://169.254.169.254/latest/meta-data',
    'https://internal-service.local',
    'https://database.internal',
    'https://random-unapproved-site.org',
    'http://instagram.com', // non-https
  ];

  for (const url of forbiddenUrls) {
    const res = testMiddleware(validateNavigateBody, {
      body: { url },
    });
    assert.equal(res.calledNext, false, `Expected url to be rejected: ${url}`);
    assert.equal(res.statusCode, 400);
  }

  // Missing body or neither url nor platform
  const emptyRes = testMiddleware(validateNavigateBody, { body: {} });
  assert.equal(emptyRes.calledNext, false);
  assert.equal(emptyRes.statusCode, 400);
});

test('validateContactBody validates contacts and tone bounds', () => {
  // Valid contact
  const valid = testMiddleware(validateContactBody, {
    method: 'POST',
    body: {
      name: 'Maya',
      platform: 'instagram',
      tone: { flirtiness: 50, humor: 80 },
      autoReplyTimerSec: 120,
    },
  });
  assert.equal(valid.calledNext, true);

  // Missing name on POST
  const missingName = testMiddleware(validateContactBody, {
    method: 'POST',
    body: { platform: 'instagram' },
  });
  assert.equal(missingName.calledNext, false);
  assert.equal(missingName.statusCode, 400);

  // Invalid tone range (> 100 or < 0)
  const badTone = testMiddleware(validateContactBody, {
    method: 'POST',
    body: {
      name: 'Maya',
      tone: { flirtiness: 150 },
    },
  });
  assert.equal(badTone.calledNext, false);
  assert.equal(badTone.statusCode, 400);

  // Negative timer
  const negativeTimer = testMiddleware(validateContactBody, {
    method: 'POST',
    body: {
      name: 'Maya',
      autoReplyTimerSec: -30,
    },
  });
  assert.equal(negativeTimer.calledNext, false);
  assert.equal(negativeTimer.statusCode, 400);
});

test('validateIncomingMessageBody and validateSendMessageBody check required fields', () => {
  // Valid incoming
  const validIncoming = testMiddleware(validateIncomingMessageBody, {
    body: { contactId: 'c-1', text: 'Hey there', platform: 'instagram' },
  });
  assert.equal(validIncoming.calledNext, true);

  // Missing contactId
  const missingContact = testMiddleware(validateIncomingMessageBody, {
    body: { text: 'Hey there' },
  });
  assert.equal(missingContact.calledNext, false);
  assert.equal(missingContact.statusCode, 400);

  // Missing text
  const missingText = testMiddleware(validateIncomingMessageBody, {
    body: { contactId: 'c-1', text: '   ' },
  });
  assert.equal(missingText.calledNext, false);
  assert.equal(missingText.statusCode, 400);

  // Valid send
  const validSend = testMiddleware(validateSendMessageBody, {
    body: { contactId: 'c-1', text: 'Reply text', platform: 'instagram' },
  });
  assert.equal(validSend.calledNext, true);
});

test('validateSettingsBody checks allowed providers and non-negative delays', () => {
  // Valid settings
  const valid = testMiddleware(validateSettingsBody, {
    body: {
      preferredProvider: 'gemini',
      filterExplicit: true,
      minDelaySeconds: 60,
      maxDelaySeconds: 300,
      emergencyStop: false,
    },
  });
  assert.equal(valid.calledNext, true);

  // Invalid provider
  const badProvider = testMiddleware(validateSettingsBody, {
    body: { preferredProvider: 'not_a_real_ai_provider' },
  });
  assert.equal(badProvider.calledNext, false);
  assert.equal(badProvider.statusCode, 400);

  // Negative delay
  const negativeMin = testMiddleware(validateSettingsBody, {
    body: { minDelaySeconds: -5 },
  });
  assert.equal(negativeMin.calledNext, false);
  assert.equal(negativeMin.statusCode, 400);
});

test('validates new provider settings and rejects invalid key and model types', () => {
  const valid = testMiddleware(validateSettingsBody, {
    body: {
      preferredProvider: 'qwen',
      mistralApiKey: '••••••••',
      qwenApiKey: 'fixture-qwen-key',
      deepseekApiKey: '',
      openaiModel: 'gpt-4o-mini',
      customInstructions: 'Write clearly.\nUse short paragraphs.',
    },
  });
  assert.equal(valid.calledNext, true);

  for (const body of [
    { mistralApiKey: { key: 'value' } },
    { deepseekApiKey: 'injected\r\nvalue' },
    { openaiApiKey: null },
    { openaiModel: '../other' },
    { qwenModel: 'qwen/../other' },
    { mistralModel: 'qwen with invalid spaces' },
    { customInstructions: 'x'.repeat(2001) },
  ]) {
    const invalid = testMiddleware(validateSettingsBody, { body });
    assert.equal(invalid.calledNext, false);
    assert.equal(invalid.statusCode, 400);
  }
});
