import fs from 'fs';
import os from 'os';
import path from 'path';

const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-automation-test-'));
process.env.VIBE_DATA_DIR = testDataDir;
process.env.NODE_ENV = 'test';

import test from 'node:test';
import assert from 'node:assert/strict';
import { rateLimiter } from '../automation/rateLimiter';
import { AutomationQueueManager } from '../automation/queue';
import { LocalStore } from '../db/localStore';
import { hashMessage } from '../browser/automator';
import { PLATFORM_SELECTORS, verifySelectorsOnPage } from '../browser/selectors';

test.after(() => {
  try {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  } catch {}
});

test('Timezone-aware quiet hours evaluation across timezones', () => {
  // Test midnight-crossing window (23:30 to 08:30)
  // Construct a UTC time: 2026-03-15T19:00:00Z (which is 00:30 in Asia/Kolkata => inside quiet hours)
  const kolkataLateNight = new Date('2026-03-15T19:00:00.000Z');
  const isKolkataQuiet = rateLimiter.isQuietHours('23:30', '08:30', 'Asia/Kolkata', kolkataLateNight);
  assert.equal(isKolkataQuiet, true, '00:30 IST should fall within 23:30 - 08:30 quiet hours');

  // Same moment in America/New_York is 15:00 (3 PM) EDT => NOT in quiet hours
  const isNYQuiet = rateLimiter.isQuietHours('23:30', '08:30', 'America/New_York', kolkataLateNight);
  assert.equal(isNYQuiet, false, '3 PM EDT should NOT fall within 23:30 - 08:30 quiet hours');

  // Test same-day window (01:00 to 06:00)
  // 03:00 UTC
  const utcEarlyMorning = new Date('2026-03-15T03:00:00.000Z');
  const isUtcQuiet = rateLimiter.isQuietHours('01:00', '06:00', 'UTC', utcEarlyMorning);
  assert.equal(isUtcQuiet, true, '03:00 UTC should fall within 01:00 - 06:00 quiet hours');

  // 12:00 UTC => NOT in quiet hours
  const utcNoon = new Date('2026-03-15T12:00:00.000Z');
  const isUtcNoonQuiet = rateLimiter.isQuietHours('01:00', '06:00', 'UTC', utcNoon);
  assert.equal(isUtcNoonQuiet, false, '12:00 UTC should NOT fall within 01:00 - 06:00 quiet hours');
});

test('Daily send caps per contact and per platform', () => {
  // Within limits
  const okResult = rateLimiter.checkSendCap('contact-1', 'instagram', 10, 50, 25, 100);
  assert.equal(okResult.allowed, true);
  assert.equal(okResult.reason, undefined);

  // Exceeds contact limit
  const contactExceeded = rateLimiter.checkSendCap('contact-1', 'instagram', 25, 50, 25, 100);
  assert.equal(contactExceeded.allowed, false);
  assert.match(contactExceeded.reason || '', /Daily send cap of 25 reached for contact/);

  // Exceeds platform limit
  const platformExceeded = rateLimiter.checkSendCap('contact-1', 'whatsapp', 5, 100, 25, 100);
  assert.equal(platformExceeded.allowed, false);
  assert.match(platformExceeded.reason || '', /Daily send cap of 100 reached for platform/);
});

test('Message sha256 hashing and deduplication', () => {
  const text1 = 'Hey! How are you doing?';
  const text2 = '  Hey! How are you doing?  ';
  const text3 = 'Completely different text';

  const hash1 = hashMessage(text1);
  const hash2 = hashMessage(text2);
  const hash3 = hashMessage(text3);

  assert.equal(hash1.length, 64, 'SHA-256 output should be 64 hex characters');
  assert.equal(hash1, hash2, 'Trimmed identical texts must produce identical hashes');
  assert.notEqual(hash1, hash3, 'Distinct texts must produce distinct hashes');
});

test('LocalStore atomic persistence and queue rehydration', async () => {
  const testDbPath = path.join(testDataDir, 'test_automation_db.json');
  if (fs.existsSync(testDbPath)) {
    fs.unlinkSync(testDbPath);
  }

  const store = new LocalStore(testDbPath);

  // 1. Audit log persistence
  const entry = await store.logAuditEvent({
    action: 'message_sent',
    contactId: 'c1',
    platform: 'instagram',
    details: 'Test message sent successfully',
  });
  assert.ok(entry.id);
  assert.equal(entry.action, 'message_sent');

  // 2. Queue persistence
  const testItem = {
    id: 'q-item-1',
    contactId: 'c1',
    suggestionId: 's1',
    selectedText: 'Hello there!',
    delaySeconds: 120,
    scheduledTime: Date.now() + 60000,
    status: 'pending' as const,
  };
  store.savePendingQueue([testItem]);

  const persisted = store.getPendingQueue();
  assert.equal(persisted.length, 1);
  assert.equal(persisted[0].id, 'q-item-1');

  // 3. Watcher state persistence
  const state = {
    c1: { lastMessageHash: 'abc123hash', timestamp: new Date().toISOString() },
  };
  store.saveWatcherState(state);
  const restoredState = store.getWatcherState();
  assert.equal(restoredState['c1'].lastMessageHash, 'abc123hash');

  // 4. Clean up test db file
  try {
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
  } catch {}
});

test('Platform selector configuration and mock verification', async () => {
  assert.ok(PLATFORM_SELECTORS.instagram.inputSelectors.length > 0);
  assert.ok(PLATFORM_SELECTORS.whatsapp.inputSelectors.length > 0);
  assert.ok(PLATFORM_SELECTORS.instagram.incomingBubbleSelectors.length > 0);
  assert.ok(PLATFORM_SELECTORS.whatsapp.incomingBubbleSelectors.length > 0);

  // Mock Playwright Page evaluate function to verify contract
  const mockPage = {
    evaluate: async (_fn: unknown, arg?: unknown) => {
      const typedArg = arg as { inputSelectors: string[] };
      return {
        inputFound: true,
        bubblesFound: true,
        activeSelector: typedArg.inputSelectors[0],
      };
    },
  };

  const health = await verifySelectorsOnPage(mockPage as never, 'instagram');
  assert.equal(health.healthy, true);
  assert.equal(health.platform, 'instagram');
  assert.equal(health.inputFound, true);
  assert.equal(health.bubblesFound, true);
  assert.equal(health.missingLandmarks.length, 0);
});
