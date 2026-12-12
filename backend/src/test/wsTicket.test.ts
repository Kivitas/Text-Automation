import fs from 'fs';
import os from 'os';
import path from 'path';

const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-wsticket-test-'));
process.env.VIBE_DATA_DIR = testDataDir;
process.env.NODE_ENV = 'test';

import test from 'node:test';
import assert from 'node:assert/strict';
import { IncomingMessage } from 'http';
import { Request, Response } from 'express';
import {
  WsTicketManager,
  wsTicketManager,
  TicketRateLimitError,
} from '../utils/wsTicket';
import {
  verifyWsAuth,
  isAllowedOrigin,
  authMiddleware,
} from '../middleware/auth';
import { sanitizeUrl, sanitizeData } from '../utils/logger';
import authRouter from '../routes/auth';

const originalApiKey = process.env.VIBE_API_KEY;
const originalNodeEnv = process.env.NODE_ENV;
const originalWsLegacy = process.env.WS_ALLOW_LEGACY_TOKEN;
const originalAllowedOrigins = process.env.ALLOWED_ORIGINS;

test.after(() => {
  if (originalApiKey !== undefined) {
    process.env.VIBE_API_KEY = originalApiKey;
  } else {
    delete process.env.VIBE_API_KEY;
  }
  process.env.NODE_ENV = originalNodeEnv;
  if (originalWsLegacy !== undefined) {
    process.env.WS_ALLOW_LEGACY_TOKEN = originalWsLegacy;
  } else {
    delete process.env.WS_ALLOW_LEGACY_TOKEN;
  }
  if (originalAllowedOrigins !== undefined) {
    process.env.ALLOWED_ORIGINS = originalAllowedOrigins;
  } else {
    delete process.env.ALLOWED_ORIGINS;
  }
  try {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  } catch {}
});

function createMockWsReq(
  url?: string,
  headers?: Record<string, string | string[] | undefined>
): IncomingMessage {
  return {
    url: url || '/',
    headers: headers || {},
  } as unknown as IncomingMessage;
}

function createMockReqRes(options: {
  method?: string;
  url?: string;
  ip?: string;
  headers?: Record<string, string | string[] | undefined>;
}) {
  let statusCode = 200;
  let responseData: unknown = null;
  let nextCalled = false;

  const req = {
    method: options.method || 'POST',
    url: options.url || '/ws-ticket',
    originalUrl: options.url || '/api/auth/ws-ticket',
    path: options.url || '/ws-ticket',
    ip: options.ip || '127.0.0.1',
    socket: { remoteAddress: options.ip || '127.0.0.1' },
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
    getResponseData: () => responseData as any,
    wasNextCalled: () => nextCalled,
  };
}

test('WsTicketManager issues cryptographically secure 32-byte base64url tickets', () => {
  wsTicketManager.clear();
  const res1 = wsTicketManager.issueTicket('127.0.0.1');
  const res2 = wsTicketManager.issueTicket('127.0.0.1');

  assert.equal(typeof res1.ticket, 'string');
  assert.equal(res1.expiresInSec, 60);
  // 32 bytes in base64url is 43 characters
  assert.equal(res1.ticket.length, 43);
  assert.match(res1.ticket, /^[A-Za-z0-9_-]+$/);
  assert.notEqual(res1.ticket, res2.ticket);
});

test('Ticket single use: ticket is deleted immediately on first verification', () => {
  wsTicketManager.clear();
  const { ticket } = wsTicketManager.issueTicket('127.0.0.1');

  // First consumption succeeds
  const firstUse = wsTicketManager.consumeTicket(ticket);
  assert.equal(firstUse, true);

  // Second consumption fails (single-use enforced)
  const secondUse = wsTicketManager.consumeTicket(ticket);
  assert.equal(secondUse, false);

  // Unknown ticket fails
  assert.equal(wsTicketManager.consumeTicket('non-existent-ticket-xyz'), false);
  assert.equal(wsTicketManager.consumeTicket(''), false);
});

test('Ticket expiry: validates against injectable clock', () => {
  let mockTime = 100_000_000;
  const clock = () => mockTime;

  const manager = new WsTicketManager({ clock, ttlSec: 60 });
  const { ticket } = manager.issueTicket('10.0.0.1');

  // 59 seconds later: still valid
  mockTime += 59_000;
  assert.equal(manager.consumeTicket(ticket), true);

  // Issue another ticket at current mockTime
  const ticket2 = manager.issueTicket('10.0.0.1').ticket;

  // Advance by 61 seconds: expired!
  mockTime += 61_000;
  assert.equal(manager.consumeTicket(ticket2), false);
  // Ensure expired ticket was removed
  assert.equal(manager.hasTicket(ticket2), false);
});

test('Bounded size: maintains max tickets capacity and purges expired tickets', () => {
  let mockTime = 200_000_000;
  const clock = () => mockTime;
  const maxCapacity = 5;

  const manager = new WsTicketManager({
    clock,
    maxTickets: maxCapacity,
    ttlSec: 60,
    ipRateLimitMax: 100, // disable IP rate limit for this test
  });

  // Issue t1, t2 at t = 200_000_000 (expires at 200_060_000)
  const t1 = manager.issueTicket('1.1.1.1').ticket;
  const t2 = manager.issueTicket('1.1.1.1').ticket;

  // Advance clock by 30s
  mockTime += 30_000; // t = 200_030_000

  // Issue t3, t4, t5 (expires at 200_090_000)
  const t3 = manager.issueTicket('1.1.1.1').ticket;
  const t4 = manager.issueTicket('1.1.1.1').ticket;
  const t5 = manager.issueTicket('1.1.1.1').ticket;

  assert.equal(manager.size, 5);

  // Advance clock past t1 and t2 expiry, but before t3, t4, t5 expiry
  mockTime += 35_000; // t = 200_065_000 (t1 & t2 expired, t3..t5 still valid)

  // Issue t6: should purge expired t1 and t2 before inserting
  const t6 = manager.issueTicket('1.1.1.1').ticket;
  assert.equal(manager.hasTicket(t1), false);
  assert.equal(manager.hasTicket(t2), false);
  assert.equal(manager.hasTicket(t3), true);
  assert.equal(manager.hasTicket(t4), true);
  assert.equal(manager.hasTicket(t5), true);
  assert.equal(manager.hasTicket(t6), true);
  assert.equal(manager.size, 4);

  // Fill up to max capacity
  const t7 = manager.issueTicket('1.1.1.1').ticket;
  assert.equal(manager.size, 5);

  // Issuing beyond capacity without expiry must evict oldest ticket (t3) to stay bounded
  const t8 = manager.issueTicket('1.1.1.1').ticket;
  assert.equal(manager.size, maxCapacity);
  assert.equal(manager.hasTicket(t3), false); // t3 evicted
  assert.equal(manager.hasTicket(t8), true);
});

test('Per-IP issue rate limit: enforces maximum ticket issuance rate per IP', () => {
  let mockTime = 300_000_000;
  const clock = () => mockTime;

  const manager = new WsTicketManager({
    clock,
    ipRateLimitMax: 3,
    ipRateLimitWindowMs: 60_000,
  });

  // First 3 requests from IP A succeed
  assert.ok(manager.issueTicket('192.168.1.10'));
  assert.ok(manager.issueTicket('192.168.1.10'));
  assert.ok(manager.issueTicket('192.168.1.10'));

  // 4th request from IP A fails with TicketRateLimitError
  assert.throws(
    () => manager.issueTicket('192.168.1.10'),
    (err: unknown) => err instanceof TicketRateLimitError
  );

  // Different IP B is unaffected (IP isolation)
  assert.ok(manager.issueTicket('192.168.1.20'));

  // After rate limit window passes, IP A can request again
  mockTime += 61_000;
  assert.ok(manager.issueTicket('192.168.1.10'));
});

test('verifyWsAuth: accepts and single-use consumes ?ticket=<t>', () => {
  process.env.VIBE_API_KEY = 'master-secret-key-456';
  process.env.NODE_ENV = 'production';
  delete process.env.WS_ALLOW_LEGACY_TOKEN;

  wsTicketManager.clear();
  const { ticket } = wsTicketManager.issueTicket('127.0.0.1');

  // 1. Connection with valid ticket succeeds
  const req1 = createMockWsReq(`/ws?ticket=${ticket}`);
  assert.equal(verifyWsAuth(req1), true);

  // 2. Re-using the same ticket fails immediately
  const req2 = createMockWsReq(`/ws?ticket=${ticket}`);
  assert.equal(verifyWsAuth(req2), false);

  // 3. Invalid ticket fails
  const req3 = createMockWsReq('/ws?ticket=invalid-bogus-ticket');
  assert.equal(verifyWsAuth(req3), false);
});

test('Legacy gating in production: rejects ?token= and headers unless WS_ALLOW_LEGACY_TOKEN=true', () => {
  process.env.VIBE_API_KEY = 'master-secret-key-456';
  process.env.NODE_ENV = 'production';

  // Legacy disallowed by default in production
  delete process.env.WS_ALLOW_LEGACY_TOKEN;

  // Query parameter ?token= rejected in production
  assert.equal(
    verifyWsAuth(createMockWsReq('/ws?token=master-secret-key-456')),
    false
  );

  // Header x-vibe-api-key rejected in production
  assert.equal(
    verifyWsAuth(
      createMockWsReq('/ws', { 'x-vibe-api-key': 'master-secret-key-456' })
    ),
    false
  );

  // Header Authorization Bearer rejected in production
  assert.equal(
    verifyWsAuth(
      createMockWsReq('/ws', {
        authorization: 'Bearer master-secret-key-456',
      })
    ),
    false
  );

  // But ephemeral ticket works in production!
  wsTicketManager.clear();
  const { ticket } = wsTicketManager.issueTicket('127.0.0.1');
  assert.equal(verifyWsAuth(createMockWsReq(`/ws?ticket=${ticket}`)), true);

  // Now enable WS_ALLOW_LEGACY_TOKEN=true
  process.env.WS_ALLOW_LEGACY_TOKEN = 'true';

  assert.equal(
    verifyWsAuth(createMockWsReq('/ws?token=master-secret-key-456')),
    true
  );
  assert.equal(
    verifyWsAuth(
      createMockWsReq('/ws', { 'x-vibe-api-key': 'master-secret-key-456' })
    ),
    true
  );
  assert.equal(
    verifyWsAuth(
      createMockWsReq('/ws', {
        authorization: 'Bearer master-secret-key-456',
      })
    ),
    true
  );

  // Cleanup
  delete process.env.WS_ALLOW_LEGACY_TOKEN;
  process.env.NODE_ENV = 'test';
});

test('Origin check: CSWSH protection against unauthorized origins', () => {
  process.env.VIBE_API_KEY = 'master-secret-key-456';
  process.env.NODE_ENV = 'production';
  process.env.ALLOWED_ORIGINS = 'https://vibe-frontend.example.workers.dev, https://dashboard.vibe.dev';

  wsTicketManager.clear();

  // 1. Default allowed origin: localhost:5173
  const t1 = wsTicketManager.issueTicket('127.0.0.1').ticket;
  const allowedDefault = createMockWsReq(`/ws?ticket=${t1}`, {
    origin: 'http://localhost:5173',
  });
  assert.equal(verifyWsAuth(allowedDefault), true);

  // 2. Custom allowed origin from ALLOWED_ORIGINS env
  const t2 = wsTicketManager.issueTicket('127.0.0.1').ticket;
  const allowedEnv = createMockWsReq(`/ws?ticket=${t2}`, {
    origin: 'https://vibe-frontend.example.workers.dev',
  });
  assert.equal(verifyWsAuth(allowedEnv), true);
  assert.equal(isAllowedOrigin('https://another-worker.example.workers.dev'), false);

  // 3. Cloudflare Pages pattern allowed only for configured project in production
  process.env.CF_PAGES_PROJECT_NAME = 'vibe';
  const t3 = wsTicketManager.issueTicket('127.0.0.1').ticket;
  const allowedPages = createMockWsReq(`/ws?ticket=${t3}`, {
    origin: 'https://preview-7a1.vibe.pages.dev',
  });
  assert.equal(verifyWsAuth(allowedPages), true);

  // 3b. Unrelated *.pages.dev subdomain rejected in production
  const t3b = wsTicketManager.issueTicket('127.0.0.1').ticket;
  const evilPages = createMockWsReq(`/ws?ticket=${t3b}`, {
    origin: 'https://evil-attacker.pages.dev',
  });
  assert.equal(verifyWsAuth(evilPages), false);

  // 4. Unauthorized malicious origin rejected
  const t4 = wsTicketManager.issueTicket('127.0.0.1').ticket;
  const evilOrigin = createMockWsReq(`/ws?ticket=${t4}`, {
    origin: 'https://evil-attacker.example.com',
  });
  assert.equal(verifyWsAuth(evilOrigin), false);

  // 5. Non-browser client (no Origin header) allowed when authenticated
  const t5 = wsTicketManager.issueTicket('127.0.0.1').ticket;
  const nonBrowser = createMockWsReq(`/ws?ticket=${t5}`, {});
  assert.equal(verifyWsAuth(nonBrowser), true);

  // 6. Non-browser client rejected when unauthenticated
  const unauthNonBrowser = createMockWsReq('/ws', {});
  assert.equal(verifyWsAuth(unauthNonBrowser), false);

  // Cleanup
  delete process.env.ALLOWED_ORIGINS;
  delete process.env.CF_PAGES_PROJECT_NAME;
  process.env.NODE_ENV = 'test';
});

test('isAllowedOrigin correctly parses origins', () => {
  process.env.NODE_ENV = 'test';
  assert.equal(isAllowedOrigin('http://localhost:5173'), true);
  assert.equal(isAllowedOrigin('http://127.0.0.1:3000'), true);
  assert.equal(isAllowedOrigin('https://sub.pages.dev'), true);
  assert.equal(isAllowedOrigin('https://malicious.com'), false);
  assert.equal(isAllowedOrigin(''), false);
  assert.equal(isAllowedOrigin(undefined), false);
});

test('Ticket IP binding: rejects ticket consumed from a different IP', () => {
  const manager = new WsTicketManager();
  const { ticket } = manager.issueTicket('192.168.1.50');
  assert.equal(manager.consumeTicket(ticket, '10.0.0.99'), false);

  const { ticket: ticket2 } = manager.issueTicket('192.168.1.50');
  assert.equal(manager.consumeTicket(ticket2, '::ffff:192.168.1.50'), true);
});

test('POST /api/auth/ws-ticket route issues tickets behind auth', () => {
  process.env.VIBE_API_KEY = 'test-api-key-123';
  process.env.NODE_ENV = 'test';
  wsTicketManager.clear();

  // 1. Without auth headers -> authMiddleware rejects with 401
  const unauthMock = createMockReqRes({
    headers: {},
  });
  authMiddleware(unauthMock.req, unauthMock.res, unauthMock.next);
  assert.equal(unauthMock.wasNextCalled(), false);
  assert.equal(unauthMock.getStatusCode(), 401);

  // 2. With valid auth header -> authMiddleware calls next()
  const authMock = createMockReqRes({
    headers: { 'x-vibe-api-key': 'test-api-key-123' },
  });
  authMiddleware(authMock.req, authMock.res, authMock.next);
  assert.equal(authMock.wasNextCalled(), true);

  // 3. Calling router handler on /ws-ticket returns { ticket, expiresInSec: 60 }
  const routeMock = createMockReqRes({
    ip: '10.0.0.5',
    headers: { 'x-vibe-api-key': 'test-api-key-123' },
  });
  // Execute route handler by invoking router
  authRouter(routeMock.req, routeMock.res, routeMock.next);

  assert.equal(routeMock.getStatusCode(), 200);
  const data = routeMock.getResponseData();
  assert.ok(data.ticket);
  assert.equal(data.expiresInSec, 60);

  // Verify the issued ticket can authenticate a WebSocket connection
  const wsReq = createMockWsReq(`/ws?ticket=${data.ticket}`);
  assert.equal(verifyWsAuth(wsReq), true);
});

test('Logger redacts ticket parameter in URLs and structured data', () => {
  // sanitizeUrl redacts ?ticket=
  const rawUrl = 'ws://127.0.0.1:3001/ws?ticket=ephemeral_ticket_secret_value_123';
  const sanitized = sanitizeUrl(rawUrl);
  assert.equal(
    sanitized,
    'ws://127.0.0.1:3001/ws?ticket=[REDACTED]'
  );

  // sanitizeUrl redacts both ?token= and &ticket=
  const combinedUrl =
    '/ws?token=master_key&ticket=ticket_secret&client=web';
  const sanitizedCombined = sanitizeUrl(combinedUrl);
  assert.equal(
    sanitizedCombined,
    '/ws?token=[REDACTED]&ticket=[REDACTED]&client=web'
  );

  // sanitizeData redacts object keys
  const data = {
    ticket: 'my_secret_ticket',
    ws_ticket: 'another_secret',
    otherField: 'safe_value',
  };
  const sanitizedData = sanitizeData(data) as Record<string, unknown>;
  assert.equal(sanitizedData.ticket, '[REDACTED]');
  assert.equal(sanitizedData.ws_ticket, '[REDACTED]');
  assert.equal(sanitizedData.otherField, 'safe_value');
});
