import fs from 'fs';
import os from 'os';
import path from 'path';

const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-logger-test-'));
process.env.VIBE_DATA_DIR = testDataDir;
process.env.NODE_ENV = 'test';

import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeUrl, sanitizeHeaders, sanitizeData, logger } from '../utils/logger';

test.after(() => {
  try {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  } catch {}
});

test('sanitizeUrl redacts sensitive query parameters', () => {
  const cases = [
    {
      input: 'https://api.vibe.dev/endpoint?token=super-secret-123',
      expected: 'https://api.vibe.dev/endpoint?token=[REDACTED]',
    },
    {
      input: 'https://api.vibe.dev/endpoint?api_key=my_key_abc&page=2',
      expected: 'https://api.vibe.dev/endpoint?api_key=[REDACTED]&page=2',
    },
    {
      input: 'https://api.vibe.dev/oauth?access_token=tok123&refresh_token=ref456',
      expected: 'https://api.vibe.dev/oauth?access_token=[REDACTED]&refresh_token=[REDACTED]',
    },
    {
      input: 'https://api.vibe.dev/login?password=mysecretpassword&user=test',
      expected: 'https://api.vibe.dev/login?password=[REDACTED]&user=test',
    },
    {
      input: 'https://api.vibe.dev/feed?filter=recent&limit=25',
      expected: 'https://api.vibe.dev/feed?filter=recent&limit=25',
    },
  ];

  for (const c of cases) {
    const result = sanitizeUrl(c.input);
    assert.equal(result, c.expected);
  }

  // Non-string or empty inputs
  assert.equal(sanitizeUrl(''), '');
  assert.equal(sanitizeUrl(null as unknown as string), null);
});

test('sanitizeHeaders redacts sensitive auth headers and cookies', () => {
  const headers = {
    'content-type': 'application/json',
    'accept': '*/*',
    'authorization': 'Bearer secret-bearer-token-12345',
    'x-vibe-api-key': 'admin-api-key-999',
    'cookie': 'session=session-secret-id',
    'set-cookie': 'refresh=refresh-token-val',
    'user-agent': 'Vibe-Agent/1.0',
  };

  const sanitized = sanitizeHeaders(headers);

  assert.equal(sanitized['content-type'], 'application/json');
  assert.equal(sanitized['accept'], '*/*');
  assert.equal(sanitized['user-agent'], 'Vibe-Agent/1.0');

  assert.equal(sanitized['authorization'], '[REDACTED]');
  assert.equal(sanitized['x-vibe-api-key'], '[REDACTED]');
  assert.equal(sanitized['cookie'], '[REDACTED]');
  assert.equal(sanitized['set-cookie'], '[REDACTED]');
});

test('sanitizeData recursively redacts objects, arrays, and URLs', () => {
  const sensitiveObj = {
    username: 'alice',
    apiKey: 'secret-key-to-hide',
    token: 'jwt.token.here',
    nested: {
      password: 'mypassword',
      safeParam: 'public-value',
      callbackUrl: 'https://auth.example.com/callback?secret=supersecret',
    },
    arrayItems: [
      { token: 'item-token-1', id: 1 },
      { id: 2, name: 'plain' },
    ],
  };

  const sanitized = sanitizeData(sensitiveObj) as typeof sensitiveObj;

  assert.equal(sanitized.username, 'alice');
  assert.equal(sanitized.apiKey, '[REDACTED]');
  assert.equal(sanitized.token, '[REDACTED]');
  assert.equal(sanitized.nested.password, '[REDACTED]');
  assert.equal(sanitized.nested.safeParam, 'public-value');
  assert.equal(
    sanitized.nested.callbackUrl,
    'https://auth.example.com/callback?secret=[REDACTED]'
  );
  assert.equal(sanitized.arrayItems[0].token, '[REDACTED]');
  assert.equal(sanitized.arrayItems[0].id, 1);
  assert.equal(sanitized.arrayItems[1].name, 'plain');
});

test('StructuredLogger emits redacted JSON entries without leaking secrets', () => {
  const logs: string[] = [];
  const originalLog = console.log;
  console.log = (msg: string) => {
    logs.push(msg);
  };

  try {
    logger.info('User authenticated with token https://auth.com?token=leak-secret', {
      user: 'alice',
      password: 'plaintext-password',
      meta: {
        authorization: 'Bearer secret-jwt',
      },
    });

    assert.equal(logs.length, 1);
    const parsed = JSON.parse(logs[0]);

    assert.equal(parsed.level, 'info');
    assert.ok(parsed.msg.includes('token=[REDACTED]'));
    assert.ok(!parsed.msg.includes('leak-secret'));

    assert.equal(parsed.context.password, '[REDACTED]');
    assert.equal(parsed.context.meta.authorization, '[REDACTED]');
    assert.equal(parsed.context.user, 'alice');
  } finally {
    console.log = originalLog;
  }
});

test('provider settings and authorization data stay out of logs', (t) => {
  const original = process.env.MISTRAL_API_KEY;
  process.env.MISTRAL_API_KEY = 'fixture-environment-key';
  t.after(() => {
    if (original === undefined) delete process.env.MISTRAL_API_KEY;
    else process.env.MISTRAL_API_KEY = original;
  });

  const cleaned = sanitizeData({
    mistralApiKey: 'fixture-mistral-key',
    qwen_api_key_ciphertext: 'fixture-ciphertext',
    deepseekApiKeyConfigured: true,
    nested: [{ openaiApiKey: 'fixture-openai-key' }],
    message: 'Connection failed with fixture-environment-key; x-api-key: fixture-api-header',
  });
  const serialized = JSON.stringify(cleaned);
  assert.doesNotMatch(serialized, /fixture-/);
  assert.match(serialized, /"deepseekApiKeyConfigured":true/);
});
