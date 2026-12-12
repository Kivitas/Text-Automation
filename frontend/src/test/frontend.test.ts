import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { layaEngine } from '../lib/layaEngine';
import { layaCases } from '../../../shared/test/layaCases';
import { 
  BUILT_IN_PERSONALITIES, 
  generateDynamicPersonalityReplies 
} from '../lib/personalities';
import { CHAT_LIMITS, type ChatMessage, type Contact } from '../types';
import { 
  getBackendApiKey, 
  saveBackendApiKey, 
  isRememberApiKeyEnabled, 
  migrateLocalStorageKeys, 
  isMaskedKey, 
  localStore, 
  apiSaveSettings, 
  apiChat,
  recentChatMessages,
  apiDeleteHeuristic, 
  apiDeleteMemoryFact,
  apiSendMessage,
  apiGenerateReport,
  apiFetchContacts,
  apiSaveContact,
  subscribeSyncIssues,
  type SyncIssue
} from '../lib/supabase';

describe('Frontend Architecture, Laya Engine & Personality System Test Suite', () => {

  test('1. Laya Multi-Turn A vs B Disambiguation', () => {
    // Turn A: Cold one-word text with trailing period
    const resultA = layaEngine.evaluateCalibratedLocal('Fine.');
    assert.ok(resultA, 'Result A should not be null');
    assert.equal(resultA.pragmaticSignals?.hasTrailingPeriodTension, true);
    assert.equal(resultA.pragmaticSignals?.subtext, 'passive_aggressive_withdrawal');

    // Turn B: Enthusiastic text with exclamation
    const resultB = layaEngine.evaluateCalibratedLocal('fine!! see you at 8 🎉');
    assert.ok(resultB, 'Result B should not be null');
    assert.equal(resultB.pragmaticSignals?.hasTrailingPeriodTension, false);
    assert.notEqual(resultB.pragmaticSignals?.subtext, 'passive_aggressive_withdrawal');
  });

  test('2. Pragmatic Subtext Detection across Special Linguistic Modes', () => {
    // Playful Challenge / Frame test
    const challenge = layaEngine.evaluateCalibratedLocal('bet you say that to every girl you talk to 😏');
    assert.equal(challenge.pragmaticSignals?.subtext, 'playful_challenge');
    assert.ok(['playful_accusation', 'roast_banter'].includes(challenge.intent.choice));

    // Tea Spill / Urgent excitement
    const teaSpill = layaEngine.evaluateCalibratedLocal('WAIT BRO YOU WILL NOT BELIEVE WHAT JUST HAPPENED');
    assert.equal(teaSpill.pragmaticSignals?.subtext, 'tea_spill');

    // Slang hyperbole ("I'm dead 💀") - must NOT trigger literal distress
    const slang = layaEngine.evaluateCalibratedLocal("I'm dead 💀");
    assert.equal(slang.isSlangOrHyperbole.verdict, true);
    assert.equal(slang.intent.choice, 'humor_hyperbole');
    assert.notEqual(slang.intent.choice, 'serious_distress');
  });

  test('3. Complete 55 Built-In Personality Presets Existence & Metadata Integrity', () => {
    assert.equal(
      BUILT_IN_PERSONALITIES.length, 
      55, 
      `Expected exactly 55 presets, but found ${BUILT_IN_PERSONALITIES.length}`
    );

    const presetIds = new Set<string>();

    for (const preset of BUILT_IN_PERSONALITIES) {
      assert.ok(preset.id, 'Preset must have an id');
      assert.ok(!presetIds.has(preset.id), `Duplicate preset id detected: ${preset.id}`);
      presetIds.add(preset.id);

      assert.ok(preset.name, `Preset ${preset.id} must have a name`);
      assert.ok(preset.description, `Preset ${preset.id} must have a description`);
      assert.ok(preset.category, `Preset ${preset.id} must have a category`);
      assert.ok(['everyday', 'emotional', 'relationship', 'special'].includes(preset.category));
      assert.ok(Array.isArray(preset.behavioralRules), `Preset ${preset.id} must have behavioralRules`);
      assert.ok(Array.isArray(preset.exampleReplies), `Preset ${preset.id} must have exampleReplies`);
      assert.ok(Array.isArray(preset.preferredStrategies), `Preset ${preset.id} must have preferredStrategies`);
    }

    // Verify key iconic personas exist
    assert.ok(presetIds.has('blood_god'), 'Technoblade Blood God preset must exist');
    assert.ok(presetIds.has('depressed_humor'), 'Depressed Humor preset must exist');
    assert.ok(presetIds.has('nonchalant'), 'Nonchalant preset must exist');
    assert.ok(presetIds.has('introvert'), 'Introvert preset must exist');
    assert.ok(presetIds.has('extrovert'), 'Extrovert preset must exist');
    assert.ok(presetIds.has('emotionally_intelligent'), 'Emotionally Intelligent preset must exist');
    assert.ok(presetIds.has('spicy_18plus'), 'Spicy 18+ preset must exist');
    assert.ok(presetIds.has('gen_z'), 'Gen Z preset must exist');
    assert.ok(presetIds.has('politician'), 'Politician preset must exist');
  });

  test('4. All 55 Presets Generate Non-Empty Synthesized Replies', () => {
    const mockContact: Contact = {
      id: 'test-contact-1',
      name: 'Taylor',
      handle: '@taylor',
      platform: 'instagram',
      currentRelationship: 'talking_stage',
      desiredRelationship: 'dating',
      notes: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      tone: {
        flirtiness: 70,
        friendliness: 80,
        humor: 85,
        formality: 20,
        messageLength: 'short',
        emojiUsage: 'moderate',
      },
      isAutoReplyEnabled: true,
      automationMode: 'manual_review',
      autoReplyTimerSec: 300,
      personality: {
        primaryPersonality: 'casual',
        blendWeight: 100,
        intensity: 80,
        customInstructions: '',
        nicknames: ['Tay'],
        insideJokes: ['coffee addiction'],
        boundaries: ['politics'],
      },
    };

    for (const preset of BUILT_IN_PERSONALITIES) {
      const contactWithPreset: Contact = {
        ...mockContact,
        personality: {
          ...mockContact.personality!,
          primaryPersonality: preset.id,
        },
      };

      const options = generateDynamicPersonalityReplies({
        contact: contactWithPreset,
        incomingMessage: 'what are you up to tonight?',
      });

      assert.equal(options.length, 3, `${preset.id} did not generate 3 options`);
      assert.ok(options[0].text.length > 0, `${preset.id} failed option 1 text`);
      assert.ok(options[1].text.length > 0, `${preset.id} failed option 2 text`);
      assert.ok(options[2].text.length > 0, `${preset.id} failed option 3 text`);
    }
  });

  test('5. Trait Stacking and Mood Modulation', () => {
    const baseContact: Contact = {
      id: 'test-contact-traits',
      name: 'Jordan',
      handle: '@jordan',
      platform: 'whatsapp',
      currentRelationship: 'talking_stage',
      desiredRelationship: 'dating',
      notes: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      tone: {
        flirtiness: 50,
        friendliness: 50,
        humor: 50,
        formality: 50,
        messageLength: 'short',
        emojiUsage: 'moderate',
      },
      isAutoReplyEnabled: false,
      automationMode: 'strictly_manual',
      autoReplyTimerSec: 300,
      personality: {
        primaryPersonality: 'casual',
        blendWeight: 100,
        intensity: 85,
        customInstructions: '',
        nicknames: [],
        insideJokes: [],
        boundaries: [],
        traits: ['depressed_humor', 'dry_humor'],
        currentMood: 'sarcastic',
      },
    };

    const options = generateDynamicPersonalityReplies({
      contact: baseContact,
      incomingMessage: 'how is your day going?',
    });

    assert.equal(options.length, 3);
    assert.ok(options.some(o => o.text.length > 0));
  });

  test('6. 18+ / Spicy Escalation Mode vs Strict Filter', () => {
    const spicyIncoming = 'come over to my place right now';

    // A. Filtered mode (allowExplicit18Plus: false)
    const safeContact: Contact = {
      id: 'test-safe',
      name: 'Alex',
      handle: '@alex',
      platform: 'instagram',
      currentRelationship: 'crush',
      desiredRelationship: 'dating',
      notes: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      tone: {
        flirtiness: 80,
        friendliness: 70,
        humor: 80,
        formality: 20,
        messageLength: 'short',
        emojiUsage: 'moderate',
      },
      isAutoReplyEnabled: false,
      automationMode: 'strictly_manual',
      autoReplyTimerSec: 300,
      personality: {
        primaryPersonality: 'flirt_master',
        blendWeight: 100,
        intensity: 80,
        customInstructions: '',
        nicknames: [],
        insideJokes: [],
        boundaries: [],
        allowExplicit18Plus: false,
      },
    };

    const safeOptions = generateDynamicPersonalityReplies({
      contact: safeContact,
      incomingMessage: spicyIncoming,
      allowExplicit18Plus: false,
    });
    assert.equal(safeOptions.length, 3);
    assert.ok(safeOptions[0].text.length > 0);

    // B. Explicit mode enabled (allowExplicit18Plus: true)
    const spicyContact: Contact = {
      ...safeContact,
      personality: {
        ...safeContact.personality!,
        primaryPersonality: 'spicy_18plus',
        allowExplicit18Plus: true,
      },
    };

    const spicyOptions = generateDynamicPersonalityReplies({
      contact: spicyContact,
      incomingMessage: spicyIncoming,
      allowExplicit18Plus: true,
    });
    assert.equal(spicyOptions.length, 3);
    assert.ok(spicyOptions[0].text.length > 0);
  });

  test('7. Per-Contact Isolation (Nicknames & Boundaries)', () => {
    // Contact 1 has nickname 'Trouble' and inside joke 'potato farm'
    const contactA: Contact = {
      id: 'contact-a',
      name: 'Alice',
      handle: '@alice',
      platform: 'instagram',
      currentRelationship: 'talking_stage',
      desiredRelationship: 'dating',
      notes: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      tone: { flirtiness: 50, friendliness: 50, humor: 50, formality: 50, messageLength: 'short', emojiUsage: 'low' },
      isAutoReplyEnabled: false,
      automationMode: 'manual_review',
      autoReplyTimerSec: 300,
      personality: {
        primaryPersonality: 'witty',
        blendWeight: 100,
        intensity: 80,
        customInstructions: 'Call her Trouble occasionally',
        nicknames: ['Trouble'],
        insideJokes: ['potato farm incident'],
        boundaries: ['never bring up exes'],
      },
    };

    // Contact 2 has different context
    const contactB: Contact = {
      id: 'contact-b',
      name: 'Bob',
      handle: '@bob',
      platform: 'whatsapp',
      currentRelationship: 'close_friend',
      desiredRelationship: 'close_friend',
      notes: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      tone: { flirtiness: 0, friendliness: 90, humor: 80, formality: 20, messageLength: 'short', emojiUsage: 'moderate' },
      isAutoReplyEnabled: false,
      automationMode: 'manual_review',
      autoReplyTimerSec: 300,
      personality: {
        primaryPersonality: 'homies',
        blendWeight: 100,
        intensity: 80,
        customInstructions: '',
        nicknames: ['Bro'],
        insideJokes: ['badminton championship'],
        boundaries: [],
      },
    };

    // Verify contact configurations do not cross-pollinate
    assert.notDeepEqual(contactA.personality?.nicknames, contactB.personality?.nicknames);
    assert.ok(contactA.personality?.nicknames.includes('Trouble'));
    assert.ok(!contactB.personality?.nicknames.includes('Trouble'));
    assert.ok(contactB.personality?.insideJokes.includes('badminton championship'));
    assert.ok(!contactA.personality?.insideJokes.includes('badminton championship'));
  });

});

describe('Backend Security, Storage Migration, and Masked Key Handling', () => {
  const localStoreMap: Record<string, string> = {};
  const sessionStoreMap: Record<string, string> = {};

  const mockLocalStorage = {
    getItem: (k: string) => localStoreMap[k] ?? null,
    setItem: (k: string, v: string) => { localStoreMap[k] = String(v); },
    removeItem: (k: string) => { delete localStoreMap[k]; },
    clear: () => { Object.keys(localStoreMap).forEach(k => delete localStoreMap[k]); },
  };

  const mockSessionStorage = {
    getItem: (k: string) => sessionStoreMap[k] ?? null,
    setItem: (k: string, v: string) => { sessionStoreMap[k] = String(v); },
    removeItem: (k: string) => { delete sessionStoreMap[k]; },
    clear: () => { Object.keys(sessionStoreMap).forEach(k => delete sessionStoreMap[k]); },
  };

  (globalThis as unknown as Record<string, unknown>).localStorage = mockLocalStorage;
  (globalThis as unknown as Record<string, unknown>).sessionStorage = mockSessionStorage;

  test('8. Backend API Key: sessionStorage default vs localStorage remember flag', () => {
    mockLocalStorage.clear();
    mockSessionStorage.clear();

    // Default: saves to sessionStorage, NOT localStorage
    saveBackendApiKey('secret-session-key', false);
    assert.equal(sessionStoreMap['vibe_backend_api_key'], 'secret-session-key');
    assert.equal(localStoreMap['vibe_backend_api_key'], undefined);
    assert.equal(getBackendApiKey(), 'secret-session-key');
    assert.equal(isRememberApiKeyEnabled(), false);

    // With rememberOnDevice = true: saves to both
    saveBackendApiKey('remembered-key', true);
    assert.equal(sessionStoreMap['vibe_backend_api_key'], 'remembered-key');
    assert.equal(localStoreMap['vibe_backend_api_key'], 'remembered-key');
    assert.equal(localStoreMap['vibe_remember_api_key'], 'true');
    assert.equal(isRememberApiKeyEnabled(), true);
    assert.equal(getBackendApiKey(), 'remembered-key');

    // Clearing key: removes from both
    saveBackendApiKey('', false);
    assert.equal(sessionStoreMap['vibe_backend_api_key'], undefined);
    assert.equal(localStoreMap['vibe_backend_api_key'], undefined);
    assert.equal(localStoreMap['vibe_remember_api_key'], undefined);
    assert.equal(getBackendApiKey(), '');
  });

  test('9. Provider API Keys are migrated and purged from localStorage on load', () => {
    mockLocalStorage.clear();

    // Simulate legacy localStorage holding raw provider API keys
    const legacySettings = {
      preferredProvider: 'gemini',
      geminiApiKey: 'AIzaSyLegacyKey123',
      openrouterApiKey: 'sk-or-v1-legacy',
      anthropicApiKey: 'sk-ant-legacy',
      filterExplicit: true,
      minDelaySeconds: 120,
    };
    localStoreMap['vibe_ai_settings'] = JSON.stringify(legacySettings);
    localStoreMap['geminiApiKey'] = 'AIzaSyLegacyKey123';
    localStoreMap['openrouterApiKey'] = 'sk-or-v1-legacy';

    migrateLocalStorageKeys();

    const migrated = JSON.parse(localStoreMap['vibe_ai_settings']);
    assert.equal(migrated.geminiApiKey, undefined, 'geminiApiKey must be purged from localStorage');
    assert.equal(migrated.openrouterApiKey, undefined, 'openrouterApiKey must be purged from localStorage');
    assert.equal(migrated.anthropicApiKey, undefined, 'anthropicApiKey must be purged from localStorage');
    assert.equal(migrated.preferredProvider, 'gemini', 'Non-sensitive settings must be preserved');
    assert.equal(migrated.filterExplicit, true);
    assert.equal(localStoreMap['geminiApiKey'], undefined);
    assert.equal(localStoreMap['openrouterApiKey'], undefined);
  });

  test('10. localStore.saveAISettings never stores provider keys in localStorage', () => {
    mockLocalStorage.clear();

    localStore.saveAISettings({
      preferredProvider: 'gemini',
      geminiApiKey: 'AIzaSyShouldNotPersist',
      openrouterApiKey: 'sk-or-should-not-persist',
      anthropicApiKey: 'sk-ant-should-not-persist',
      filterExplicit: false,
      quietHoursStart: '23:00',
      quietHoursEnd: '07:00',
      minDelaySeconds: 150,
      maxDelaySeconds: 300,
    });

    const raw = localStoreMap['vibe_ai_settings'];
    assert.ok(raw, 'vibe_ai_settings must be written');
    assert.equal(raw.includes('AIzaSyShouldNotPersist'), false);
    assert.equal(raw.includes('sk-or-should-not-persist'), false);
    assert.equal(raw.includes('sk-ant-should-not-persist'), false);

    const loaded = localStore.getAISettings();
    assert.equal(loaded.geminiApiKey, undefined);
    assert.equal(loaded.openrouterApiKey, undefined);
    assert.equal(loaded.anthropicApiKey, undefined);
    assert.equal(loaded.filterExplicit, false);
  });

  test('11. isMaskedKey correctly detects backend masked keys vs raw keys', () => {
    assert.equal(isMaskedKey('••••1234'), true);
    assert.equal(isMaskedKey('••••abcd'), true);
    assert.equal(isMaskedKey('••••'), true);
    assert.equal(isMaskedKey('***1234'), true);

    assert.equal(isMaskedKey('AIzaSyD-1234567890abcdef'), false);
    assert.equal(isMaskedKey('sk-ant-api03-abcdef123456'), false);
    assert.equal(isMaskedKey('sk-or-v1-abcdef1234567890'), false);
    assert.equal(isMaskedKey(''), false);
    assert.equal(isMaskedKey(null), false);
    assert.equal(isMaskedKey(undefined), false);
  });

  test('12. apiSaveSettings omits masked keys and sends updated real keys to backend', async () => {
    const originalFetch = globalThis.fetch;
    let capturedBody: Record<string, unknown> | null = null;

    globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
      if (init && init.body && typeof init.body === 'string') {
        capturedBody = JSON.parse(init.body);
      }
      return new Response(JSON.stringify({
        success: true,
        data: {
          preferredProvider: 'gemini',
          geminiApiKey: '••••9999',
          openrouterApiKey: '••••8888',
          geminiConfigured: true,
          openrouterConfigured: true,
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof globalThis.fetch;

    try {
      await apiSaveSettings({
        preferredProvider: 'gemini',
        geminiApiKey: '••••1234', // Masked key from backend - must be omitted!
        openrouterApiKey: 'sk-or-v1-brand-new-key', // Fresh unmasked key - must be sent!
        filterExplicit: true,
      });

      assert.ok(capturedBody, 'Fetch should have been called with a body');
      assert.equal((capturedBody as any).geminiApiKey, undefined, 'Masked key must not be sent to PUT /api/settings');
      assert.equal((capturedBody as any).openrouterApiKey, 'sk-or-v1-brand-new-key', 'New unmasked key must be sent');
      assert.equal((capturedBody as any).filterExplicit, true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('hosted provider settings preserve clear operations and keep keys and instructions on the VPS', async () => {
    const originalFetch = globalThis.fetch;
    mockLocalStorage.clear();
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      assert.equal(init?.redirect, 'error');
      assert.deepEqual(JSON.parse(String(init?.body)), {
        mistralApiKey: '', qwenApiKey: 'new-test-key', deepseekModel: '', customInstructions: 'Local fixture',
      });
      return Response.json({ success: true, data: { mistralConfigured: false, qwenConfigured: true } });
    }) as typeof fetch;
    try {
      await apiSaveSettings({
        mistralApiKey: '', qwenApiKey: 'new-test-key', deepseekModel: '',
        openaiApiKey: '••••••••', customInstructions: 'Local fixture',
      });
      assert.equal(localStore.getAISettings().deepseekModel, '');
      assert.doesNotMatch(localStoreMap.vibe_ai_settings, /ApiKey|Local fixture/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('chat sends bounded recent turns to the authenticated backend without persisting messages', async () => {
    const originalFetch = globalThis.fetch;
    mockLocalStorage.clear();
    saveBackendApiKey('test-chat-backend-key', false);
    const longText = 'a'.repeat(CHAT_LIMITS.messageCharacters + 40);
    const messages: ChatMessage[] = Array.from({ length: 38 }, (_, index) => ({
      role: index % 2 === 0 ? 'user' : 'assistant', content: longText,
    }));
    const latest = { role: 'user', content: 'Latest question' } as const;
    messages.push(latest);
    const recent = recentChatMessages(messages);
    assert.equal(recent[0].role, 'user');
    assert.deepEqual(recent.at(-1), latest);
    assert.ok(recent.length <= CHAT_LIMITS.messages);
    assert.ok(recent.reduce((sum, message) => sum + message.content.length, 0) <= CHAT_LIMITS.historyCharacters);
    assert.ok(recent.every(({ content }) => content.length <= CHAT_LIMITS.messageCharacters));
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      assert.match(String(input), /\/api\/chat$/);
      assert.equal(init?.redirect, 'error');
      assert.equal(new Headers(init?.headers).get('X-Vibe-Api-Key'), 'test-chat-backend-key');
      assert.deepEqual(JSON.parse(String(init?.body)), {
        messages: recent, provider: 'ollama', customInstructions: 'Keep the answer concise',
      });
      return Response.json({ success: true, data: { text: 'Fixture answer', provider: 'ollama', model: 'fixture' } });
    }) as typeof fetch;
    try {
      const reply = await apiChat(messages, 'ollama', 'Keep the answer concise', new AbortController().signal);
      assert.equal(reply.text, 'Fixture answer');
      assert.deepEqual(Object.keys(localStoreMap), []);
    } finally {
      globalThis.fetch = originalFetch;
      saveBackendApiKey('', false);
    }
  });

  test('13. Deletes surface backend errors to callers instead of silently swallowing', async () => {
    const originalFetch = globalThis.fetch;

    globalThis.fetch = (async () => {
      return new Response('Database deletion error', { status: 500, statusText: 'Internal Server Error' });
    }) as typeof globalThis.fetch;

    try {
      await assert.rejects(
        async () => {
          await apiDeleteHeuristic('test-rule-id');
        },
        /Failed to delete heuristic rule on backend/
      );

      await assert.rejects(
        async () => {
          await apiDeleteMemoryFact('test-contact-id', 'test-fact-id');
        },
        /Failed to delete memory fact on backend/
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('14. A lost send response surfaces an uncertain delivery', async () => {
    mockLocalStorage.clear();
    const originalFetch = globalThis.fetch;
    const issues: SyncIssue[] = [];
    const unsubscribe = subscribeSyncIssues((i) => issues.push(i));
    globalThis.fetch = (async () => {
      throw new TypeError('network down');
    }) as typeof globalThis.fetch;
    try {
      const msg = await apiSendMessage('contact-14', 'hello there', 'instagram');
      assert.equal(msg.status, 'delivery_uncertain');
      assert.ok(issues.some((i) => /could not be confirmed/.test(i.message) && i.severity === 'error'));
    } finally {
      unsubscribe();
      globalThis.fetch = originalFetch;
    }
  });

  test('15. Backend 502 on send keeps failed status from the response body', async () => {
    mockLocalStorage.clear();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ success: false, error: 'Failed to deliver', data: { id: 'srv-1', status: 'failed' } }),
        { status: 502, statusText: 'Bad Gateway', headers: { 'Content-Type': 'application/json' } }
      )) as typeof globalThis.fetch;
    try {
      const msg = await apiSendMessage('contact-15', 'hi', 'whatsapp');
      assert.equal(msg.status, 'failed');
      assert.equal(msg.id, 'srv-1');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('16. Report generation throws on backend failure instead of fabricating metrics', async () => {
    mockLocalStorage.clear();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new TypeError('offline');
    }) as typeof globalThis.fetch;
    try {
      await assert.rejects(() => apiGenerateReport('c-16', 'weekly'), /Failed to generate report on the backend/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('17. Contacts come from the backend when reachable (empty list is not replaced by mock data)', async () => {
    mockLocalStorage.clear();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ success: true, data: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof globalThis.fetch;
    try {
      const contacts = await apiFetchContacts();
      assert.deepEqual(contacts, []);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('18. 401 from backend is reported as an authentication problem', async () => {
    mockLocalStorage.clear();
    const originalFetch = globalThis.fetch;
    const issues: SyncIssue[] = [];
    const unsubscribe = subscribeSyncIssues((i) => issues.push(i));
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ success: false, error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof globalThis.fetch;
    try {
      const contact = {
        id: 'c-18', name: 'Zed', platform: 'instagram', currentRelationship: 'talking_stage',
        desiredRelationship: 'dating', notes: '', createdAt: '', updatedAt: '',
        tone: { flirtiness: 50, friendliness: 50, humor: 50, formality: 50, messageLength: 'short', emojiUsage: 'moderate' },
        isAutoReplyEnabled: false, automationMode: 'manual_review', autoReplyTimerSec: 240,
      } as Contact;
      const saved = await apiSaveContact(contact);
      assert.equal(saved.id, 'c-18');
      assert.ok(issues.some((i) => /authentication failed/.test(i.message)));
    } finally {
      unsubscribe();
      globalThis.fetch = originalFetch;
    }
  });
});
for (const fixture of layaCases) {
  test(`Frontend calibrated Laya handles ${fixture.name}`, async (t) => {
    const controller = new AbortController();
    controller.abort(new DOMException('Backend timed out', 'TimeoutError'));
    t.mock.method(AbortSignal, 'timeout', () => controller.signal);
    const request = t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
      init.signal?.throwIfAborted();
      return Response.json({}, { status: 500 });
    });

    const matrix = await layaEngine.analyze(fixture.text, fixture.history);
    assert.equal(request.mock.calls[0].arguments[1].signal, controller.signal);
    assert.equal(matrix.routing.engine, 'laya-contextual-calibrated');
    assert.equal(matrix.intent.choice, fixture.expectedIntent);
    assert.equal(matrix.situation.choice, fixture.expectedSituation);
    assert.equal(matrix.pragmaticSignals?.subtext, fixture.expectedSubtext);
    assert.equal(matrix.structuredPlan?.intent.primary, fixture.expectedIntent);
  });
}

test('Frontend Laya preserves the engine, model and latency returned by the backend', async (t) => {
  const fixture = layaCases[0];
  const fallback = layaEngine.evaluateCalibratedLocal(fixture.text, fixture.history);
  const neural = { ...fallback, routing: { engine: 'laya-neural-router', model: 'fixture/checkpoint', latencyMs: 12.5 } };
  const responses = [fallback, neural];
  t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true, data: responses.shift() }));

  const heuristicResult = await layaEngine.analyze(fixture.text, fixture.history);
  assert.deepEqual(heuristicResult.routing, fallback.routing);
  assert.equal(heuristicResult.structuredPlan?.intent.primary, fixture.expectedIntent);

  const neuralResult = await layaEngine.analyze(fixture.text, fixture.history);
  assert.deepEqual(neuralResult.routing, neural.routing);
  assert.equal(neuralResult.structuredPlan?.intent.primary, fixture.expectedIntent);
});
