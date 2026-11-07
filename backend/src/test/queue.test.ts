import fs from 'fs';
import os from 'os';
import path from 'path';

const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-queue-test-'));
process.env.VIBE_DATA_DIR = testDataDir;
process.env.NODE_ENV = 'test';

import test from 'node:test';
import assert from 'node:assert/strict';
import { AutomationQueueManager } from '../automation/queue';
import { rateLimiter } from '../automation/rateLimiter';
import { QueuedAutoReply } from '../types';

let queue: AutomationQueueManager;

test.beforeEach(() => {
  queue = new AutomationQueueManager();
  rateLimiter.setEmergencyStop(false);
});

test.afterEach(() => {
  if (queue) {
    queue.drainOrPersist();
    queue.cancelAll();
    queue.resume();
  }
});

test.after(() => {
  rateLimiter.setEmergencyStop(false);
  try {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  } catch {}
});

test('enqueue adds item to queue and maintains status', () => {
  const item = queue.enqueue(
    'contact-1',
    'msg-1',
    'sugg-1',
    'Hey, nice to meet you!',
    60,
    Date.now() + 30000,
    'instagram'
  );

  assert.ok(item.id);
  assert.equal(item.contactId, 'contact-1');
  assert.equal(item.status, 'pending');

  const items = queue.getItems();
  assert.equal(items.length, 1);
  assert.equal(items[0].id, item.id);

  // Clear timer so test exits cleanly
  queue.cancel(item.id);
});

test('cancel removes item and clears its timer', () => {
  const item = queue.enqueue(
    'contact-2',
    'msg-2',
    'sugg-2',
    'Catch you later',
    120,
    Date.now() + 60000,
    'whatsapp'
  );

  assert.equal(queue.getItems().length, 1);

  const cancelled = queue.cancel(item.id);
  assert.equal(cancelled, true);
  assert.equal(queue.getItems().length, 0);

  // Cancelling already cancelled item returns false
  const doubleCancel = queue.cancel(item.id);
  assert.equal(doubleCancel, false);
});

test('cancelAll clears all pending timers and engages emergency stop', () => {
  queue.enqueue('c-1', 'm-1', 's-1', 'Reply 1', 60, Date.now() + 30000);
  queue.enqueue('c-2', 'm-2', 's-2', 'Reply 2', 60, Date.now() + 40000);
  queue.enqueue('c-3', 'm-3', 's-3', 'Reply 3', 60, Date.now() + 50000);

  assert.equal(queue.getItems().length, 3);

  const count = queue.cancelAll();
  assert.equal(count, 3);
  assert.equal(queue.getItems().length, 0);
  assert.equal(rateLimiter.isEmergencyStopped(), true);

  // Resume operation
  queue.resume();
  assert.equal(rateLimiter.isEmergencyStopped(), false);
});

test('queue executes via fake send handler when timer fires', async () => {
  const sentItems: QueuedAutoReply[] = [];
  queue.registerSendHandler(async (item) => {
    sentItems.push(item);
    return true;
  });

  // Short timer: waitMs minimum is 1000ms
  const item = queue.enqueue(
    'contact-fast',
    'msg-fast',
    'sugg-fast',
    'Instant dispatch',
    1,
    Date.now() + 500
  );

  // Wait 1200ms for the 1000ms timer to fire and execute
  await new Promise((resolve) => setTimeout(resolve, 1200));

  assert.equal(sentItems.length, 1);
  assert.equal(sentItems[0].id, item.id);
  assert.equal(sentItems[0].selectedText, 'Instant dispatch');

  // Queue should now have removed the executed item
  assert.equal(queue.getItems().length, 0);
});

test('emergency stop skips dispatching and cancels pending item', async () => {
  let sendHandlerCalled = false;
  queue.registerSendHandler(async () => {
    sendHandlerCalled = true;
    return true;
  });

  // Engage emergency stop before timer fires
  rateLimiter.setEmergencyStop(true);

  queue.enqueue(
    'contact-stop',
    'msg-stop',
    'sugg-stop',
    'Should not send',
    1,
    Date.now() + 500
  );

  // Wait 1200ms for the 1000ms timer
  await new Promise((resolve) => setTimeout(resolve, 1200));

  assert.equal(sendHandlerCalled, false, 'Send handler must NOT be called during emergency stop');
  assert.equal(queue.getItems().length, 0);

  queue.resume();
});
