import fs from 'fs';
import os from 'os';
import path from 'path';

const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-queue-test-'));
process.env.VIBE_DATA_DIR = testDataDir;
process.env.NODE_ENV = 'test';

import test from 'node:test';
import assert from 'node:assert/strict';
import type { QueuedAutoReply } from '../types';

let AutomationQueueManager: typeof import('../automation/queue').AutomationQueueManager;
let rateLimiter: typeof import('../automation/rateLimiter').rateLimiter;
let db: typeof import('../db').db;
let LocalStore: typeof import('../db/localStore').LocalStore;
let SupabaseStore: typeof import('../db/supabase').SupabaseStore;
let queue: InstanceType<typeof AutomationQueueManager>;

test.before(async () => {
  ({ AutomationQueueManager } = await import('../automation/queue'));
  ({ rateLimiter } = await import('../automation/rateLimiter'));
  ({ db } = await import('../db'));
  ({ LocalStore } = await import('../db/localStore'));
  ({ SupabaseStore } = await import('../db/supabase'));
});

test.beforeEach(() => {
  queue = new AutomationQueueManager();
  rateLimiter.setEmergencyStop(false);
  queue.rehydrateQueue();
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


test('recovers an interrupted send as paused and never schedules it', () => {
  const pending = queue.enqueue('contact', 'msg', 'first', 'Pending', 60, Date.now() + 60_000);
  const executing = queue.enqueue('contact', 'msg', 'second', 'Interrupted', 60, Date.now() + 60_000);
  queue.drainOrPersist();
  db.savePendingQueue([pending, { ...executing, status: 'executing' }]);

  queue = new AutomationQueueManager();
  assert.equal(queue.rehydrateQueue(), 2);
  const recovered = queue.getItems().find((item) => item.id === executing.id);
  assert.equal(recovered?.status, 'paused');
  assert.equal(recovered?.pauseReason, 'delivery_uncertain');

  const onDisk = new LocalStore(path.join(testDataDir, 'vibe_db.json')).getPendingQueue();
  assert.equal(onDisk.find((item) => item.id === executing.id)?.status, 'paused');
  assert.equal(onDisk.find((item) => item.id === pending.id)?.status, 'pending');
});

test('enqueues a suggestion once and preserves other items on cancellation', () => {
  const first = queue.enqueue('contact', 'msg', 'sugg', 'Approved text', 60, Date.now() + 60_000);
  const duplicate = queue.enqueue('contact', 'msg', 'sugg', 'Repeated click', 60, Date.now() + 60_000);
  const second = queue.enqueue('contact', 'next', 'next-sugg', 'Another reply', 60, Date.now() + 60_000);
  assert.equal(first.id, duplicate.id);
  assert.equal(duplicate.selectedText, first.selectedText);

  queue.cancel(first.id);
  const reloaded = new LocalStore(path.join(testDataDir, 'vibe_db.json'));
  assert.deepEqual(reloaded.getPendingQueue().map((item) => item.id), [second.id]);
});

test('staging a reply before startup recovery preserves the existing queue', () => {
  const first = queue.enqueue('contact', 'msg', 'first', 'Pending', 60, Date.now() + 60_000);
  queue.drainOrPersist();
  queue = new AutomationQueueManager();
  const second = queue.enqueue('contact', 'msg', 'second', 'New', 60, Date.now() + 60_000);

  assert.equal(queue.rehydrateQueue(), 2);
  assert.deepEqual(queue.getItems().map((item) => item.id), [first.id, second.id]);
});

test('never enters the send handler if the executing transition cannot be persisted', async (t) => {
  let invoked = false;
  queue.registerSendHandler(async () => {
    invoked = true;
    return true;
  });

  queue.enqueue('contact', 'msg', 'sugg', 'Unsaved attempt', 1, Date.now());
  const persist = t.mock.method(db, 'savePendingQueue', () => {
    throw new Error('Simulated unavailable disk');
  });

  await new Promise((resolve) => setTimeout(resolve, 1200));
  persist.mock.restore();
  assert.equal(invoked, false);
  assert.equal(queue.getItems()[0]?.status, 'paused');
  assert.equal(queue.getItems()[0]?.pauseReason, 'storage_error');
});


test('Supabase mirror serializes snapshots and sends only the latest state after a pending write', { timeout: 5000 }, async (t) => {
  const owner = 'db7cabdd-b1af-4e39-9c1e-ddc050d91932';
  const requests: Array<{ queue_owner: string; queue_items: Array<{ id: string; selected_text: string }> }> = [];
  let releaseFirstResponse!: (response: Response) => void;
  const firstResponse = new Promise<Response>((resolve) => {
    releaseFirstResponse = resolve;
  });
  let finishSecondRequest!: () => void;
  const secondRequest = new Promise<void>((resolve) => {
    finishSecondRequest = resolve;
  });

  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    assert.match(input, /\/rest\/v1\/rpc\/sync_queued_auto_replies$/);
    requests.push(JSON.parse(String(init.body)));
    if (requests.length === 1) return firstResponse;
    finishSecondRequest();
    return new Response(null, { status: 204 });
  });

  const store = new SupabaseStore('https://database.example.com', 'test-key', owner);
  const first = queue.enqueue('contact', 'msg', 'first', 'First', 60, Date.now() + 60_000);
  const second = queue.enqueue('contact', 'msg', 'second', 'Second', 60, Date.now() + 60_000);
  store.savePendingQueue([first, second]);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(requests.length, 1);
  assert.equal(requests[0].queue_owner, owner);
  assert.deepEqual(requests[0].queue_items.map((item) => item.id), [first.id, second.id]);

  store.savePendingQueue([{ ...first, status: 'executing' }, second]);
  store.savePendingQueue([second]);
  second.selectedText = 'Edited outside the store';
  assert.equal(requests.length, 1);

  releaseFirstResponse(new Response(null, { status: 204 }));
  await secondRequest;
  assert.equal(requests.length, 2);
  assert.deepEqual(
    requests[1].queue_items.map(({ id, selected_text }) => ({ id, selected_text })),
    [{ id: second.id, selected_text: 'Second' }]
  );
});
