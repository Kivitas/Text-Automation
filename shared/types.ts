// Types shared by the frontend and backend

export type RelationshipStage = 
  | 'stranger'
  | 'acquaintance'
  | 'talking_stage'
  | 'close_friend'
  | 'crush'
  | 'dating'
  | 'partner'
  | 'networking';

export type Platform = 'instagram' | 'whatsapp' | 'telegram' | 'discord' | 'custom';

export type AutomationMode = 'manual_review' | 'delayed_auto' | 'strictly_manual';

export type PersonalityCategory = 'everyday' | 'emotional' | 'relationship' | 'special' | 'custom';

export type TemporaryMood =
  | 'happy'
  | 'excited'
  | 'sad'
  | 'tired'
  | 'annoyed'
  | 'frustrated'
  | 'sarcastic'
  | 'playful'
  | 'affectionate'
  | 'uninterested'
  | 'anxious'
  | 'neutral';

export type PersonalityTrait =
  | 'dry_humor'
  | 'depressed_humor'
  | 'sarcastic'
  | 'competitive'
  | 'witty'
  | 'nonchalant'
  | 'affectionate'
  | 'mock_grandiose'
  | 'deadpan'
  | 'chaotic_energy'
  | 'empathetic'
  | 'flirtatious';

export interface RelationshipIntelligence {
  familiarity: number;          // 1 - 10
  humorCompatibility: number;   // 1 - 10
  formalityPreference: number;  // 1 - 10
  flirtingPermission: boolean;
  sarcasmTolerance: number;     // 1 - 10
  preferredEnergy: 'low' | 'matched' | 'high';
}

export interface ContextualOverrides {
  seriousConversations: 'supportive' | 'calm_direct' | 'empathetic';
  arguments: 'calm_direct' | 'de_escalate' | 'firm';
  gamingConversations: 'competitive' | 'blood_god' | 'homies';
  casualConversations: 'default_personality';
  autoMoodDetection: boolean;
}

export interface StructuredDecisionPlan {
  intent: {
    primary: MessageIntent;
    secondary: MessageIntent[];
    confidence: number;
  };
  context: {
    situation: ConversationSituation;
    conversation_stage: 'cold_open' | 'active' | 'restarting' | 'deepening' | 'closing';
    humor_appropriate: boolean;
    sarcasm_appropriate: boolean;
    flirting_appropriate: boolean;
    seriousness: 'low' | 'medium' | 'high' | 'critical';
    detected_mood: TemporaryMood;
    detectedSubtext?: 'none' | 'passive_aggressive_withdrawal' | 'seeking_reassurance' | 'playful_challenge' | 'tea_spill' | 'soft_deflection' | 'concrete_rescheduling';
    conversationalTrajectory?: 'escalating' | 'deepening' | 'banter_loop' | 'cooling_down' | 'stalling' | 'recovering';
    energyRatio?: number;
    extractedTopic?: string;
    unansweredQuestions?: boolean;
  };
  relationship: {
    type: RelationshipStage;
    familiarity: number;
  };
  personality: {
    base_mode: string;
    traits: string[];
    temporary_override?: string;
    active_mood: TemporaryMood;
  };
  response_strategy: {
    type: ResponseStrategy;
    length: 'short' | 'medium' | 'detailed';
    emoji_usage: 'none' | 'rare' | 'moderate' | 'expressive';
    pushPullDynamic?: 'pull_warmth' | 'push_disqualify' | 'balanced' | 'hold_frame';
  };
  delivery: {
    requires_approval: boolean;
    confidence_threshold_met: boolean;
    weighted_score: number;
  };
}

export type ResponseStrategy =
  | 'direct_response'
  | 'humorous_response'
  | 'sarcastic_response'
  | 'playful_teasing'
  | 'unexpected_observation'
  | 'follow_up_question'
  | 'short_acknowledgment'
  | 'exaggerated_reaction'
  | 'clever_comeback'
  | 'topic_continuation'
  | 'supportive_response'
  | 'dramatic_response'
  | 'casual_response';

// --- Laya ("convaiinnovations/laya" / "NandhaKishorM/laya") System-1 Decision Primitives ---
export type MessageIntent =
  | 'greeting'
  | 'conversation_restart'
  | 'dry_low_effort'
  | 'humor_hyperbole'      // e.g. "I'm dead 💀", "im crying 😭" (slang/joke, NOT literal sadness)
  | 'playful_accusation'   // e.g. "you're so annoying", "i hate you 😂"
  | 'venting_casual'       // e.g. "ugh work was exhausting"
  | 'serious_distress'     // genuine grief, crisis, or vulnerability
  | 'flirty_tease'
  | 'explicit_spicy_18plus'// consensual 18+ / spicy adult escalation
  | 'question_personal'
  | 'question_flipped'     // e.g. "wbu?", "and you?"
  | 'status_check'         // e.g. "wyd", "what are you doing?"
  | 'compliment'
  | 'testing_waters'
  | 'making_plans'
  | 'late_night_check_in'  // e.g. "you up?", "cant sleep"
  | 'roast_banter'
  | 'storytelling'
  | 'closing';

export type ConversationSituation =
  | 'cold_open'
  | 'high_momentum_banter'
  | 'stalling_dry_spell'
  | 'restart_after_silence'
  | 'deep_emotional_moment'
  | 'escalating_chemistry'
  | 'late_night_intimate'
  | 'spicy_18plus_intimate'
  | 'conflict_tension'
  | 'casual_catchup';

export interface LayaChoiceAnswer<T extends string = string> {
  choice: T;
  confidence: number;
  probabilities: Record<T, number>;
}

export interface LayaScoreAnswer {
  score: number;           // 0.0 to 1.0 expected ordinal level
  levelLabel: string;      // matched criterion label
  confidence: number;
  criteria: string[];
}

export interface LayaNoulAnswer {
  noul: number;            // P(true) in [0.0, 1.0]
  verdict: boolean;
  confidence: number;
}

export interface LayaDecisionMatrix {
  intent: LayaChoiceAnswer<MessageIntent>;
  situation: LayaChoiceAnswer<ConversationSituation>;
  recommendedStrategy: LayaChoiceAnswer<ResponseStrategy>;
  emotionalSeriousness: LayaScoreAnswer;
  intimacyAndSpiceLevel: LayaScoreAnswer;
  effortAndEngagement: LayaScoreAnswer;
  isSlangOrHyperbole: LayaNoulAnswer;
  needsQuestionHook: LayaNoulAnswer;
  isExplicit18Plus: LayaNoulAnswer;
  pragmaticSignals?: {
    hasTrailingPeriodTension: boolean;
    hasLetterElongation: boolean;
    hasAllCapsBurst: boolean;
    consecutiveIncomingCount: number;
    subtext: 'none' | 'passive_aggressive_withdrawal' | 'seeking_reassurance' | 'playful_challenge' | 'tea_spill' | 'soft_deflection' | 'concrete_rescheduling';
    detectedTopic?: string;
  };
  structuredPlan?: StructuredDecisionPlan;
  routing: {
    engine: 'laya-neural-router' | 'laya-contextual-calibrated';
    model: string;
    latencyMs: number;
  };
}

export interface PersonalityPreset {
  id: string;
  name: string;
  category: PersonalityCategory;
  description: string;
  behavioralRules: string[];
  exampleReplies: Array<{ incoming: string; response: string }>;
  preferredStrategies: ResponseStrategy[];
  defaultTone?: Partial<ToneSettings>;
  isCustom?: boolean;
}

export interface ContactPersonalityConfig {
  primaryPersonality: string;       // e.g. 'crush', 'blood_god', 'mom', 'bsf', 'homies', 'girlfriend'
  secondaryPersonality?: string;    // Optional second personality for weighted blending
  blendWeight: number;              // 50 - 100 (e.g. 70 means 70% Primary + 30% Secondary)
  intensity: number;                // 0 - 100 how strongly the personality comes through
  traits?: PersonalityTrait[];      // Layered / stacked traits (e.g. ['dry_humor', 'depressed_humor', 'sarcastic', 'competitive'])
  currentMood?: TemporaryMood;      // Temporary conversational mood (separate from permanent personality)
  relationshipIntel?: RelationshipIntelligence;
  contextualOverrides?: ContextualOverrides;
  customInstructions: string;       // Additional behavior specific to this contact
  nicknames: string[];              // Allowed nicknames for this contact
  insideJokes: string[];            // Recurring references and inside jokes
  boundaries: string[];             // Things the AI must never say to this contact
  allowExplicit18Plus?: boolean;    // Allow 18+ / explicit spicy responses for this contact
}

export interface ToneSettings {
  flirtiness: number;    // 0 - 100 (playful teasing, romantic tension, or 18+ if enabled)
  friendliness: number;  // 0 - 100 (warmth, supportiveness)
  humor: number;         // 0 - 100 (banter, sarcasm, memes)
  formality: number;     // 0 - 100 (casual lowercase vs structured)
  messageLength: 'short' | 'medium' | 'detailed';
  emojiUsage: 'none' | 'low' | 'moderate' | 'expressive';
}

export interface Contact {
  id: string;
  name: string;
  handle?: string;
  avatarUrl?: string;
  platform: Platform;
  currentRelationship: RelationshipStage;
  desiredRelationship: RelationshipStage;
  tone: ToneSettings;
  personality?: ContactPersonalityConfig;
  notes: string;
  automationMode: AutomationMode;
  autoReplyTimerSec: number; // e.g. 180s - 600s natural delay
  isAutoReplyEnabled: boolean;
  lastInteractionAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Message {
  id: string;
  contactId: string;
  platform: Platform;
  sender: 'them' | 'me';
  text: string;
  timestamp: string;
  status: 'received' | 'draft' | 'pending_approval' | 'sent' | 'failed' | 'delivery_uncertain';
  direction?: 'incoming' | 'outgoing';
  createdAt?: string;
}

export interface SuggestionOption {
  text: string;
  toneLabel: 'Playful & Teasing' | 'Smooth & Chill' | 'Deep & Connecting' | 'Heuristic Instant' | string;
  whyItWorks: string;
  antiDryTactics: string[]; // e.g., ["Switches from interview to banter", "Leaves an open hook"]
  strategyUsed?: ResponseStrategy;
}

export const CLOUD_AI_PROVIDERS = [
  'gemini', 'openrouter', 'anthropic', 'mistral', 'qwen', 'deepseek', 'openai',
] as const;
export const AI_PROVIDERS = [...CLOUD_AI_PROVIDERS, 'ollama'] as const;

export type AIProvider = typeof AI_PROVIDERS[number];
export type CloudAIProvider = typeof CLOUD_AI_PROVIDERS[number];

export const CHAT_LIMITS = {
  messages: 24,
  messageCharacters: 4000,
  historyCharacters: 16000,
  instructionsCharacters: 2000,
} as const;

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatRequest {
  provider?: AIProvider;
  messages: ChatMessage[];
  customInstructions?: string;
}

export interface ChatResponse {
  text: string;
  provider: AIProvider;
  model: string;
}

export interface Suggestion {
  id: string;
  contactId: string;
  incomingMessageId: string;
  options: SuggestionOption[];
  layaAnalysis?: LayaDecisionMatrix;
  chosenOptionIndex?: number;
  editedFinalText?: string;
  generatedBy: 'heuristics' | 'laya' | AIProvider;
  createdAt: string;
}

export interface HeuristicRule {
  id: string;
  name: string;
  pattern: string; // Regex or substring
  isRegex: boolean;
  triggerContext: 'dry_recovery' | 'greeting' | 'closer' | 'question_returned' | 'compliment' | 'slang_hyperbole' | 'playful_accusation' | 'late_night' | 'spicy_18plus' | 'making_plans' | 'status_check' | 'general';
  applicableStages: RelationshipStage[];
  responseTemplates: string[];
  explanation: string;
  priority: number; // higher = evaluated first
  enabled: boolean;
  targetIntent?: MessageIntent;
  targetSituation?: ConversationSituation;
}

export interface MemoryFact {
  id: string;
  contactId: string;
  category: 'preference' | 'story' | 'pet' | 'schedule' | 'boundary' | 'inside_joke';
  fact: string;
  detectedAt: string;
}

export interface ReportMetrics {
  totalMessagesIn: number;
  totalMessagesOut: number;
  responseLatencyAvgMinutes: number;
  initiatorRatioPercentage: number; // % times she initiated vs you
  drynessAlertCount: number;
  chemistryScore: number; // 0 - 100 estimated conversation flow
  dominantTopics: string[];
}

export interface ContactReport {
  id: string;
  contactId: string;
  period: 'daily' | 'weekly' | 'monthly' | 'yearly';
  startDate: string;
  endDate: string;
  metrics: ReportMetrics;
  aiNarrative: string;
  keyMilestones: string[];
  coachingTips: string[];
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action:
    | 'message_sent'
    | 'message_queued'
    | 'message_blocked'
    | 'emergency_stop'
    | 'approval_granted'
    | 'approval_rejected'
    | 'selector_warning'
    | 'cap_exceeded'
    | 'auto_reply_enqueued'
    | 'send_failed';
  contactId?: string;
  platform?: Platform;
  details: string;
  metadata?: Record<string, any>;
  createdAt?: string;
}

type AIProviderCredentialStatus = Partial<Record<
  `${CloudAIProvider}Configured` | `${CloudAIProvider}ApiKeyConfigured` | `${CloudAIProvider}ApiKeyStored`,
  boolean
>>;

export interface AISettings extends AIProviderCredentialStatus {
  preferredProvider: AIProvider | 'heuristics_only';
  ollamaModel?: string | null; // Read-only model configured on the VPS
  geminiApiKey?: string;
  geminiModel?: string;
  openrouterApiKey?: string;
  openrouterBaseUrl?: string;
  openrouterModel?: string;
  anthropicApiKey?: string;
  anthropicModel?: string;
  mistralApiKey?: string;
  mistralModel?: string;
  qwenApiKey?: string;
  qwenModel?: string;
  deepseekApiKey?: string;
  deepseekModel?: string;
  openaiApiKey?: string;
  openaiModel?: string;
  customInstructions?: string;
  layaEndpointUrl?: string; // Optional Laya Python microservice or HF endpoint
  filterExplicit: boolean;  // Toggleable: false allows 18+ / explicit spicy mode
  quietHoursStart: string;  // e.g. "23:30"
  quietHoursEnd: string;    // e.g. "08:30"
  minDelaySeconds: number;  // Anti-ban jitter min
  maxDelaySeconds: number;  // Anti-ban jitter max
  timezone?: string;        // IANA timezone e.g. "Asia/Kolkata", "America/New_York", "UTC"
  dailyCapPerContact?: number; // Maximum automated replies per contact per day
  dailyCapPerPlatform?: number; // Maximum automated replies per platform per day
  requireApprovalForAll?: boolean; // Human-in-the-loop strict review for all sends
}

export type SystemSettings = AISettings;
