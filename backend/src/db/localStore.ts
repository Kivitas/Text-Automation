import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import {
  Contact,
  Message,
  Suggestion,
  HeuristicRule,
  MemoryFact,
  ContactReport,
  AISettings,
  PersonalityPreset,
  AuditLogEntry,
  QueuedAutoReply,
} from '../types';
import { IDataStore, PurgeableTable } from './storageInterface';
import { encryptSecret, decryptSecret } from '../utils/secretBox';
import { redactPii, redactPiiObject, isExpired } from '../utils/dataRetention';

function safeEncrypt(value: string | undefined): string | undefined {
  if (!value || typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  try {
    return encryptSecret(trimmed);
  } catch (err) {
    if (process.env.NODE_ENV === 'production') {
      throw err;
    }
    // Passthrough outside production if no key is configured
    return value;
  }
}

function safeDecrypt(value: string | undefined): string | undefined {
  if (!value || typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  try {
    return decryptSecret(trimmed, { allowPlaintextFallback: true });
  } catch (err) {
    if (process.env.NODE_ENV === 'production') {
      throw err;
    }
    return value;
  }
}

interface DatabaseSchema {
  contacts: Contact[];
  messages: Message[];
  suggestions: Suggestion[];
  heuristicRules: HeuristicRule[];
  memoryFacts: MemoryFact[];
  contactReports: ContactReport[];
  settings: AISettings;
  customPersonalityPresets?: PersonalityPreset[];
  pendingQueue?: QueuedAutoReply[];
  watcherState?: Record<string, { lastMessageHash: string; timestamp: string }>;
  auditLogs?: AuditLogEntry[];
}

const DEFAULT_SETTINGS: AISettings = {
  preferredProvider: 'gemini',
  geminiModel: 'gemini-1.5-flash',
  openrouterBaseUrl: 'https://openrouter.ai/api/v1',
  openrouterModel: 'meta-llama/llama-3.3-70b-instruct:free',
  anthropicModel: 'claude-3-5-haiku-latest',
  filterExplicit: true,
  quietHoursStart: '23:30',
  quietHoursEnd: '08:30',
  minDelaySeconds: 120,
  maxDelaySeconds: 420,
  timezone: 'Asia/Kolkata',
  dailyCapPerContact: 25,
  dailyCapPerPlatform: 100,
  requireApprovalForAll: false,
};

const SEED_RULES: HeuristicRule[] = [
  {
    id: 'rule-slang-hyperbole',
    name: 'Slang Hyperbole & Laughter (Dead/Crying)',
    pattern: '^(im dead|i\'m dead|i am dead|crying 😭|screaming|im weak|i cannot|stoppp|stop it 💀)$',
    isRegex: true,
    triggerContext: 'slang_hyperbole',
    applicableStages: ['talking_stage', 'crush', 'dating', 'close_friend'],
    responseTemplates: [
      "RIP to you, but who gave you permission to die in the middle of our conversation? 💀",
      "I refuse to be held legally liable for causing this much amusement 😂",
      "Please resurrect yourself, we have important mischief to discuss."
    ],
    explanation: 'Recognizes figurative internet slang for intense laughter and keeps the comedic banter rolling.',
    priority: 105,
    enabled: true,
    targetIntent: 'humor_hyperbole',
  },
  {
    id: 'rule-playful-accusation',
    name: 'Playful Accusations (You are annoying/I hate you)',
    pattern: '(you\'re annoying|you are annoying|hate you|you\'re terrible|such a menace|such trouble)',
    isRegex: true,
    triggerContext: 'playful_accusation',
    applicableStages: ['talking_stage', 'crush', 'dating', 'close_friend'],
    responseTemplates: [
      "Admit it, you would be bored to tears without my chaos 😏",
      "Hate is a very strong emotion... sounds like someone is deeply obsessed.",
      "A menace? I prefer the term 'character-building experience'."
    ],
    explanation: 'Flips playful teasing accusations into flirtatious tension and magnetic push-pull.',
    priority: 100,
    enabled: true,
    targetIntent: 'playful_accusation',
  },
  {
    id: 'rule-dry-revival-1',
    name: 'Dry Revival for One-Word Texts',
    pattern: '^(k|kk|hmm|hmmm|ok|okay|cool|nice|lol|lmao)$',
    isRegex: true,
    triggerContext: 'dry_recovery',
    applicableStages: ['talking_stage', 'crush', 'dating'],
    responseTemplates: [
      "Careful now, don't hit me with an entire novel all at once 💀",
      "Wait, are you always this talkative or is today a special occasion? 😂",
      "Suspiciously short reply... what trouble are you causing right now?"
    ],
    explanation: 'Pokes gentle fun at low-effort texts without being defensive, immediately injecting playful tension.',
    priority: 98,
    enabled: true,
    targetIntent: 'dry_low_effort',
  },
  {
    id: 'rule-status-check',
    name: 'Status Check (WYD / What are you doing)',
    pattern: '^(wyd|what are you doing|what r u doing|whatcha up to|what you up to)$',
    isRegex: true,
    triggerContext: 'status_check',
    applicableStages: ['talking_stage', 'crush', 'dating', 'close_friend'],
    responseTemplates: [
      "Currently pretending to be an efficient adult, but failing miserably. What about you?",
      "Debating whether I should conquer the day or just get iced coffee first. What's your verdict?",
      "Plotting my next great escape. What kind of trouble are you orchestrating over there?"
    ],
    explanation: 'Replaces generic answers with a vivid scene and hands back the conversational mic.',
    priority: 95,
    enabled: true,
    targetIntent: 'status_check',
  },
  {
    id: 'rule-flipped-question',
    name: 'Flipped Question (WBU / And you?)',
    pattern: '^(wbu|hbu|and you\\??|what about you\\??|how bout you\\??)$',
    isRegex: true,
    triggerContext: 'question_returned',
    applicableStages: ['talking_stage', 'crush', 'dating', 'close_friend'],
    responseTemplates: [
      "Just recovering from your wildly entertaining presence. What are we plotting next?",
      "Thinking that my day would be 10x more interesting if you were here causing chaos.",
      "Contemplating life's greatest mysteries... like why you took so long to text back 😏"
    ],
    explanation: 'Capitalizes on the returned question to introduce charismatic personality rather than a boring status update.',
    priority: 94,
    enabled: true,
    targetIntent: 'question_flipped',
  },
  {
    id: 'rule-late-night',
    name: '2AM Late Night Check-in (You up?)',
    pattern: '^(you up\\??|cant sleep|still awake|late night)$',
    isRegex: true,
    triggerContext: 'late_night',
    applicableStages: ['talking_stage', 'crush', 'dating'],
    responseTemplates: [
      "Wide awake. What thrilling insomnia thoughts are keeping you up right now?",
      "I was going to sleep, but your notification was far more interesting. What's on your mind?",
      "Nothing good happens after 2 AM... which means this conversation is about to get very interesting 😏"
    ],
    explanation: 'Matches intimate late-night energy with captivating magnetic intrigue.',
    priority: 96,
    enabled: true,
    targetIntent: 'late_night_check_in',
  },
  {
    id: 'rule-ghosting-restart',
    name: 'Restarting After Silence (Hey stranger)',
    pattern: '^(hey stranger|long time|you alive\\??|stranger)$',
    isRegex: true,
    triggerContext: 'greeting',
    applicableStages: ['talking_stage', 'crush', 'dating', 'close_friend'],
    responseTemplates: [
      "Look who decided to emerge from the witness protection program! 🕵️",
      "I was about to file a missing persons report, but look who remembered my existence.",
      "Stranger? Please, we're way past stranger status. How have you been surviving?"
    ],
    explanation: 'Teases delayed replies with playful warmth instead of bitter confrontation.',
    priority: 92,
    enabled: true,
    targetIntent: 'conversation_restart',
  },
  {
    id: 'rule-spicy-escalation',
    name: 'Spicy 18+ Escalation (Come over / In bed)',
    pattern: '(come over|what are you wearing|in my bed|take off|naked|touch me|want you so bad)',
    isRegex: true,
    triggerContext: 'spicy_18plus',
    applicableStages: ['crush', 'dating', 'partner'],
    responseTemplates: [
      "Careful what you ask for... I have zero intention of being on my best behavior.",
      "You're playing with fire tonight, and I'm pretty sure you know exactly what you're doing 😏",
      "Tell me more before I lose my self-control and actually come over."
    ],
    explanation: 'Embraces consensual adult intimacy with bold, seductive, high-voltage tension.',
    priority: 97,
    enabled: true,
    targetIntent: 'explicit_spicy_18plus',
  },
  {
    id: 'rule-making-plans',
    name: 'Making Plans & Hangouts',
    pattern: '(free this weekend|free tonight|get dinner|grab drinks|wanna hang|hang out sometime)',
    isRegex: true,
    triggerContext: 'making_plans',
    applicableStages: ['talking_stage', 'crush', 'dating', 'close_friend'],
    responseTemplates: [
      "I could potentially be persuaded... but what's your opening proposal?",
      "Drinks sounds dangerous with you, but I'm willing to risk it. When are you thinking?",
      "My schedule is extremely busy, but for you I might perform some calendar miracles ✨"
    ],
    explanation: 'Accepts invitations with charming swagger and playful anticipation.',
    priority: 91,
    enabled: true,
    targetIntent: 'making_plans',
  },
  {
    id: 'rule-morning-banter',
    name: 'Morning Greeting with Flirty Banter',
    pattern: '^(good morning|morning|gm|mornin)$',
    isRegex: true,
    triggerContext: 'greeting',
    applicableStages: ['talking_stage', 'crush', 'dating'],
    responseTemplates: [
      "Look who finally woke up! Surviving the day so far?",
      "Morning! Tell me coffee happened already or should everyone avoid eye contact? ☕",
      "Good morning sunshine. Don't work too hard today ✨"
    ],
    explanation: 'Transfers high energy with warm playful teasing instead of dry, generic "good morning hru".',
    priority: 90,
    enabled: true,
    targetIntent: 'greeting',
  },
  {
    id: 'rule-night-closer',
    name: 'Night Closer with Charm',
    pattern: '^(good night|goodnight|gn|sleep well)$',
    isRegex: true,
    triggerContext: 'closer',
    applicableStages: ['talking_stage', 'crush', 'dating'],
    responseTemplates: [
      "Goodnight! Don't stay up doom-scrolling reels for two hours 😴",
      "Sleep well! Try to dream of something fun for once ✨",
      "Night! Chat tomorrow when we're both functioning humans again."
    ],
    explanation: 'Ends the conversation on a high note while setting an easy expectation for tomorrow.',
    priority: 85,
    enabled: true,
    targetIntent: 'closing',
  },
  {
    id: 'rule-boredom-pivot',
    name: 'Tease on "I am bored"',
    pattern: '^(i am bored|im bored|so bored)$',
    isRegex: true,
    triggerContext: 'dry_recovery',
    applicableStages: ['talking_stage', 'crush', 'dating'],
    responseTemplates: [
      "Being bored is a choice, what thrilling mischief are we getting into?",
      "If you're that bored, tell me your most controversial hot take. I will judge you accordingly.",
      "That sounds like an invitation to entertain you, but what's in it for me? 😏"
    ],
    explanation: 'Flips boredom into a challenge and a ping-pong debate topic.',
    priority: 95,
    enabled: true,
    targetIntent: 'status_check',
  },
  {
    id: 'rule-compliment-playful',
    name: 'Playful Deflection of Compliments',
    pattern: '(you are cute|cute|sweet|handsome|funny|smart|adorable)',
    isRegex: true,
    triggerContext: 'compliment',
    applicableStages: ['talking_stage', 'crush', 'dating'],
    responseTemplates: [
      "Flattery will get you everywhere, keep going 😉",
      "Careful, don't stroke my ego too much, it won't fit through the door.",
      "I knew I liked you for your impeccable taste ✨"
    ],
    explanation: 'Accepts the compliment with playful confidence instead of awkward self-deprecation.',
    priority: 88,
    enabled: true,
    targetIntent: 'compliment',
  },
  {
    id: 'rule-tease-miss-me',
    name: 'Tease on "Did you miss me?"',
    pattern: '(did you miss me|miss me\\??|admit you miss me)',
    isRegex: true,
    triggerContext: 'compliment',
    applicableStages: ['talking_stage', 'crush', 'dating'],
    responseTemplates: [
      "I was actually enjoying the peaceful silence... for about five minutes 😏",
      "You wish! But fine, my phone was noticeably more boring without you.",
      "I will only answer that question in the presence of my legal attorney."
    ],
    explanation: 'Playful push-pull answer that creates romantic spark without desperate approval-seeking.',
    priority: 87,
    enabled: true,
    targetIntent: 'flirty_tease',
  },
  {
    id: 'rule-casual-venting',
    name: 'Casual Work/Life Venting',
    pattern: '^(ugh|exhausted|work sucked|so tired|rough day|headache)$',
    isRegex: true,
    triggerContext: 'general',
    applicableStages: ['talking_stage', 'crush', 'dating', 'close_friend'],
    responseTemplates: [
      "Come sit down and vent. Who do we need to metaphorically throw into a volcano?",
      "Sounds like today was an absolute trial by combat. Kick your shoes off, you survived.",
      "I prescribe immediate comfort food and zero responsibilities for the rest of the night."
    ],
    explanation: 'Provides loyal supportive camaraderie with humorous empathy.',
    priority: 89,
    enabled: true,
    targetIntent: 'venting_casual',
  },
  {
    id: 'rule-rate-me',
    name: 'Rate Me / Testing Waters',
    pattern: '(rate my outfit|how do i look|rate this|thoughts on this)',
    isRegex: true,
    triggerContext: 'compliment',
    applicableStages: ['talking_stage', 'crush', 'dating'],
    responseTemplates: [
      "10/10, but you already knew that and just wanted to hear me say it 😉",
      "Looking completely unfair to everyone else in the room. Tone it down.",
      "Honestly stunning. I'm going to need a second to process this."
    ],
    explanation: 'Validates their appeal with confident flirtatious appreciation.',
    priority: 86,
    enabled: true,
    targetIntent: 'testing_waters',
  },
  {
    id: 'rule-where-have-you-been',
    name: 'Where were you / Disappeared',
    pattern: '(where were you|where have you been|disappeared|ghosted me)',
    isRegex: true,
    triggerContext: 'playful_accusation',
    applicableStages: ['talking_stage', 'crush', 'dating', 'close_friend'],
    responseTemplates: [
      "Fighting off a dragon to acquire rare artifacts for you. Did you miss me that much?",
      "Got trapped in a three-hour meeting that could have been an email. Forgive me?",
      "I was testing your patience... you passed with flying colors! 😂"
    ],
    explanation: 'Turns delays into funny storytelling rather than awkward apologies.',
    priority: 84,
    enabled: true,
    targetIntent: 'playful_accusation',
  },
  {
    id: 'rule-weekend-recap',
    name: 'Weekend Recap Check',
    pattern: '(how was your weekend|how was your day|how did it go)',
    isRegex: true,
    triggerContext: 'general',
    applicableStages: ['talking_stage', 'crush', 'dating', 'close_friend'],
    responseTemplates: [
      "A healthy mix of productive achievements and aggressive relaxation. How about yours?",
      "Chaotic in the best possible way. Tell me your highlight before I tell you mine!",
      "Surviving and thriving! What was the craziest thing that happened on your end?"
    ],
    explanation: 'Engages with enthusiasm and passes the ball with a vivid callback prompt.',
    priority: 81,
    enabled: true,
    targetIntent: 'question_personal',
  },
  {
    id: 'rule-favorite-things',
    name: 'Personal Favorites Question',
    pattern: '(what is your favorite|do you like|have you ever)',
    isRegex: true,
    triggerContext: 'general',
    applicableStages: ['talking_stage', 'crush', 'dating', 'close_friend'],
    responseTemplates: [
      "That depends entirely on whether you're going to judge my answer severely or not 😂",
      "I have a very controversial take on this, are you mentally prepared to hear it?",
      "I will tell you mine, but only if you promise to confess yours first!"
    ],
    explanation: 'Creates playful stakes before sharing personal opinions.',
    priority: 80,
    enabled: true,
    targetIntent: 'question_personal',
  },
  {
    id: 'rule-goodbye-talk-later',
    name: 'Talk Later / TTYL Closer',
    pattern: '(talk later|ttyl|gotta run|heading out|catch you later)',
    isRegex: true,
    triggerContext: 'closer',
    applicableStages: ['talking_stage', 'crush', 'dating', 'close_friend'],
    responseTemplates: [
      "Go crush it! Don't do anything I wouldn't do ✨",
      "Catch you later! Try not to miss me too terribly much.",
      "Later! Have fun and report back with all the details."
    ],
    explanation: 'Leaves an upbeat, charismatic sign-off.',
    priority: 82,
    enabled: true,
    targetIntent: 'closing',
  },
  {
    id: 'rule-calling-out-delay',
    name: 'Calling Out Delay (Took you long enough)',
    pattern: '(took you long enough|finally replied|alive again)',
    isRegex: true,
    triggerContext: 'playful_accusation',
    applicableStages: ['talking_stage', 'crush', 'dating'],
    responseTemplates: [
      "Patience is a virtue, and look how beautifully you're cultivating it ✨",
      "Good things come to those who wait! Did you stare at your screen the whole time? 😉",
      "I was making an entrance. Dramatic timing is everything."
    ],
    explanation: 'Playful unbothered banter that flips impatience into charming swagger.',
    priority: 83,
    enabled: true,
    targetIntent: 'playful_accusation',
  },
  {
    id: 'rule-celebration',
    name: 'Celebration & Wins',
    pattern: '(i won|i did it|got the job|passed my exam|promotion)',
    isRegex: true,
    triggerContext: 'general',
    applicableStages: ['talking_stage', 'crush', 'dating', 'close_friend'],
    responseTemplates: [
      "LET'S GOOO!! I never doubted you for a second, celebration drinks are on me! 🎉",
      "Huge W! You worked so hard for that, take a bow champ ✨",
      "Incredible news! We are definitely going to celebrate this properly."
    ],
    explanation: 'Delivers loud, contagious celebration and reinforces positive connection.',
    priority: 93,
    enabled: true,
    targetIntent: 'storytelling',
  }
];

const SEED_CONTACTS: Contact[] = [
  {
    id: 'a0000000-0000-0000-0000-000000000001',
    name: 'Maya',
    handle: '@maya_vibe',
    avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150',
    platform: 'instagram',
    currentRelationship: 'talking_stage',
    desiredRelationship: 'dating',
    tone: {
      flirtiness: 75,
      friendliness: 85,
      humor: 80,
      formality: 15,
      messageLength: 'short',
      emojiUsage: 'moderate'
    },
    personality: {
      primaryPersonality: 'crush',
      secondaryPersonality: 'witty',
      blendWeight: 75,
      intensity: 85,
      customInstructions: 'Keep things flirtatious, witty, and intriguing with playful push-pull tension.',
      nicknames: ['Maya', 'Trouble'],
      insideJokes: ['matcha latte debate'],
      boundaries: ['corporate jargon', 'formal apologies']
    },
    notes: 'Loves iced matcha, studying psychology, talks playfully when teased, dislikes formal corporate questions.',
    automationMode: 'manual_review',
    autoReplyTimerSec: 240,
    isAutoReplyEnabled: false,
    lastInteractionAt: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'a0000000-0000-0000-0000-000000000002',
    name: 'Sam',
    handle: '@sam_bestie',
    avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
    platform: 'instagram',
    currentRelationship: 'close_friend',
    desiredRelationship: 'close_friend',
    tone: {
      flirtiness: 10,
      friendliness: 95,
      humor: 95,
      formality: 5,
      messageLength: 'short',
      emojiUsage: 'expressive'
    },
    personality: {
      primaryPersonality: 'bsf',
      secondaryPersonality: 'savage',
      blendWeight: 80,
      intensity: 90,
      customInstructions: 'Extreme comfort, inside jokes, demanding gossip immediately, chaotic best friend energy.',
      nicknames: ['Sammy', 'Bestie'],
      insideJokes: ['the parking ticket incident'],
      boundaries: ['formal greetings']
    },
    notes: 'Ride-or-die best friend. Loves gossip, mutual roasting, and chaotic late-night food runs.',
    automationMode: 'delayed_auto',
    autoReplyTimerSec: 180,
    isAutoReplyEnabled: true,
    lastInteractionAt: new Date(Date.now() - 1000 * 60 * 60).toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'a0000000-0000-0000-0000-000000000003',
    name: 'Alex',
    handle: '@alex_techno',
    avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150',
    platform: 'discord',
    currentRelationship: 'close_friend',
    desiredRelationship: 'close_friend',
    tone: {
      flirtiness: 0,
      friendliness: 80,
      humor: 100,
      formality: 25,
      messageLength: 'short',
      emojiUsage: 'none'
    },
    personality: {
      primaryPersonality: 'blood_god',
      secondaryPersonality: 'homies',
      blendWeight: 70,
      intensity: 95,
      customInstructions: 'Deadpan comedic delivery, absurd strategic superiority, treat daily life as grand military campaigns.',
      nicknames: ['Alex', 'General', 'Bro'],
      insideJokes: ['the potato war', 'administrative negligence'],
      boundaries: ['sweet romance', 'corporate fluff']
    },
    notes: 'Gaming buddy and chaotic strategist. Loves Technoblade humor, competitive banter, and memes.',
    automationMode: 'manual_review',
    autoReplyTimerSec: 300,
    isAutoReplyEnabled: false,
    lastInteractionAt: new Date(Date.now() - 1000 * 60 * 120).toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'a0000000-0000-0000-0000-000000000004',
    name: 'Mom',
    handle: '',
    avatarUrl: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=150',
    platform: 'whatsapp',
    currentRelationship: 'close_friend',
    desiredRelationship: 'close_friend',
    tone: {
      flirtiness: 0,
      friendliness: 100,
      humor: 40,
      formality: 25,
      messageLength: 'medium',
      emojiUsage: 'moderate'
    },
    personality: {
      primaryPersonality: 'mom',
      blendWeight: 100,
      intensity: 90,
      customInstructions: 'Affectionate maternal warmth, reminders about food and sleep, caring family check-ins.',
      nicknames: ['Mom'],
      insideJokes: [],
      boundaries: ['slang', 'swearing', 'cynical roasts']
    },
    notes: 'Mom. Always checking if I have eaten or gotten enough rest.',
    automationMode: 'manual_review',
    autoReplyTimerSec: 360,
    isAutoReplyEnabled: false,
    lastInteractionAt: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }
];

const SEED_MESSAGES: Message[] = [
  {
    id: 'm0000000-0000-0000-0000-000000000001',
    contactId: 'a0000000-0000-0000-0000-000000000001',
    platform: 'instagram',
    sender: 'me',
    text: "So what's the official verdict on that matcha place you were hyping up?",
    timestamp: new Date(Date.now() - 1000 * 60 * 35).toISOString(),
    status: 'sent'
  },
  {
    id: 'm0000000-0000-0000-0000-000000000002',
    contactId: 'a0000000-0000-0000-0000-000000000001',
    platform: 'instagram',
    sender: 'them',
    text: "lol it was actually so good",
    timestamp: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
    status: 'received'
  }
];

const SEED_FACTS: MemoryFact[] = [
  {
    id: 'f0000000-0000-0000-0000-000000000001',
    contactId: 'a0000000-0000-0000-0000-000000000001',
    category: 'preference',
    fact: 'Obsessed with iced matcha lattes with oat milk',
    detectedAt: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString()
  },
  {
    id: 'f0000000-0000-0000-0000-000000000002',
    contactId: 'a0000000-0000-0000-0000-000000000001',
    category: 'pet',
    fact: 'Has a golden retriever named Mango',
    detectedAt: new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString()
  }
];

export class LocalStore implements IDataStore {
  private dataFilePath: string;
  private memoryData: DatabaseSchema;

  constructor(filePath?: string) {
    const dataDir = process.env.VIBE_DATA_DIR
      ? path.resolve(process.env.VIBE_DATA_DIR)
      : path.resolve(process.cwd(), 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    }
    if (process.platform !== 'win32') {
      try {
        fs.chmodSync(dataDir, 0o700);
      } catch {}
    }
    this.dataFilePath = filePath || path.join(dataDir, 'vibe_db.json');
    const fileDir = path.dirname(this.dataFilePath);
    if (!fs.existsSync(fileDir)) {
      fs.mkdirSync(fileDir, { recursive: true, mode: 0o700 });
      if (process.platform !== 'win32') {
        try {
          fs.chmodSync(fileDir, 0o700);
        } catch {}
      }
    }
    this.memoryData = this.loadFromFile();
    if (fs.existsSync(this.dataFilePath) && process.platform !== 'win32') {
      try {
        fs.chmodSync(this.dataFilePath, 0o600);
      } catch {}
    }
  }

  private loadFromFile(): DatabaseSchema {
    if (fs.existsSync(this.dataFilePath)) {
      try {
        const raw = fs.readFileSync(this.dataFilePath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed.settings) {
          if (parsed.settings.geminiApiKey) {
            parsed.settings.geminiApiKey = safeDecrypt(parsed.settings.geminiApiKey);
          }
          if (parsed.settings.openrouterApiKey) {
            parsed.settings.openrouterApiKey = safeDecrypt(parsed.settings.openrouterApiKey);
          }
          if (parsed.settings.anthropicApiKey) {
            parsed.settings.anthropicApiKey = safeDecrypt(parsed.settings.anthropicApiKey);
          }
        }
        return {
          contacts: parsed.contacts || SEED_CONTACTS,
          messages: parsed.messages || SEED_MESSAGES,
          suggestions: parsed.suggestions || [],
          heuristicRules: parsed.heuristicRules || SEED_RULES,
          memoryFacts: parsed.memoryFacts || SEED_FACTS,
          contactReports: parsed.contactReports || [],
          settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
          customPersonalityPresets: parsed.customPersonalityPresets || [],
          pendingQueue: parsed.pendingQueue || [],
          watcherState: parsed.watcherState || {},
          auditLogs: parsed.auditLogs || [],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(
          `[LocalStore] CRITICAL: Failed to read or decrypt existing database at ${this.dataFilePath}. Refusing to overwrite with seed data.`,
          message
        );
        throw new Error(
          `[LocalStore] Failed to load existing database file (${this.dataFilePath}): ${message}`
        );
      }
    }

    // Default Seed state
    const initial: DatabaseSchema = {
      contacts: SEED_CONTACTS,
      messages: SEED_MESSAGES,
      suggestions: [],
      heuristicRules: SEED_RULES,
      memoryFacts: SEED_FACTS,
      contactReports: [],
      settings: DEFAULT_SETTINGS,
      customPersonalityPresets: [],
      pendingQueue: [],
      watcherState: {},
      auditLogs: [],
    };
    this.saveToFile(initial);
    return initial;
  }

  private saveToFile(data: DatabaseSchema, strict = false): void {
    const serializedData: DatabaseSchema = {
      ...data,
      settings: {
        ...data.settings,
        geminiApiKey: safeEncrypt(data.settings?.geminiApiKey),
        openrouterApiKey: safeEncrypt(data.settings?.openrouterApiKey),
        anthropicApiKey: safeEncrypt(data.settings?.anthropicApiKey),
      },
    };
    const tempFile = `${this.dataFilePath}.tmp.${process.pid}.${Date.now()}`;
    const serialized = JSON.stringify(serializedData, null, 2);

    try {
      fs.writeFileSync(tempFile, serialized, { encoding: 'utf-8', mode: 0o600 });
      if (process.platform !== 'win32') {
        try {
          fs.chmodSync(tempFile, 0o600);
        } catch {}
      }

      let renamed = false;
      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          fs.renameSync(tempFile, this.dataFilePath);
          renamed = true;
          break;
        } catch {
          // Micro-wait if another process or handle holds lock on Windows
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15);
        }
      }

      if (!renamed) {
        if (strict) throw new Error('Could not replace local database with persisted update.');
        fs.copyFileSync(tempFile, this.dataFilePath);
        try {
          fs.unlinkSync(tempFile);
        } catch {}
      }

      if (process.platform !== 'win32') {
        try {
          fs.chmodSync(this.dataFilePath, 0o600);
        } catch {}
      }
    } catch (err) {
      console.error('[LocalStore] Error persisting database file atomically:', err);
      try {
        if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
      } catch {}
      if (strict) throw err;
    }
  }

  private persist(): void {
    this.saveToFile(this.memoryData);
  }

  // --- Contacts ---
  async getContacts(): Promise<Contact[]> {
    return [...this.memoryData.contacts];
  }

  async getContactById(id: string): Promise<Contact | null> {
    return this.memoryData.contacts.find((c) => c.id === id) || null;
  }

  async createContact(contact: Omit<Contact, 'id' | 'createdAt' | 'updatedAt'>): Promise<Contact> {
    const newContact: Contact = {
      ...contact,
      id: uuidv4(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.memoryData.contacts.push(newContact);
    this.persist();
    return newContact;
  }

  async updateContact(id: string, updates: Partial<Contact>): Promise<Contact | null> {
    const index = this.memoryData.contacts.findIndex((c) => c.id === id);
    if (index === -1) return null;
    const existing = this.memoryData.contacts[index];
    const updated: Contact = {
      ...existing,
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.memoryData.contacts[index] = updated;
    this.persist();
    return updated;
  }

  async deleteContact(id: string): Promise<boolean> {
    const initialLength = this.memoryData.contacts.length;
    this.memoryData.contacts = this.memoryData.contacts.filter((c) => c.id !== id);
    this.memoryData.messages = this.memoryData.messages.filter((m) => m.contactId !== id);
    this.memoryData.suggestions = this.memoryData.suggestions.filter((s) => s.contactId !== id);
    this.memoryData.memoryFacts = this.memoryData.memoryFacts.filter((f) => f.contactId !== id);
    this.memoryData.contactReports = this.memoryData.contactReports.filter((r) => r.contactId !== id);
    if (this.memoryData.auditLogs) {
      this.memoryData.auditLogs = this.memoryData.auditLogs.map((a) =>
        a.contactId === id ? { ...a, contactId: undefined } : a
      );
    }
    if (this.memoryData.pendingQueue) {
      this.memoryData.pendingQueue = this.memoryData.pendingQueue.filter((q) => q.contactId !== id);
    }
    const deleted = this.memoryData.contacts.length < initialLength;
    if (deleted) this.persist();
    return deleted;
  }

  // --- Messages ---
  async getMessages(contactId: string): Promise<Message[]> {
    return this.memoryData.messages
      .filter((m) => m.contactId === contactId)
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }

  async getMessageById(id: string): Promise<Message | null> {
    return this.memoryData.messages.find((m) => m.id === id) || null;
  }

  async addMessage(msg: Omit<Message, 'id'> & { id?: string }): Promise<Message> {
    const newMessage: Message = {
      ...msg,
      id: msg.id || uuidv4(),
    };
    if (msg.status === 'delivery_uncertain') {
      if (this.memoryData.messages.some((existing) => existing.id === newMessage.id)) {
        throw new Error('Duplicate delivery ID.');
      }
      const nextData = {
        ...this.memoryData,
        messages: [...this.memoryData.messages, newMessage],
        contacts: this.memoryData.contacts.map((contact) => contact.id === msg.contactId
          ? { ...contact, lastInteractionAt: newMessage.timestamp, updatedAt: newMessage.timestamp }
          : contact),
      };
      this.saveToFile(nextData, true);
      this.memoryData = nextData;
      return newMessage;
    }
    this.memoryData.messages.push(newMessage);

    // Update contact lastInteractionAt
    const contact = this.memoryData.contacts.find((c) => c.id === msg.contactId);
    if (contact) {
      contact.lastInteractionAt = newMessage.timestamp;
      contact.updatedAt = new Date().toISOString();
    }

    this.persist();
    return newMessage;
  }

  async updateMessageStatus(id: string, status: Message['status']): Promise<Message | null> {
    const msg = this.memoryData.messages.find((m) => m.id === id);
    if (!msg) return null;
    if (msg.status === 'delivery_uncertain') {
      const updated = { ...msg, status };
      const nextData = {
        ...this.memoryData,
        messages: this.memoryData.messages.map((message) => message.id === id ? updated : message),
      };
      this.saveToFile(nextData, true);
      this.memoryData = nextData;
      return updated;
    }
    msg.status = status;
    this.persist();
    return msg;
  }

  // --- Suggestions ---
  async getSuggestions(contactId: string): Promise<Suggestion[]> {
    return this.memoryData.suggestions
      .filter((s) => s.contactId === contactId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async getSuggestionById(id: string): Promise<Suggestion | null> {
    return this.memoryData.suggestions.find((s) => s.id === id) || null;
  }

  async saveSuggestion(suggestion: Omit<Suggestion, 'id' | 'createdAt'> & { id?: string }): Promise<Suggestion> {
    const newSuggestion: Suggestion = {
      ...suggestion,
      id: suggestion.id || uuidv4(),
      createdAt: new Date().toISOString(),
    };
    this.memoryData.suggestions.push(newSuggestion);
    this.persist();
    return newSuggestion;
  }

  async updateSuggestion(id: string, updates: Partial<Suggestion>): Promise<Suggestion | null> {
    const index = this.memoryData.suggestions.findIndex((s) => s.id === id);
    if (index === -1) return null;
    this.memoryData.suggestions[index] = {
      ...this.memoryData.suggestions[index],
      ...updates,
    };
    this.persist();
    return this.memoryData.suggestions[index];
  }

  // --- Heuristic Rules ---
  async getRules(): Promise<HeuristicRule[]> {
    return [...this.memoryData.heuristicRules].sort((a, b) => b.priority - a.priority);
  }

  async getRuleById(id: string): Promise<HeuristicRule | null> {
    return this.memoryData.heuristicRules.find((r) => r.id === id) || null;
  }

  async createRule(rule: Omit<HeuristicRule, 'id'>): Promise<HeuristicRule> {
    const newRule: HeuristicRule = {
      ...rule,
      id: uuidv4(),
    };
    this.memoryData.heuristicRules.push(newRule);
    this.persist();
    return newRule;
  }

  async updateRule(id: string, updates: Partial<HeuristicRule>): Promise<HeuristicRule | null> {
    const index = this.memoryData.heuristicRules.findIndex((r) => r.id === id);
    if (index === -1) return null;
    this.memoryData.heuristicRules[index] = {
      ...this.memoryData.heuristicRules[index],
      ...updates,
    };
    this.persist();
    return this.memoryData.heuristicRules[index];
  }

  async deleteRule(id: string): Promise<boolean> {
    const prev = this.memoryData.heuristicRules.length;
    this.memoryData.heuristicRules = this.memoryData.heuristicRules.filter((r) => r.id !== id);
    const deleted = this.memoryData.heuristicRules.length < prev;
    if (deleted) this.persist();
    return deleted;
  }

  // --- Memory Facts ---
  async getFacts(contactId: string): Promise<MemoryFact[]> {
    return this.memoryData.memoryFacts
      .filter((f) => f.contactId === contactId)
      .sort((a, b) => new Date(b.detectedAt).getTime() - new Date(a.detectedAt).getTime());
  }

  async addFact(fact: Omit<MemoryFact, 'id' | 'detectedAt'>): Promise<MemoryFact> {
    const normalized = fact.fact.trim().toLowerCase();
    const existing = this.memoryData.memoryFacts.find(
      (f) =>
        f.contactId === fact.contactId &&
        f.category === fact.category &&
        f.fact.trim().toLowerCase() === normalized
    );
    if (existing) {
      return existing;
    }

    const newFact: MemoryFact = {
      ...fact,
      fact: fact.fact.trim(),
      id: uuidv4(),
      detectedAt: new Date().toISOString(),
    };
    this.memoryData.memoryFacts.push(newFact);
    this.persist();
    return newFact;
  }

  async deleteFact(id: string): Promise<boolean> {
    const prev = this.memoryData.memoryFacts.length;
    this.memoryData.memoryFacts = this.memoryData.memoryFacts.filter((f) => f.id !== id);
    const deleted = this.memoryData.memoryFacts.length < prev;
    if (deleted) this.persist();
    return deleted;
  }

  // --- Reports ---
  async getReports(contactId: string, period?: string): Promise<ContactReport[]> {
    return this.memoryData.contactReports
      .filter((r) => r.contactId === contactId && (!period || r.period === period))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async saveReport(report: Omit<ContactReport, 'id' | 'createdAt'>): Promise<ContactReport> {
    const newReport: ContactReport = {
      ...report,
      id: uuidv4(),
      createdAt: new Date().toISOString(),
    };
    this.memoryData.contactReports.push(newReport);
    this.persist();
    return newReport;
  }

  // --- Settings ---
  async getSettings(): Promise<AISettings> {
    return { ...this.memoryData.settings };
  }

  async updateSettings(updates: Partial<AISettings>): Promise<AISettings> {
    this.memoryData.settings = {
      ...this.memoryData.settings,
      ...updates,
    };
    this.persist();
    return { ...this.memoryData.settings };
  }

  // --- Custom Personality Presets ---
  async getPersonalityPresets(): Promise<PersonalityPreset[]> {
    return [...(this.memoryData.customPersonalityPresets || [])];
  }

  async savePersonalityPreset(preset: PersonalityPreset): Promise<PersonalityPreset> {
    if (!this.memoryData.customPersonalityPresets) {
      this.memoryData.customPersonalityPresets = [];
    }
    const index = this.memoryData.customPersonalityPresets.findIndex((p) => p.id === preset.id);
    const savedPreset: PersonalityPreset = {
      ...preset,
      isCustom: true,
    };
    if (index >= 0) {
      this.memoryData.customPersonalityPresets[index] = savedPreset;
    } else {
      this.memoryData.customPersonalityPresets.push(savedPreset);
    }
    this.persist();
    return savedPreset;
  }

  async deletePersonalityPreset(id: string): Promise<boolean> {
    if (!this.memoryData.customPersonalityPresets) return false;
    const initialLen = this.memoryData.customPersonalityPresets.length;
    this.memoryData.customPersonalityPresets = this.memoryData.customPersonalityPresets.filter(
      (p) => p.id !== id
    );
    const deleted = this.memoryData.customPersonalityPresets.length < initialLen;
    if (deleted) this.persist();
    return deleted;
  }

  // --- Persistent Queue & Automation State ---
  getPendingQueue(): QueuedAutoReply[] {
    return (this.memoryData.pendingQueue ?? []).map((item) => ({ ...item }));
  }

  savePendingQueue(items: QueuedAutoReply[]): void {
    const nextData = { ...this.memoryData, pendingQueue: items.map((item) => ({ ...item })) };
    this.saveToFile(nextData, true);
    this.memoryData = nextData;
  }

  getWatcherState(): Record<string, { lastMessageHash: string; timestamp: string }> {
    return { ...(this.memoryData.watcherState || {}) };
  }

  saveWatcherState(state: Record<string, { lastMessageHash: string; timestamp: string }>): void {
    this.memoryData.watcherState = { ...state };
    this.persist();
  }

  async getAuditLogs(limit: number = 500): Promise<AuditLogEntry[]> {
    return (this.memoryData.auditLogs || []).slice(0, limit);
  }

  async logAuditEvent(entry: Omit<AuditLogEntry, 'id' | 'createdAt' | 'timestamp'> & { timestamp?: string; createdAt?: string }): Promise<AuditLogEntry> {
    const sanitizedDetails = redactPii(entry.details);
    const sanitizedMetadata = entry.metadata ? redactPiiObject(entry.metadata) : undefined;

    const auditEntry: AuditLogEntry = {
      id: uuidv4(),
      timestamp: entry.timestamp || new Date().toISOString(),
      createdAt: entry.createdAt || new Date().toISOString(),
      ...entry,
      details: sanitizedDetails,
      metadata: sanitizedMetadata,
    };
    if (!this.memoryData.auditLogs) {
      this.memoryData.auditLogs = [];
    }
    this.memoryData.auditLogs.unshift(auditEntry);
    if (this.memoryData.auditLogs.length > 500) {
      this.memoryData.auditLogs = this.memoryData.auditLogs.slice(0, 500);
    }
    this.persist();
    return auditEntry;
  }

  async purgeOlderThan(table: PurgeableTable, cutoff: Date | string): Promise<number> {
    const cutoffDate = typeof cutoff === 'string' ? new Date(cutoff) : cutoff;
    let purged = 0;

    if (table === 'messages') {
      const prev = this.memoryData.messages.length;
      this.memoryData.messages = this.memoryData.messages.filter((m) => {
        const ts = m.timestamp || m.createdAt;
        return !isExpired(ts, cutoffDate);
      });
      purged = prev - this.memoryData.messages.length;
    } else if (table === 'suggestions') {
      const prev = this.memoryData.suggestions.length;
      this.memoryData.suggestions = this.memoryData.suggestions.filter((s) => {
        const ts = s.createdAt;
        return !isExpired(ts, cutoffDate);
      });
      purged = prev - this.memoryData.suggestions.length;
    } else if (table === 'audit_logs' || table === 'auditLogs') {
      if (!this.memoryData.auditLogs) return 0;
      const prev = this.memoryData.auditLogs.length;
      this.memoryData.auditLogs = this.memoryData.auditLogs.filter((a) => {
        const ts = a.timestamp || a.createdAt;
        return !isExpired(ts, cutoffDate);
      });
      purged = prev - this.memoryData.auditLogs.length;
    }

    if (purged > 0) {
      this.persist();
    }
    return purged;
  }

  async getDailySendCount(contactId?: string, platform?: string): Promise<number> {
    const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
    const sent = this.memoryData.messages.filter((m) => {
      if (m.sender !== 'me') return false;
      if (m.status !== 'sent') return false;
      const timeStr = m.timestamp || m.createdAt;
      const msgTime = timeStr ? new Date(timeStr).getTime() : 0;
      if (msgTime < oneDayAgo) return false;
      if (contactId && m.contactId !== contactId) return false;
      if (platform && m.platform !== platform) return false;
      return true;
    });
    return sent.length;
  }
}
