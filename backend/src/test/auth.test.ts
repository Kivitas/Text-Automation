import fs from 'fs';
import os from 'os';
import path from 'path';

const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-auth-test-'));
process.env.VIBE_DATA_DIR = testDataDir;
process.env.NODE_ENV = 'test';

import test from 'node:test';
import assert from 'node:assert/strict';
import { Request, Response } from 'express';
import { IncomingMessage } from 'http';
import { timingSafeCompare, authMiddleware, verifyWsAuth } from '../middleware/auth';

const originalApiKey = process.env.VIBE_API_KEY;
const originalNodeEnv = process.env.NODE_ENV;

test.after(() => {
  if (originalApiKey !== undefined) {
    process.env.VIBE_API_KEY = originalApiKey;
  } else {
    delete process.env.VIBE_API_KEY;
  }
  process.env.NODE_ENV = originalNodeEnv;
  try {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  } catch {}
});

function createMockReqRes(options: {
  method?: string;
  url?: string;
  path?: string;
  headers?: Record<string, string | string[] | undefined>;
}) {
  let statusCode = 200;
  let responseData: unknown = null;
  let nextCalled = false;

  const req = {
    method: options.method || 'GET',
    url: options.url || '/',
    originalUrl: options.url || '/',
    path: options.path || options.url || '/',
    headers: options.headers || {},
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

  return {
    req,
    res,
    next,
    getStatusCode: () => statusCode,
    getResponseData: () => responseData,
    wasNextCalled: () => nextCalled,
  };
}

function createMockWsReq(url?: string, headers?: Record<string, string | string[] | undefined>): IncomingMessage {
  return {
    url: url || '/',
    headers: headers || {},
  } as unknown as IncomingMessage;
}

test('timingSafeCompare evaluates equality in constant time', () => {
  assert.equal(timingSafeCompare('secret-key-123', 'secret-key-123'), true);
  assert.equal(timingSafeCompare('secret-key-123', 'secret-key-456'), false);
  assert.equal(timingSafeCompare('short', 'longer-secret'), false);
  assert.equal(timingSafeCompare('', ''), true);
  assert.equal(timingSafeCompare('a', ''), false);
  assert.equal(timingSafeCompare('', 'a'), false);
});

test('authMiddleware in open mode (no API key configured) allows requests', () => {
  delete process.env.VIBE_API_KEY;
  process.env.NODE_ENV = 'test';

  const { req, res, next, wasNextCalled } = createMockReqRes({
    method: 'GET',
    url: '/api/contacts',
  });

  authMiddleware(req, res, next);
  assert.equal(wasNextCalled(), true);
});

test('authMiddleware in closed mode exempts health check', () => {
  process.env.VIBE_API_KEY = 'test-secret-key-xyz';

  // GET /api/health without headers
  const mock1 = createMockReqRes({
    method: 'GET',
    url: '/api/health',
    path: '/api/health',
  });
  authMiddleware(mock1.req, mock1.res, mock1.next);
  assert.equal(mock1.wasNextCalled(), true);

  // GET /health without headers
  const mock2 = createMockReqRes({
    method: 'GET',
    url: '/health',
    path: '/health',
  });
  authMiddleware(mock2.req, mock2.res, mock2.next);
  assert.equal(mock2.wasNextCalled(), true);
});

test('authMiddleware in closed mode validates x-vibe-api-key and bearer authorization', () => {
  process.env.VIBE_API_KEY = 'test-secret-key-xyz';

  // Valid x-vibe-api-key
  const validApiKey = createMockReqRes({
    method: 'GET',
    url: '/api/contacts',
    headers: { 'x-vibe-api-key': 'test-secret-key-xyz' },
  });
  authMiddleware(validApiKey.req, validApiKey.res, validApiKey.next);
  assert.equal(validApiKey.wasNextCalled(), true);

  // Valid Authorization Bearer
  const validBearer = createMockReqRes({
    method: 'POST',
    url: '/api/messages/send',
    headers: { authorization: 'Bearer test-secret-key-xyz' },
  });
  authMiddleware(validBearer.req, validBearer.res, validBearer.next);
  assert.equal(validBearer.wasNextCalled(), true);

  // Missing credentials -> 401
  const missing = createMockReqRes({
    method: 'GET',
    url: '/api/contacts',
    headers: {},
  });
  authMiddleware(missing.req, missing.res, missing.next);
  assert.equal(missing.wasNextCalled(), false);
  assert.equal(missing.getStatusCode(), 401);

  // Invalid key -> 401
  const invalid = createMockReqRes({
    method: 'GET',
    url: '/api/contacts',
    headers: { 'x-vibe-api-key': 'wrong-password' },
  });
  authMiddleware(invalid.req, invalid.res, invalid.next);
  assert.equal(invalid.wasNextCalled(), false);
  assert.equal(invalid.getStatusCode(), 401);
});

test('verifyWsAuth validates WebSocket connections in open and closed modes', () => {
  // Open mode
  delete process.env.VIBE_API_KEY;
  process.env.NODE_ENV = 'test';
  assert.equal(verifyWsAuth(createMockWsReq('/ws')), true);

  // Closed mode
  process.env.VIBE_API_KEY = 'ws-secret-token-789';

  // Token query param ?token=...
  assert.equal(verifyWsAuth(createMockWsReq('/ws?token=ws-secret-token-789')), true);
  assert.equal(verifyWsAuth(createMockWsReq('/ws?other=123&token=ws-secret-token-789')), true);
  assert.equal(verifyWsAuth(createMockWsReq('/ws?token=wrong-token')), false);

  // x-vibe-api-key header
  assert.equal(verifyWsAuth(createMockWsReq('/ws', { 'x-vibe-api-key': 'ws-secret-token-789' })), true);
  assert.equal(verifyWsAuth(createMockWsReq('/ws', { 'x-vibe-api-key': 'invalid' })), false);

  // Bearer header
  assert.equal(verifyWsAuth(createMockWsReq('/ws', { authorization: 'Bearer ws-secret-token-789' })), true);
  assert.equal(verifyWsAuth(createMockWsReq('/ws', { authorization: 'Bearer bad' })), false);

  // Missing token/headers in closed mode
  assert.equal(verifyWsAuth(createMockWsReq('/ws')), false);
});
