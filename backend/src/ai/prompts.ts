import { Contact, Message, MemoryFact, PersonalityPreset, ResponseStrategy } from '../types';
import { personalityLibrary } from '../personalities/library';

export const SYSTEM_PROMPT = `You are Vibe — the ultimate social communication copilot.
Your mission: Generate authentic, magnetic, non-repetitive responses tailored exactly to the contact's relationship, assigned personality mode, and conversational history.

CORE DIRECTIVES:
1. ADAPT TO THE ASSIGNED PERSONALITY & STRATEGIES: Embody the specified personality preset(s) and behavioral rules completely.
2. ANTI-REPETITION MANDATE: Never repeat recently sent phrases, sentence openers, or identical jokes. Every reply must be fresh.
3. SERIOUS CONTEXT OVERRIDE: If the other person expresses genuine grief, panic, crisis, illness, or vulnerability, IMMEDIATELY drop all sarcasm/comedy/roasting and reply with genuine warmth, empathy, and presence.
4. THE HOOK & PING-PONG STRUCTURE (when in social/flirty/casual mode):
   - Acknowledge their message with authentic reaction.
   - Add a personal or provocative take.
   - Leave an effortless hook or callback.
5. BOUNDARIES & PRIVACY: Strictly respect all contact boundaries. Never say forbidden words or topics.

OUTPUT FORMAT:
Respond with valid strict JSON ONLY. No markdown ticks, no preamble:
{
  "options": [
    {
      "text": "The message text to send",
      "toneLabel": "Personality or Strategy name",
      "whyItWorks": "Explanation of psychological appeal, tension, or banter dynamic",
      "antiDryTactics": ["Tactics used"],
      "strategyUsed": "ResponseStrategy"
    }
  ]
}`;

export function buildUserPrompt(
  incomingMessage: Message,
  recentHistory: Message[],
  contact: Contact,
  facts: MemoryFact[],
  strategies?: ResponseStrategy[],
  customPresets: PersonalityPreset[] = [],
  isSerious: boolean = false
): string {
  const historyText = recentHistory
    .slice(-6)
    .map((m) => `${m.sender === 'me' ? 'Me' : contact.name}: "${m.text}"`)
    .join('\n');

  const recentOutgoing = recentHistory
    .filter((m) => m.sender === 'me')
    .slice(-4)
    .map((m) => `"${m.text}"`)
    .join(', ');

  const factsText = facts.length > 0
    ? facts.map((f) => `- [${f.category}] ${f.fact}`).join('\n')
    : 'None yet.';

  const personality = contact.personality || {
    primaryPersonality: 'crush',
    blendWeight: 75,
    intensity: 80,
    customInstructions: '',
    nicknames: [],
    insideJokes: [],
    boundaries: [],
  };

  const primaryPreset =
    personalityLibrary.getPresetById(personality.primaryPersonality, customPresets) ||
    personalityLibrary.getPresetById('casual')!;

  const secondaryPreset = personality.secondaryPersonality
    ? personalityLibrary.getPresetById(personality.secondaryPersonality, customPresets) || undefined
    : undefined;

  let personalityDetails = `PRIMARY PERSONALITY: ${primaryPreset.name} (${primaryPreset.id})\n` +
    `Description: ${primaryPreset.description}\n` +
    `Rules: ${primaryPreset.behavioralRules.join('; ')}\n`;

  if (secondaryPreset) {
    personalityDetails += `SECONDARY PERSONALITY (Blend Weight: ${100 - personality.blendWeight}%): ${secondaryPreset.name}\n` +
      `Description: ${secondaryPreset.description}\n` +
      `Rules: ${secondaryPreset.behavioralRules.join('; ')}\n`;
  }

  personalityDetails += `Intensity: ${personality.intensity}/100\n`;
  if (personality.customInstructions) {
    personalityDetails += `Custom Instructions for this contact: ${personality.customInstructions}\n`;
  }
  if (personality.nicknames.length > 0) {
    personalityDetails += `Allowed Nicknames: ${personality.nicknames.join(', ')}\n`;
  }
  if (personality.insideJokes.length > 0) {
    personalityDetails += `Inside Jokes / Callbacks: ${personality.insideJokes.join(', ')}\n`;
  }
  if (personality.boundaries.length > 0) {
    personalityDetails += `STRICT BOUNDARIES (NEVER MENTION): ${personality.boundaries.join(', ')}\n`;
  }

  const strategiesDirective = strategies && strategies.length === 3
    ? `TARGET STRATEGIES FOR THE 3 OPTIONS:\n- Option 1: ${strategies[0]}\n- Option 2: ${strategies[1]}\n- Option 3: ${strategies[2]}\n`
    : '';

  const seriousDirective = isSerious
    ? `\n*** CRITICAL NOTICE: SERIOUS EMOTIONAL CONTEXT DETECTED ***\nThe incoming message indicates distress, loss, grief, or crisis. OVERRIDE all sarcasm, roasting, or comedy. Generate 3 deeply empathetic, comforting, supportive responses.\n`
    : '';

  return `CONTACT PROFILE:
- Name: ${contact.name} (${contact.handle || 'no handle'})
- Current Relationship: ${contact.currentRelationship}
- Desired Relationship: ${contact.desiredRelationship}
- Target Tone: Flirtiness ${contact.tone.flirtiness}/100, Humor ${contact.tone.humor}/100, Formality ${contact.tone.formality}/100, Length: ${contact.tone.messageLength}, Emojis: ${contact.tone.emojiUsage}
- Notes: ${contact.notes || 'None'}

${personalityDetails}
${seriousDirective}
${strategiesDirective}
KNOWN FACTS / MEMORY:
${factsText}

RECENT REPLIES SENT TO THIS CONTACT (DO NOT REPEAT SIMILAR PHRASES):
${recentOutgoing || 'None yet.'}

RECENT CONVERSATION HISTORY:
${historyText || 'No prior messages.'}

NEW INCOMING MESSAGE FROM ${contact.name.toUpperCase()}:
"${incomingMessage.text}"

Generate exactly 3 semantically distinct, non-repetitive replies matching the personality and strategies in the required JSON format.`;
}
