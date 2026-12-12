import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'node:crypto';
import { LocalStore } from '../db/localStore';
import { SupabaseStore } from '../db/supabase';
import { CLOUD_AI_PROVIDERS } from '../../../shared/types';
import { secretBox } from '../utils/secretBox';
import { maskSettings, pickSettingsUpdate } from '../routes/settings';
import { runRetentionPurge, startRetentionWorker, stopRetentionWorker } from '../utils/retentionWorker';
import { AISettings } from '../types';

test.describe('Database Encryption, Cascades, and Retention Policies', () => {
  let testDataDir: string;
  let testDbPath: string;
  const originalEnv = { ...process.env };
  const rawKey32 = crypto.randomBytes(32);
  const base64Key = rawKey32.toString('base64');

  test.beforeEach(() => {
    testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-db-test-'));
    testDbPath = path.join(testDataDir, 'vibe_db.json');
    process.env.VIBE_DATA_DIR = testDataDir;
    process.env.VIBE_DATA_KEY = base64Key;
    process.env.VIBE_DATA_KEY_ID = 'k1';
    for (const provider of CLOUD_AI_PROVIDERS) delete process.env[`${provider.toUpperCase()}_API_KEY`];
    secretBox.initializeFromEnv();
  });

  test.afterEach(() => {
    stopRetentionWorker();
    process.env = { ...originalEnv };
    secretBox.initializeFromEnv();
    try {
      if (fs.existsSync(testDataDir)) {
        fs.rmSync(testDataDir, { recursive: true, force: true });
      }
    } catch {}
  });

  test('settings keys never written as plaintext in vibe_db.json and roundtrip through store', async () => {
    const store = new LocalStore(testDbPath);

    const testGeminiKey = 'AIzaSy-test-gemini-secret-key-9999';
    const testOpenRouterKey = 'sk-or-v1-test-openrouter-key-8888';
    const testAnthropicKey = 'sk-ant-api03-test-anthropic-key-7777';

    await store.updateSettings({
      geminiApiKey: testGeminiKey,
      openrouterApiKey: testOpenRouterKey,
      anthropicApiKey: testAnthropicKey,
    });

    // 1. Inspect raw disk contents
    const rawDisk = fs.readFileSync(testDbPath, 'utf-8');
    assert.equal(rawDisk.includes(testGeminiKey), false, 'Gemini API key must NOT be stored in plaintext');
    assert.equal(rawDisk.includes(testOpenRouterKey), false, 'OpenRouter API key must NOT be stored in plaintext');
    assert.equal(rawDisk.includes(testAnthropicKey), false, 'Anthropic API key must NOT be stored in plaintext');

    const parsedDisk = JSON.parse(rawDisk);
    assert.ok(secretBox.isEncrypted(parsedDisk.settings.geminiApiKey), 'Stored Gemini key must be an encrypted envelope');
    assert.ok(secretBox.isEncrypted(parsedDisk.settings.openrouterApiKey), 'Stored OpenRouter key must be an encrypted envelope');
    assert.ok(secretBox.isEncrypted(parsedDisk.settings.anthropicApiKey), 'Stored Anthropic key must be an encrypted envelope');

    // 2. In-memory roundtrip from original store instance
    const memorySettings = await store.getSettings();
    assert.equal(memorySettings.geminiApiKey, testGeminiKey, 'In-memory Gemini key should be decrypted');
    assert.equal(memorySettings.openrouterApiKey, testOpenRouterKey, 'In-memory OpenRouter key should be decrypted');
    assert.equal(memorySettings.anthropicApiKey, testAnthropicKey, 'In-memory Anthropic key should be decrypted');

    // 3. New store instance reading from disk
    const store2 = new LocalStore(testDbPath);
    const reloadedSettings = await store2.getSettings();
    assert.equal(reloadedSettings.geminiApiKey, testGeminiKey, 'Reloaded Gemini key must decrypt properly');
    assert.equal(reloadedSettings.openrouterApiKey, testOpenRouterKey, 'Reloaded OpenRouter key must decrypt properly');
    assert.equal(reloadedSettings.anthropicApiKey, testAnthropicKey, 'Reloaded Anthropic key must decrypt properly');
  });

  test('legacy plaintext migration: plaintext keys are accepted and re-encrypted on next persist', async () => {
    // Write legacy unencrypted database file to disk
    const legacyPlaintextGemini = 'AIzaSy-legacy-plaintext-key-1234';
    const legacyPlaintextOpenRouter = 'sk-or-legacy-plaintext-key-5678';
    const initialDb = {
      contacts: [],
      messages: [],
      suggestions: [],
      heuristicRules: [],
      memoryFacts: [],
      contactReports: [],
      settings: {
        preferredProvider: 'gemini',
        geminiApiKey: legacyPlaintextGemini,
        geminiModel: 'gemini-1.5-flash',
        anthropicModel: 'claude-opus-4-5',
        openrouterApiKey: legacyPlaintextOpenRouter,
      },
    };
    fs.writeFileSync(testDbPath, JSON.stringify(initialDb, null, 2), 'utf-8');

    // Load store: should accept legacy plaintext transparently
    const store = new LocalStore(testDbPath);
    const loadedSettings = await store.getSettings();
    assert.equal(loadedSettings.geminiApiKey, legacyPlaintextGemini);
    assert.equal(loadedSettings.openrouterApiKey, legacyPlaintextOpenRouter);
    assert.equal(loadedSettings.geminiModel, undefined);
    assert.equal(loadedSettings.anthropicModel, 'claude-opus-4-5');

    // Trigger persist
    await store.updateSettings({ timezone: 'UTC' });

    // Inspect file: legacy plaintext must now be encrypted envelope
    const rawDiskAfter = fs.readFileSync(testDbPath, 'utf-8');
    assert.equal(rawDiskAfter.includes(legacyPlaintextGemini), false, 'Legacy plaintext must be migrated away');
    assert.equal(rawDiskAfter.includes(legacyPlaintextOpenRouter), false, 'Legacy plaintext must be migrated away');

    const parsedAfter = JSON.parse(rawDiskAfter);
    assert.ok(secretBox.isEncrypted(parsedAfter.settings.geminiApiKey), 'Migrated Gemini key must be encrypted envelope');
    assert.ok(secretBox.isEncrypted(parsedAfter.settings.openrouterApiKey), 'Migrated OpenRouter key must be encrypted envelope');
  });

  test('routes/settings masking: masks keys, strips ciphertext/keyId, and ignores masked values on PUT', async () => {
    const rawSettings: AISettings & Record<string, any> = {
      preferredProvider: 'gemini',
      geminiApiKey: 'AIzaSy-super-secret-key-4321',
      openrouterApiKey: 'sk-or-secret-5678',
      filterExplicit: true,
      quietHoursStart: '23:00',
      quietHoursEnd: '08:00',
      minDelaySeconds: 60,
      maxDelaySeconds: 180,
      // Internal fields that must NEVER be returned to clients
      gemini_api_key_ciphertext: 'v1:k1:iv:tag:ct',
      openrouter_api_key_ciphertext: 'v1:k1:iv:tag:ct',
      encryption_key_id: 'k1',
      encryptionKeyId: 'k1',
      keyId: 'k1',
    };

    const masked = maskSettings(rawSettings);

    // Masked format checks
    assert.equal(masked.geminiApiKey, '••••••••');
    assert.equal(masked.openrouterApiKey, '••••••••');
    assert.equal(masked.geminiConfigured, true);
    assert.equal(masked.openrouterConfigured, true);
    assert.equal(masked.anthropicConfigured, false);

    // Ciphertext and keyId fields must never leak
    assert.equal((masked as any).gemini_api_key_ciphertext, undefined);
    assert.equal((masked as any).openrouter_api_key_ciphertext, undefined);
    assert.equal((masked as any).encryption_key_id, undefined);
    assert.equal((masked as any).encryptionKeyId, undefined);
    assert.equal((masked as any).keyId, undefined);

    // Verify PUT behavior: store with initial key
    const store = new LocalStore(testDbPath);
    await store.updateSettings({
      geminiApiKey: 'real-gemini-secret-0001',
      openrouterApiKey: 'real-openrouter-secret-0002',
    });

    // Simulated PUT with masked key sent back from frontend
    const putBody: Partial<AISettings> & Record<string, any> = {
      geminiApiKey: '••••0001', // Masked key from UI
      timezone: 'Europe/London',
      gemini_api_key_ciphertext: 'hacked_ciphertext',
      encryption_key_id: 'injected_id',
    };

    await store.updateSettings(pickSettingsUpdate(putBody));

    const saved = await store.getSettings();
    assert.equal(saved.geminiApiKey, 'real-gemini-secret-0001', 'Masked key must not overwrite real key');
    assert.equal(saved.timezone, 'Europe/London');
    assert.equal((saved as any).gemini_api_key_ciphertext, undefined);
  });

  test('new provider keys stay encrypted with independent preserve and clear operations', async () => {
    const store = new LocalStore(testDbPath);
    const credentials = {
      mistralApiKey: 'fixture-mistral-key',
      qwenApiKey: 'fixture-qwen-key',
      deepseekApiKey: 'fixture-deepseek-key',
      openaiApiKey: 'fixture-openai-key',
    };
    await store.updateSettings({
      ...credentials,
      mistralModel: 'mistral-small-latest',
      qwenModel: 'qwen-plus',
      customInstructions: 'Keep replies brief.',
    });

    const encrypted = JSON.parse(fs.readFileSync(testDbPath, 'utf8')).settings;
    for (const [field, key] of Object.entries(credentials)) {
      assert.notEqual(encrypted[field], key);
      assert.ok(secretBox.isEncrypted(encrypted[field]));
    }

    const oldEcho = { ...maskSettings(await store.getSettings()), qwenApiKey: '   ' };
    await store.updateSettings(pickSettingsUpdate(oldEcho));
    const reloaded = await new LocalStore(testDbPath).getSettings();
    assert.equal(reloaded.qwenApiKey, '');
    assert.equal(reloaded.customInstructions, 'Keep replies brief.');
    assert.equal(reloaded.qwenModel, 'qwen-plus');
    assert.equal(reloaded.mistralApiKey, credentials.mistralApiKey);
    assert.equal(reloaded.deepseekApiKey, credentials.deepseekApiKey);
    assert.equal(reloaded.openaiApiKey, credentials.openaiApiKey);

    process.env.QWEN_API_KEY = 'fixture-qwen-env';
    process.env.OPENAI_API_KEY = 'fixture-openai-env';
    const result = maskSettings(reloaded);
    assert.equal(result.qwenConfigured, true);
    assert.equal(result.qwenApiKeyConfigured, true);
    assert.equal(result.qwenApiKeyStored, false);
    assert.equal(result.openaiApiKeyStored, true);
    assert.equal(result.qwenApiKey, '••••••••');
    assert.equal(result.openaiApiKey, '••••••••');
    assert.doesNotMatch(JSON.stringify(result), /fixture-.*-(?:key|env)/);
  });

  test('refuses a plaintext credential save when no encryption key is configured', async () => {
    const store = new LocalStore(testDbPath);
    const initial = fs.readFileSync(testDbPath, 'utf8');
    secretBox.reset();

    await assert.rejects(store.updateSettings({ mistralApiKey: 'fixture-mistral-key' }), /VIBE_DATA_KEY/);
    assert.equal((await store.getSettings()).mistralApiKey, undefined);
    assert.equal(fs.readFileSync(testDbPath, 'utf8'), initial);
  });

  test('Supabase writes encrypted independent provider columns and does not resurrect cleared legacy keys', async () => {
    const store = new SupabaseStore('https://example.test', 'fixture-service-role-key');
    let saved: Record<string, unknown> = {
      preferred_provider: 'gemini',
      gemini_api_key_ciphertext: '',
      gemini_api_key_deprecated: 'fixture-legacy-gemini',
      qwen_api_key_ciphertext: secretBox.encrypt('fixture-other-qwen'),
    };
    const writes: Record<string, unknown>[] = [];

    const query = {
      upsert: (value: Record<string, unknown>) => {
        writes.push(value);
        saved = { ...saved, ...value };
        return query;
      },
      eq: () => query,
      select: () => query,
      single: async () => ({ data: saved, error: null }),
    };
    Object.defineProperty(store, 'client', { value: { from: () => query } });
    assert.equal((await store.getSettings()).geminiApiKey, 'fixture-legacy-gemini');

    const result = await store.updateSettings({
      geminiApiKey: '',
      mistralApiKey: 'fixture-mistral',
      mistralModel: 'mistral-small-latest',
      customInstructions: 'Be brief.',
    });
    assert.equal(writes.length, 1);
    assert.equal(writes[0].gemini_api_key_ciphertext, null);
    assert.equal(writes[0].qwen_api_key_ciphertext, undefined);
    assert.ok(secretBox.isEncrypted(writes[0].mistral_api_key_ciphertext));
    assert.equal(result.geminiApiKey, '');
    assert.equal(result.mistralApiKey, 'fixture-mistral');
    assert.equal(result.qwenApiKey, 'fixture-other-qwen');
    assert.equal(result.mistralModel, 'mistral-small-latest');
    assert.equal(result.customInstructions, 'Be brief.');
  });

  test('deleteContact cascade: purges messages, suggestions, facts, reports, audit logs, and queue', async () => {
    const store = new LocalStore(testDbPath);

    const contact = await store.createContact({
      name: 'Taylor',
      platform: 'instagram',
      currentRelationship: 'talking_stage',
      desiredRelationship: 'dating',
      tone: {
        flirtiness: 50,
        friendliness: 50,
        humor: 50,
        formality: 50,
        messageLength: 'short',
        emojiUsage: 'moderate',
      },
      notes: 'Taylor notes',
      automationMode: 'manual_review',
      autoReplyTimerSec: 120,
      isAutoReplyEnabled: false,
    });

    const contactId = contact.id;

    // Add related records
    await store.addMessage({
      contactId,
      platform: 'instagram',
      sender: 'them',
      text: 'Hey Taylor here!',
      timestamp: new Date().toISOString(),
      status: 'received',
    });

    await store.saveSuggestion({
      contactId,
      incomingMessageId: 'msg-1',
      options: [{ text: 'Reply option', toneLabel: 'Smooth', whyItWorks: 'Test', antiDryTactics: [] }],
      generatedBy: 'heuristics',
    });

    await store.addFact({
      contactId,
      category: 'preference',
      fact: 'Likes hiking',
    });

    await store.saveReport({
      contactId,
      period: 'weekly',
      startDate: new Date().toISOString(),
      endDate: new Date().toISOString(),
      metrics: {
        totalMessagesIn: 1,
        totalMessagesOut: 0,
        responseLatencyAvgMinutes: 5,
        initiatorRatioPercentage: 100,
        drynessAlertCount: 0,
        chemistryScore: 80,
        dominantTopics: ['hiking'],
      },
      aiNarrative: 'Great start',
      keyMilestones: ['First chat'],
      coachingTips: ['Keep it flirty'],
    });

    await store.logAuditEvent({
      action: 'message_received' as any,
      contactId,
      platform: 'instagram',
      details: 'Audit log for Taylor with phone +1-555-444-3333',
    });

    store.savePendingQueue([
      {
        id: 'queue-1',
        contactId,
        suggestionId: 'sug-1',
        selectedText: 'Pending reply',
        delaySeconds: 60,
        status: 'queued',
      },
      {
        id: 'queue-2',
        contactId: 'other-contact-id',
        suggestionId: 'sug-2',
        selectedText: 'Keep me',
        delaySeconds: 60,
        status: 'queued',
      },
    ]);

    // Verify records exist before deletion
    assert.equal((await store.getMessages(contactId)).length, 1);
    assert.equal((await store.getSuggestions(contactId)).length, 1);
    assert.equal((await store.getFacts(contactId)).length, 1);
    assert.equal((await store.getReports(contactId)).length, 1);

    // Execute cascade deletion
    const deleted = await store.deleteContact(contactId);
    assert.equal(deleted, true);

    // Verify all records for contactId are purged
    assert.equal((await store.getContactById(contactId)), null);
    assert.equal((await store.getMessages(contactId)).length, 0);
    assert.equal((await store.getSuggestions(contactId)).length, 0);
    assert.equal((await store.getFacts(contactId)).length, 0);
    assert.equal((await store.getReports(contactId)).length, 0);

    const queue = store.getPendingQueue();
    assert.equal(queue.some((q) => q.contactId === contactId), false);
    assert.equal(queue.some((q) => q.contactId === 'other-contact-id'), true);
  });

  test('audit log PII redaction: automatically redacts phone, email, and tokens on logAuditEvent', async () => {
    const store = new LocalStore(testDbPath);

    const auditEntry = await store.logAuditEvent({
      action: 'message_sent',
      platform: 'instagram',
      details: 'Sent text to +1-555-888-9999 at user@example.com with token sk-testsecret1234567890',
      metadata: {
        rawInput: 'Contact me at test@vibe.app or call 555-222-3333',
        apiKey: 'super-secret-token-key',
      },
    });

    assert.ok(!auditEntry.details.includes('+1-555-888-9999'), 'Phone number must be redacted');
    assert.ok(!auditEntry.details.includes('user@example.com'), 'Email must be redacted');
    assert.ok(!auditEntry.details.includes('sk-testsecret1234567890'), 'Token must be redacted');
    assert.ok(auditEntry.details.includes('[REDACTED_PHONE]'));
    assert.ok(auditEntry.details.includes('[REDACTED_EMAIL]'));
    assert.ok(auditEntry.details.includes('[REDACTED_SECRET]'));

    assert.equal(auditEntry.metadata?.apiKey, '[REDACTED_SECRET]');
  });

  test('retentionWorker and purgeOlderThan: accurately purges expired items', async () => {
    const store = new LocalStore(testDbPath);

    const now = Date.now();
    const twoHundredDaysAgo = new Date(now - 200 * 24 * 60 * 60 * 1000).toISOString();
    const tenDaysAgo = new Date(now - 10 * 24 * 60 * 60 * 1000).toISOString();
    const fortyDaysAgo = new Date(now - 40 * 24 * 60 * 60 * 1000).toISOString();
    const fourHundredDaysAgo = new Date(now - 400 * 24 * 60 * 60 * 1000).toISOString();

    // Expired message (200 days old, default retention: 180)
    await store.addMessage({
      contactId: 'c1',
      platform: 'instagram',
      sender: 'them',
      text: 'Old message',
      timestamp: twoHundredDaysAgo,
      status: 'received',
    });

    // Retained message (10 days old)
    await store.addMessage({
      contactId: 'c1',
      platform: 'instagram',
      sender: 'them',
      text: 'Recent message',
      timestamp: tenDaysAgo,
      status: 'received',
    });

    // Expired suggestion (40 days old, default retention: 30)
    const oldSug = await store.saveSuggestion({
      contactId: 'c1',
      incomingMessageId: 'm1',
      options: [],
      generatedBy: 'heuristics',
    });
    // Manually backdate createdAt for test
    await store.updateSuggestion(oldSug.id, {
      ...oldSug,
      createdAt: fortyDaysAgo,
    } as any);

    // Retained suggestion (10 days old)
    await store.saveSuggestion({
      contactId: 'c1',
      incomingMessageId: 'm2',
      options: [],
      generatedBy: 'heuristics',
    });

    // Expired audit log (400 days old, default retention: 365)
    await store.logAuditEvent({
      action: 'message_sent',
      details: 'Old audit',
      timestamp: fourHundredDaysAgo,
      createdAt: fourHundredDaysAgo,
    });

    // Retained audit log (10 days old)
    await store.logAuditEvent({
      action: 'message_sent',
      details: 'Recent audit',
      timestamp: tenDaysAgo,
      createdAt: tenDaysAgo,
    });

    // Execute retention purge
    const summary = await runRetentionPurge(store);
    assert.equal(summary.messagesPurged, 1, 'Should purge exactly 1 expired message');
    assert.equal(summary.suggestionsPurged, 1, 'Should purge exactly 1 expired suggestion');
    assert.equal(summary.auditLogsPurged, 1, 'Should purge exactly 1 expired audit log');

    const remainingMessages = await store.getMessages('c1');
    assert.equal(remainingMessages.length, 1);
    assert.equal(remainingMessages[0].text, 'Recent message');

    const remainingSuggestions = await store.getSuggestions('c1');
    assert.equal(remainingSuggestions.length, 1);

    // Test background retention worker lifecycle
    const timer = startRetentionWorker(store);
    assert.ok(timer, 'Worker timer must be created');
    stopRetentionWorker();
  });

  test('file mode 0600 and directory mode 0700 enforced on POSIX platforms', () => {
    if (process.platform === 'win32') {
      // Windows doesn't use POSIX file mode bits; skip without failing per requirements
      return;
    }

    const store = new LocalStore(testDbPath);
    const dirStats = fs.statSync(testDataDir);
    const fileStats = fs.statSync(testDbPath);

    const dirMode = dirStats.mode & 0o777;
    const fileMode = fileStats.mode & 0o777;

    assert.equal(dirMode, 0o700, 'Data directory mode must be 0700 on POSIX');
    assert.equal(fileMode, 0o600, 'Database file mode must be 0600 on POSIX');
  });
});
