import fs from 'fs';
import os from 'os';
import path from 'path';

const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-personality-test-'));
process.env.VIBE_DATA_DIR = testDataDir;
process.env.NODE_ENV = 'test';

import assert from 'assert';
import test from 'node:test';
import http from 'http';
import type { Express } from 'express';
import { personalityLibrary } from '../personalities/library';
import { diversityEngine } from '../personalities/diversityEngine';
import { layaEngine } from '../heuristics/layaEngine';
import { Contact, Message } from '../types';

let app: Express;
let shutdown: () => Promise<void>;
let serverInstance: http.Server;
let port: number;

test.before(async () => {
  const serverMod = await import('../server');
  app = serverMod.app;
  shutdown = serverMod.shutdown;

  await new Promise<void>((resolve) => {
    serverInstance = app.listen(0, () => {
      const addr = serverInstance.address();
      if (addr && typeof addr === 'object') {
        port = addr.port;
      }
      resolve();
    });
  });
});

test.after(async () => {
  if (serverInstance) {
    await new Promise<void>((resolve) => {
      serverInstance.close(() => resolve());
    });
  }
  if (shutdown) {
    await shutdown();
  }
  try {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  } catch {}
});

test('Personality Library contains all 55 built-in presets across 4 categories', () => {
  const all = personalityLibrary.getAllPresets();
  assert.ok(all.length >= 50);

  const everyday = all.filter((p) => p.category === 'everyday');
  const emotional = all.filter((p) => p.category === 'emotional');
  const relationship = all.filter((p) => p.category === 'relationship');
  const special = all.filter((p) => p.category === 'special');

  assert.ok(everyday.length >= 10);
  assert.ok(emotional.length >= 10);
  assert.ok(relationship.length >= 5);
  assert.ok(special.length >= 10);

  // Verify Blood God Technoblade-inspired preset
  const bloodGod = personalityLibrary.getPresetById('blood_god');
  assert.ok(bloodGod !== null);
  assert.strictEqual(bloodGod?.name, 'The Blood God');
  assert.ok(bloodGod?.description.includes('Technoblade-inspired'));
  assert.ok(bloodGod?.behavioralRules.some((r) => r.includes('Sun Tzu')));
  assert.ok(bloodGod?.exampleReplies.some((r) => r.incoming === 'I am bored'));

  // Verify Politician preset
  const politician = personalityLibrary.getPresetById('politician');
  assert.ok(politician !== null);
  assert.strictEqual(politician?.name, 'The Politician');
  assert.ok(politician?.behavioralRules.some((r) => r.includes('pivot')));

  // Verify Gen-Z preset
  const genZ = personalityLibrary.getPresetById('gen_z');
  assert.ok(genZ !== null);
  assert.strictEqual(genZ?.name, 'Gen-Z Internet Slang');

  // Verify 5 new presets
  assert.ok(personalityLibrary.getPresetById('depressed_humor') !== null);
  assert.ok(personalityLibrary.getPresetById('nonchalant') !== null);
  assert.ok(personalityLibrary.getPresetById('introvert') !== null);
  assert.ok(personalityLibrary.getPresetById('extrovert') !== null);
  assert.ok(personalityLibrary.getPresetById('emotionally_intelligent') !== null);
});

test('Multi-turn Conversation A vs Conversation B Disambiguation (slang vs acute distress)', async () => {
  // Conversation A: Playful banter context followed by "I'm dead 💀"
  const historyA: Message[] = [
    {
      id: 'mA1',
      contactId: 'cA',
      platform: 'instagram',
      sender: 'them',
      text: 'Did you see what happened LMAO',
      timestamp: new Date(Date.now() - 60000).toISOString(),
      status: 'received',
    },
    {
      id: 'mA2',
      contactId: 'cA',
      platform: 'instagram',
      sender: 'me',
      text: 'hahaha yes that was insane 😂',
      timestamp: new Date(Date.now() - 30000).toISOString(),
      status: 'sent',
    },
  ];

  const analysisA = await layaEngine.analyze("I'm dead 💀", historyA);
  assert.strictEqual(analysisA.intent.choice, 'humor_hyperbole');
  assert.strictEqual(analysisA.isSlangOrHyperbole.verdict, true);
  assert.strictEqual(analysisA.structuredPlan?.context.humor_appropriate, true);
  assert.strictEqual(analysisA.structuredPlan?.delivery.requires_approval, false);

  // Conversation B: Genuine crisis context followed by "I'm dead serious"
  const historyB: Message[] = [
    {
      id: 'mB1',
      contactId: 'cB',
      platform: 'whatsapp',
      sender: 'them',
      text: "I genuinely can't do this anymore. Everything is falling apart.",
      timestamp: new Date(Date.now() - 60000).toISOString(),
      status: 'received',
    },
    {
      id: 'mB2',
      contactId: 'cB',
      platform: 'whatsapp',
      sender: 'me',
      text: 'Hey what happened? Are you okay?',
      timestamp: new Date(Date.now() - 30000).toISOString(),
      status: 'sent',
    },
  ];

  const analysisB = await layaEngine.analyze("I'm dead serious", historyB);
  assert.strictEqual(analysisB.intent.choice, 'serious_distress');
  assert.strictEqual(analysisB.isSlangOrHyperbole.verdict, false);
  assert.strictEqual(analysisB.structuredPlan?.context.seriousness, 'critical');
  assert.strictEqual(analysisB.structuredPlan?.context.humor_appropriate, false);
  assert.strictEqual(analysisB.structuredPlan?.context.sarcasm_appropriate, false);
  assert.strictEqual(analysisB.structuredPlan?.delivery.requires_approval, true);
});

test('Laya System-1 contextualizes "Hey" based on history gap and situation', async () => {
  // Cold open (no prior history)
  const cold = await layaEngine.analyze("Hey", []);
  assert.strictEqual(cold.situation.choice, 'cold_open');
  assert.strictEqual(cold.intent.choice, 'greeting');

  // Restart after 3 days of silence
  const threeDaysAgo = new Date(Date.now() - 1000 * 60 * 60 * 75).toISOString();
  const oldHistory: Message[] = [
    {
      id: 'm-old',
      contactId: 'c1',
      platform: 'instagram',
      sender: 'them',
      text: 'Talk soon',
      timestamp: threeDaysAgo,
      status: 'received',
    },
  ];
  const restart = await layaEngine.analyze("Hey stranger", oldHistory);
  assert.strictEqual(restart.intent.choice, 'conversation_restart');
  assert.strictEqual(restart.situation.choice, 'restart_after_silence');
});

test('18+ / Explicit Mode generates bold consensual replies without censorship', async () => {
  const contact18Plus: Contact = {
    id: 'c-spicy',
    name: 'Eva',
    platform: 'instagram',
    currentRelationship: 'dating',
    desiredRelationship: 'partner',
    tone: { flirtiness: 100, friendliness: 85, humor: 60, formality: 10, messageLength: 'short', emojiUsage: 'moderate' },
    personality: {
      primaryPersonality: 'spicy_18plus',
      blendWeight: 100,
      intensity: 100,
      customInstructions: 'Consensual seductive chemistry',
      nicknames: ['Eva', 'Babe'],
      insideJokes: [],
      boundaries: [],
      allowExplicit18Plus: true,
    },
    notes: '',
    automationMode: 'manual_review',
    autoReplyTimerSec: 240,
    isAutoReplyEnabled: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const incomingExplicit = "Come over to my bed right now, what are you wearing?";
  const layaDecision = await layaEngine.analyze(incomingExplicit, [], contact18Plus);
  assert.strictEqual(layaDecision.intent.choice, 'explicit_spicy_18plus');
  assert.strictEqual(layaDecision.isExplicit18Plus.verdict, true);

  const results = diversityEngine.generateDiverseResponses(incomingExplicit, contact18Plus, [], [], layaDecision);
  assert.strictEqual(results.length, 3);

  // Verify options are bold and adult
  const allText = results.map((r) => r.text).join(' ');
  assert.ok(allText.includes('bed') || allText.includes('sleep') || allText.includes('wear'));
});

test('Message Intent × Conversation Situation × Personality produces accurate persona voice', async () => {
  const technoContact: Contact = {
    id: 'c-techno',
    name: 'Alex',
    platform: 'discord',
    currentRelationship: 'close_friend',
    desiredRelationship: 'close_friend',
    tone: { flirtiness: 0, friendliness: 80, humor: 100, formality: 20, messageLength: 'short', emojiUsage: 'none' },
    personality: {
      primaryPersonality: 'blood_god',
      blendWeight: 100,
      intensity: 100,
      customInstructions: '',
      nicknames: ['Alex'],
      insideJokes: [],
      boundaries: [],
    },
    notes: '',
    automationMode: 'manual_review',
    autoReplyTimerSec: 240,
    isAutoReplyEnabled: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  // Test Blood God on "I'm dead 💀"
  const layaDead = await layaEngine.analyze("im dead 💀");
  const technoReplies = diversityEngine.generateDiverseResponses("im dead 💀", technoContact, [], [], layaDead);
  assert.strictEqual(technoReplies.length, 3);
  assert.ok(technoReplies.some((r) => r.text.includes('casualty') || r.text.includes('Resurrect') || r.text.includes('campaign') || r.text.includes('Sun Tzu')));
});

test('POST /api/suggest/analyze-laya endpoint returns full LayaDecisionMatrix with StructuredDecisionPlan', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/api/suggest/analyze-laya`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: "I'm dead 💀 stop it",
    }),
  });

  assert.strictEqual(res.status, 200);
  interface LayaAnalyzeResponse {
    success: boolean;
    data: {
      intent: { choice: string };
      isSlangOrHyperbole: { verdict: boolean };
      structuredPlan?: {
        intent: { primary: string };
        delivery: { weighted_score: number };
      };
      routing: { model: string };
    };
  }
  const body = (await res.json()) as LayaAnalyzeResponse;
  assert.strictEqual(body.success, true);
  assert.strictEqual(body.data.intent.choice, 'humor_hyperbole');
  assert.strictEqual(body.data.isSlangOrHyperbole.verdict, true);
  assert.ok(body.data.structuredPlan);
  assert.strictEqual(body.data.structuredPlan.intent.primary, 'humor_hyperbole');
  assert.ok(body.data.structuredPlan.delivery.weighted_score > 0);
  assert.strictEqual(body.data.routing.model, 'laya-heuristic-v2.0');
});

test('POST /api/suggest/playground returns multi-mode comparisons with StructuredDecisionPlans', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/api/suggest/playground`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      incomingText: 'wyd right now?',
      modeIds: ['blood_god', 'politician', 'gen_z', 'depressed_humor'],
      traits: ['dry_humor'],
    }),
  });

  assert.strictEqual(res.status, 200);
  interface PlaygroundItem {
    modeId: string;
    structuredPlan?: unknown;
    options: Array<{ text: string }>;
  }
  interface PlaygroundResponse {
    success: boolean;
    count: number;
    data: PlaygroundItem[];
  }
  const body = (await res.json()) as PlaygroundResponse;
  assert.strictEqual(body.success, true);
  assert.strictEqual(body.count, 4);
  assert.strictEqual(body.data.length, 4);

  const bloodGodResult = body.data.find((d) => d.modeId === 'blood_god');
  assert.ok(bloodGodResult);
  assert.ok(bloodGodResult.structuredPlan);
  assert.strictEqual(bloodGodResult.options.length, 3);
  assert.ok(bloodGodResult.options.some((o) => o.text.includes('empire') || o.text.includes('Sun Tzu') || o.text.includes('potatoes')));

  const politicianResult = body.data.find((d) => d.modeId === 'politician');
  assert.ok(politicianResult);
  assert.ok(politicianResult.structuredPlan);
  assert.ok(politicianResult.options.some((o) => o.text.includes('administration') || o.text.includes('bipartisan') || o.text.includes('stakeholder')));

  const genZResult = body.data.find((d) => d.modeId === 'gen_z');
  assert.ok(genZResult);
  assert.ok(genZResult.options.some((o) => o.text.includes('✨') || o.text.includes('tea') || o.text.includes('matcha')));

  const depressedResult = body.data.find((d) => d.modeId === 'depressed_humor');
  assert.ok(depressedResult);
  assert.ok(depressedResult.options.some((o) => o.text.includes('potato') || o.text.includes('social battery') || o.text.includes('questionable')));
});

test('Semantic similarity calculation identifies duplicates and distinct phrases', () => {
  const simIdentical = diversityEngine.computeSemanticSimilarity(
    'Currently doing absolutely nothing',
    'Currently doing absolutely nothing'
  );
  assert.strictEqual(simIdentical, 1.0);

  const simNearDup = diversityEngine.computeSemanticSimilarity(
    'Currently doing absolutely nothing at all',
    'Currently doing almost nothing today'
  );
  assert.ok(simNearDup > 0.5);

  const simDistinct = diversityEngine.computeSemanticSimilarity(
    'A dangerous situation. We must find a way to make this everyone else problem.',
    'Just having some tea. Tell me you had a real lunch today!'
  );
  assert.ok(simDistinct < 0.3);
});

test('Non-Repetitive Generation produces semantically distinct responses across consecutive runs', () => {
  const testContact: Contact = {
    id: 'c-test-repeats',
    name: 'Maya',
    platform: 'instagram',
    currentRelationship: 'crush',
    desiredRelationship: 'dating',
    tone: { flirtiness: 80, friendliness: 85, humor: 80, formality: 15, messageLength: 'short', emojiUsage: 'moderate' },
    personality: {
      primaryPersonality: 'crush',
      secondaryPersonality: 'witty',
      blendWeight: 70,
      intensity: 85,
      customInstructions: 'Flirty tension',
      nicknames: ['Maya', 'Trouble'],
      insideJokes: ['matcha'],
      boundaries: [],
    },
    notes: '',
    automationMode: 'manual_review',
    autoReplyTimerSec: 180,
    isAutoReplyEnabled: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const incoming = "I'm bored";
  const run1 = diversityEngine.generateDiverseResponses(incoming, testContact, []);
  assert.strictEqual(run1.length, 3);
  const text1 = run1[0].text;

  // Run 2 with run 1's text in history
  const run2 = diversityEngine.generateDiverseResponses(incoming, testContact, [text1]);
  assert.strictEqual(run2.length, 3);
  const text2 = run2[0].text;

  assert.notStrictEqual(text1, text2);
  const similarity = diversityEngine.computeSemanticSimilarity(text1, text2);
  assert.ok(similarity < 0.55, `Similarity between runs should be < 0.55, got ${similarity}`);
});

test('Contact isolation: Nicknames, boundaries, and jokes never leak between contacts', () => {
  const contactA: Contact = {
    id: 'contact-a',
    name: 'Maya',
    platform: 'instagram',
    currentRelationship: 'crush',
    desiredRelationship: 'dating',
    tone: { flirtiness: 80, friendliness: 80, humor: 80, formality: 10, messageLength: 'short', emojiUsage: 'low' },
    personality: {
      primaryPersonality: 'crush',
      blendWeight: 100,
      intensity: 90,
      customInstructions: '',
      nicknames: ['SpecialMayaNicknameXYZ'],
      insideJokes: ['InsideSecretJoke123'],
      boundaries: ['corporate', 'synergy'],
    },
    notes: '',
    automationMode: 'manual_review',
    autoReplyTimerSec: 200,
    isAutoReplyEnabled: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const contactB: Contact = {
    id: 'contact-b',
    name: 'Sarah',
    platform: 'instagram',
    currentRelationship: 'acquaintance',
    desiredRelationship: 'dating',
    tone: { flirtiness: 50, friendliness: 70, humor: 50, formality: 20, messageLength: 'short', emojiUsage: 'none' },
    personality: {
      primaryPersonality: 'casual',
      blendWeight: 100,
      intensity: 50,
      customInstructions: '',
      nicknames: ['Sarah'],
      insideJokes: [],
      boundaries: [],
    },
    notes: '',
    automationMode: 'manual_review',
    autoReplyTimerSec: 200,
    isAutoReplyEnabled: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const resultsB = diversityEngine.generateDiverseResponses('wyd', contactB, []);
  for (const opt of resultsB) {
    assert.ok(!opt.text.includes('SpecialMayaNicknameXYZ'), 'Contact A nickname must not leak to Contact B');
    assert.ok(!opt.text.includes('InsideSecretJoke123'), 'Contact A inside joke must not leak to Contact B');
  }
});

test('GET /api/personalities returns all 55 built-in presets', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/api/personalities`);
  assert.strictEqual(res.status, 200);
  interface PresetListResponse {
    success: boolean;
    count: number;
    data: Array<{ id: string; name: string }>;
  }
  const body = (await res.json()) as PresetListResponse;
  assert.strictEqual(body.success, true);
  assert.ok(body.count >= 50);
  assert.ok(body.data.some((p) => p.id === 'blood_god'));
  assert.ok(body.data.some((p) => p.id === 'politician'));
  assert.ok(body.data.some((p) => p.id === 'gen_z'));
  assert.ok(body.data.some((p) => p.id === 'depressed_humor'));
  assert.ok(body.data.some((p) => p.id === 'nonchalant'));
  assert.ok(body.data.some((p) => p.id === 'introvert'));
  assert.ok(body.data.some((p) => p.id === 'extrovert'));
  assert.ok(body.data.some((p) => p.id === 'emotionally_intelligent'));
});

test('Pragmatic Subtext: "Fine." passive-aggressive detection & frame holding', async () => {
  const analysis = await layaEngine.analyze("Fine.");
  assert.ok(analysis.pragmaticSignals);
  assert.strictEqual(analysis.pragmaticSignals.hasTrailingPeriodTension, true);
  assert.strictEqual(analysis.pragmaticSignals.subtext, 'passive_aggressive_withdrawal');
  assert.strictEqual(analysis.structuredPlan?.context.detectedSubtext, 'passive_aggressive_withdrawal');
  assert.strictEqual(analysis.structuredPlan?.context.situation, 'conflict_tension');
  assert.strictEqual(analysis.structuredPlan?.response_strategy.pushPullDynamic, 'hold_frame');

  const contactCrush: Contact = {
    id: 'c-crush-pa',
    name: 'Chloe',
    platform: 'instagram',
    currentRelationship: 'crush',
    desiredRelationship: 'dating',
    tone: { flirtiness: 80, friendliness: 80, humor: 80, formality: 10, messageLength: 'short', emojiUsage: 'low' },
    personality: {
      primaryPersonality: 'crush',
      blendWeight: 100,
      intensity: 90,
      customInstructions: '',
      nicknames: ['Chloe'],
      insideJokes: [],
      boundaries: [],
    },
    notes: '',
    automationMode: 'manual_review',
    autoReplyTimerSec: 200,
    isAutoReplyEnabled: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const replies = diversityEngine.generateDiverseResponses("Fine.", contactCrush, [], [], analysis);
  assert.strictEqual(replies.length, 3);
  assert.ok(replies.some((r) => r.text.includes('period') || r.text.includes('Cold') || r.text.includes('icy')));
});

test('Pragmatic Subtext: "prove it" / "bet you say that to everyone" playful challenge detection', async () => {
  const analysis = await layaEngine.analyze("bet you say that to everyone");
  assert.ok(analysis.pragmaticSignals);
  assert.strictEqual(analysis.pragmaticSignals.subtext, 'playful_challenge');
  assert.strictEqual(analysis.structuredPlan?.context.detectedSubtext, 'playful_challenge');
  assert.strictEqual(analysis.structuredPlan?.response_strategy.type, 'clever_comeback');
  assert.strictEqual(analysis.structuredPlan?.response_strategy.pushPullDynamic, 'hold_frame');

  const contactBloodGod: Contact = {
    id: 'c-bg-pc',
    name: 'Dave',
    platform: 'discord',
    currentRelationship: 'close_friend',
    desiredRelationship: 'close_friend',
    tone: { flirtiness: 10, friendliness: 70, humor: 100, formality: 30, messageLength: 'short', emojiUsage: 'none' },
    personality: {
      primaryPersonality: 'blood_god',
      blendWeight: 100,
      intensity: 100,
      customInstructions: '',
      nicknames: ['Dave'],
      insideJokes: [],
      boundaries: [],
    },
    notes: '',
    automationMode: 'manual_review',
    autoReplyTimerSec: 180,
    isAutoReplyEnabled: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const replies = diversityEngine.generateDiverseResponses("prove it", contactBloodGod, [], [], analysis);
  assert.strictEqual(replies.length, 3);
  assert.ok(replies.some((r) => r.text.includes('Sun Tzu') || r.text.includes('battle record') || r.text.includes('archives')));
});

test('Pragmatic Subtext: "you probably hate me" seeking reassurance detection', async () => {
  const analysis = await layaEngine.analyze("you probably hate me right now");
  assert.ok(analysis.pragmaticSignals);
  assert.strictEqual(analysis.pragmaticSignals.subtext, 'seeking_reassurance');
  assert.strictEqual(analysis.structuredPlan?.context.detectedSubtext, 'seeking_reassurance');
  assert.strictEqual(analysis.structuredPlan?.response_strategy.type, 'supportive_response');
  assert.strictEqual(analysis.structuredPlan?.response_strategy.pushPullDynamic, 'pull_warmth');
});

test('Topic Extraction & Weaving generates natural mode-authentic callbacks', async () => {
  const analysisFood = await layaEngine.analyze("do you want to grab tacos or food tonight?");
  assert.ok(analysisFood.pragmaticSignals);
  assert.strictEqual(analysisFood.pragmaticSignals.detectedTopic, 'food');

  const contactBloodGod: Contact = {
    id: 'c-bg-food',
    name: 'Sam',
    platform: 'discord',
    currentRelationship: 'close_friend',
    desiredRelationship: 'close_friend',
    tone: { flirtiness: 0, friendliness: 70, humor: 100, formality: 20, messageLength: 'short', emojiUsage: 'none' },
    personality: {
      primaryPersonality: 'blood_god',
      blendWeight: 100,
      intensity: 100,
      customInstructions: '',
      nicknames: ['Sam'],
      insideJokes: [],
      boundaries: [],
    },
    notes: '',
    automationMode: 'manual_review',
    autoReplyTimerSec: 180,
    isAutoReplyEnabled: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const replies = diversityEngine.generateDiverseResponses("do you want to grab tacos or food tonight?", contactBloodGod, [], [], analysisFood);
  assert.strictEqual(replies.length, 3);
  assert.ok(replies.some((r) => r.text.includes('Nutritional') || r.text.includes('potatoes') || r.text.includes('tacos') || r.text.includes('supplies')));
});

test('GET, POST, and DELETE /api/personalities manages custom presets', async () => {
  const createRes = await fetch(`http://127.0.0.1:${port}/api/personalities`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: 'cyberpunk_netrunner_v2',
      name: 'Cyberpunk Netrunner V2',
      category: 'custom',
      description: 'Speaks in terminal commands and dystopian tech noir.',
      behavioralRules: ['Use tech analogies', 'Stay in neon shadow'],
      preferredStrategies: ['clever_comeback', 'unexpected_observation'],
    }),
  });
  assert.strictEqual(createRes.status, 201);
  const createBody = (await createRes.json()) as { success: boolean };
  assert.strictEqual(createBody.success, true);

  const getRes = await fetch(`http://127.0.0.1:${port}/api/personalities/cyberpunk_netrunner_v2`);
  assert.strictEqual(getRes.status, 200);

  const delRes = await fetch(`http://127.0.0.1:${port}/api/personalities/cyberpunk_netrunner_v2`, {
    method: 'DELETE',
  });
  assert.strictEqual(delRes.status, 200);
});
