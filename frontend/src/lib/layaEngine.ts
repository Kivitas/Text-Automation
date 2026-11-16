import {
  Contact,
  ConversationSituation,
  LayaChoiceAnswer,
  LayaDecisionMatrix,
  LayaNoulAnswer,
  LayaScoreAnswer,
  Message,
  MessageIntent,
  ResponseStrategy,
  StructuredDecisionPlan,
  TemporaryMood,
} from '../types';
import { getVpsEndpoint, getAuthHeaders } from './supabase';

export class LayaDecisionEngine {
  /**
   * Evaluates the conversation using Laya System-1 Decision Router.
   * Modelled on NandhaKishorM/laya (convaiinnovations/laya).
   */
  public async analyze(
    incomingText: string,
    recentHistory: Message[] = [],
    contact?: Contact,
    layaEndpointUrl?: string
  ): Promise<LayaDecisionMatrix> {
    const startTime = performance.now();

    // 1. Try VPS Backend route or custom Laya Microservice if available
    const vpsUrl = getVpsEndpoint();
    const endpoint = layaEndpointUrl || `${vpsUrl}/api/suggest/analyze-laya`;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 800);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          text: incomingText,
          history: recentHistory,
          contact,
          layaEndpointUrl,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (res.ok) {
        const json = await res.json();
        const matrix: LayaDecisionMatrix = json.data || json;
        if (matrix?.intent?.choice && matrix?.situation?.choice) {
          // If remote didn't compute structuredPlan, synthesize local plan
          if (!matrix.structuredPlan) {
            matrix.structuredPlan = this.buildStructuredPlan(incomingText, recentHistory, matrix, contact);
          }
          return {
            ...matrix,
            routing: {
              engine: 'laya-neural-router',
              model: 'convaiinnovations/laya-v1',
              latencyMs: Math.round(performance.now() - startTime),
            },
          };
        }
      }
    } catch {
      // Fall through to calibrated client-side System-1 engine
    }

    // 2. High-speed Client-Side Calibrated System-1 Decision Engine with Multi-Turn Context
    const decision = this.evaluateCalibratedLocal(incomingText, recentHistory, contact);
    decision.routing = {
      engine: 'laya-contextual-calibrated',
      model: 'laya-heuristic-v1.4',
      latencyMs: Math.max(1, Math.round(performance.now() - startTime)),
    };
    return decision;
  }

  /**
   * Calibrated System-1 Rule & Probabilistic Engine implementing choice, score, and noul primitives,
   * enriched with multi-turn history analysis (last 10-30 messages) and structured decision planning.
   */
  public evaluateCalibratedLocal(
    text: string,
    history: Message[] = [],
    contact?: Contact
  ): LayaDecisionMatrix {
    const clean = text.trim();
    const lower = clean.toLowerCase();
    const now = new Date();
    const currentHour = now.getHours();

    // Look back at the last 10-30 messages for conversational momentum and context
    const deepHistory = history.slice(-30);
    const recentSentByThem = deepHistory.filter((m) => m.sender === 'them').slice(-5);
    const last3ThemCombined = recentSentByThem.map((m) => m.text.toLowerCase()).join(' ');

    // Calculate time gap since last message
    let gapHours = 0;
    if (history.length > 0) {
      const lastMsg = history[history.length - 1];
      const diffMs = now.getTime() - new Date(lastMsg.timestamp).getTime();
      gapHours = diffMs / (1000 * 60 * 60);
    }

    // Recent sender patterns
    const recentSentByMe = history.filter((m) => m.sender === 'me').slice(-3);
    const userConsecutiveQuestions = recentSentByMe.filter((m) => m.text.includes('?')).length;

    // Consecutive incoming count (multi-text bubble burst from them)
    let consecutiveIncomingCount = 0;
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].sender === 'them') consecutiveIncomingCount++;
      else break;
    }

    // --- PRAGMATIC MICRO-LINGUISTIC SIGNALS ---
    const wordCount = clean.split(/\s+/).filter(Boolean).length;
    const charCount = clean.length;

    // 1. Trailing Period Tension:
    // A trailing period on a short text bubble (<= 4 words or <= 20 chars) is a marked pragmatic choice
    // signalling cold finality, irritation, or passive-aggression ("Fine.", "Ok.", "Have fun.", "Sure.")
    const endsWithPeriod = /\.\s*$/.test(clean) && !clean.endsWith('...');
    const isShortBubble = wordCount <= 4 || charCount <= 20;
    const isPassiveAggressivePhrase = /^(fine|ok|okay|k|whatever|have fun|do what you want|if you say so|sure|cool|np|noted)\.?$/i.test(clean);
    const hasTrailingPeriodTension = endsWithPeriod && (isShortBubble || isPassiveAggressivePhrase);

    // 2. Letter Elongation (e.g. "heyyyy", "noooo", "stopppp", "omgggg")
    const elongationMatch = /([a-zA-Z])\1{2,}/i.exec(clean);
    const hasLetterElongation = !!elongationMatch;

    // 3. ALL-CAPS Burst (e.g. "WAIT", "BRO LISTEN", "OMG", "NO WAY")
    const hasAllCapsBurst = /[A-Z]{3,}/.test(clean) && !/^(USA|VIP|ASAP|LOL|LMAO|IDK|BTW)$/.test(clean);

    // 4. Topic Extraction across high-frequency conversational entities
    let detectedTopic: string | undefined = undefined;
    if (/\b(coffee|latte|caffeine|matcha|tea|boba|iced coffee|starbucks)\b/i.test(lower)) {
      detectedTopic = 'coffee';
    } else if (/\b(dinner|lunch|food|cook|cooking|hungry|pizza|tacos|sushi|eat|eating|restaurant)\b/i.test(lower)) {
      detectedTopic = 'food_dining';
    } else if (/\b(sleep|tired|exhausted|bed|nap|insomnia|wake up|awake|asleep)\b/i.test(lower)) {
      detectedTopic = 'sleep_bed';
    } else if (/\b(work|working|study|studying|exam|exams|finals|office|boss|job|shift|homework|assignment)\b/i.test(lower)) {
      detectedTopic = 'work_study';
    } else if (/\b(gym|workout|lifting|leg day|run|running|sore|cardio|weights|pr)\b/i.test(lower)) {
      detectedTopic = 'gym_fitness';
    } else if (/\b(game|gaming|ranked|minecraft|fortnite|steam|play|discord|warzone)\b/i.test(lower)) {
      detectedTopic = 'gaming';
    } else if (/\b(weekend|friday|saturday|sunday|tonight|plans|party|drinks|bar|club)\b/i.test(lower)) {
      detectedTopic = 'weekend_plans';
    } else if (/\b(song|music|album|artist|movie|show|netflix|playlist|listen|watching)\b/i.test(lower)) {
      detectedTopic = 'music_movies';
    } else if (/\b(rain|raining|weather|cold|freezing|snow|hot|sunny|storm)\b/i.test(lower)) {
      detectedTopic = 'weather';
    } else if (/\b(stress|stressed|headache|overwhelmed|anxious|migraine|drain)\b/i.test(lower)) {
      detectedTopic = 'stress_health';
    } else if (/\b(drama|tea|gossip|spill|won't believe|did you hear|secret)\b/i.test(lower)) {
      detectedTopic = 'tea_drama';
    } else if (/\b(dog|cat|puppy|kitten|pet|dogs|cats)\b/i.test(lower)) {
      detectedTopic = 'pets';
    }

    // 5. PRAGMATIC SUBTEXT CLASSIFICATION
    type SubtextType = 'none' | 'passive_aggressive_withdrawal' | 'seeking_reassurance' | 'playful_challenge' | 'tea_spill' | 'soft_deflection' | 'concrete_rescheduling';
    let subtext: SubtextType = 'none';

    if (hasTrailingPeriodTension && isPassiveAggressivePhrase) {
      subtext = 'passive_aggressive_withdrawal';
    } else if (/\b(im so annoying|i'm so annoying|i look so bad|i look terrible|you probably hate me|you prob hate me|i feel ugly|sorry for bothering you|i'm such a mess|do you actually like me)\b/i.test(lower)) {
      subtext = 'seeking_reassurance';
    } else if (/\b(bet you say that to|say that to all|prove it|make me|oh really\??|are you always like this|impress me|you think you're funny|you wish|caught you|smooth talker)\b/i.test(lower)) {
      subtext = 'playful_challenge';
    } else if (/\b(wait bro|bro listen|you won't believe|you wont believe|guess what|omg wait|sit down for this|spill the tea)\b/i.test(lower) || (hasAllCapsBurst && /\b(wait|bro|omg|guess)\b/i.test(lower))) {
      subtext = 'tea_spill';
    } else if (/\b(can't tonight but how's|cant tonight but hows|busy today what about|raincheck for|free on thursday|free on friday|how about tomorrow instead|can we do)\b/i.test(lower)) {
      subtext = 'concrete_rescheduling';
    } else if (/\b(idk maybe sometime|we'll see|well see|someday haha|maybe soon|might be busy|we should totally hang sometime)\b/i.test(lower)) {
      subtext = 'soft_deflection';
    }

    // --- MULTI-TURN CONVERSATION CONTEXT DISTINCTION ---
    // Distinguish Conversation A (Humorous slang "I'm dead 💀") vs Conversation B (Genuine crisis "I'm dead serious" / after despair)
    const priorGriefOrCrisis = /\b(can't do this anymore|want to die|panic attack|crying all day|passed away|in the hospital|depressed|heartbroken|lost my job|funeral|end it all)\b/i.test(last3ThemCombined);
    const literalSeriousDead = /\b(dead serious|i'm dead serious|im dead serious|literally dying in pain)\b/i.test(lower);

    // --- PRIMITIVE 3: Noul (Boolean Probabilities) ---
    // A. isSlangOrHyperbole
    const slangHyperbolePatterns = [
      /\b(im dead|i'm dead|im dyin|i'm dyin|crying 😭|screaming|im weak|i cannot|stoppp|stop it 💀|bruh 💀|lmao 💀|cooked 💀)\b/i,
      /💀|😭{2,}|😂{3,}/,
    ];
    // Slang is ONLY true if it's NOT Conversation B (prior grief or literal "dead serious")
    const isSlang = !priorGriefOrCrisis && !literalSeriousDead && slangHyperbolePatterns.some((p) => p.test(clean));
    const isSlangOrHyperbole: LayaNoulAnswer = {
      noul: isSlang ? 0.98 : 0.05,
      verdict: isSlang,
      confidence: 0.95,
    };

    // B. isExplicit18Plus
    const explicitPatterns = [
      /\b(come over to my bed|in my bed|what are you wearing|take off|naked|touch me|kiss your|want you so bad|miss your body|stay the night|hook up with me)\b/i,
      /\b(so horny|sexy as hell|body looks insane|undress|spank|choke|hard right now|wet right now|take me now)\b/i,
    ];
    const isExplicit = explicitPatterns.some((p) => p.test(lower));
    const isExplicit18Plus: LayaNoulAnswer = {
      noul: isExplicit ? 0.96 : 0.02,
      verdict: isExplicit,
      confidence: 0.95,
    };

    // C. needsQuestionHook
    const needsQuestion = userConsecutiveQuestions < 2 && !/(goodnight|gn|sleep well|gtg|bye)/i.test(lower);
    const needsQuestionHook: LayaNoulAnswer = {
      noul: needsQuestion ? 0.82 : 0.15,
      verdict: needsQuestion,
      confidence: 0.88,
    };

    // --- PRIMITIVE 2: Score (Ordinal Scales) ---
    // A. emotionalSeriousness
    const seriousnessCriteria = [
      'playful_slang',
      'casual_neutral',
      'mildly_venting',
      'genuinely_upset',
      'acute_crisis',
    ];
    let seriousnessIdx = 1; // casual_neutral default
    if (isSlang) {
      seriousnessIdx = 0; // playful_slang
    } else if (literalSeriousDead || priorGriefOrCrisis || /\b(died|passed away|in the hospital|icu|emergency room|ambulance|panic attack|cant breathe|suicidal|end it all)\b/i.test(lower)) {
      seriousnessIdx = 4; // acute_crisis / critical
    } else if (/\b(lost my job|fired|crying all day|depressed|broken heart|heartbroken|worst day of my life)\b/i.test(lower)) {
      seriousnessIdx = 3; // genuinely_upset
    } else if (/\b(ugh|exhausted|tired|work sucked|so busy|traffic was awful|annoying)\b/i.test(lower)) {
      seriousnessIdx = 2; // mildly_venting
    }
    const emotionalSeriousness: LayaScoreAnswer = {
      score: seriousnessIdx / 4,
      levelLabel: seriousnessCriteria[seriousnessIdx],
      confidence: 0.92,
      criteria: seriousnessCriteria,
    };

    // B. intimacyAndSpiceLevel
    const spiceCriteria = [
      'platonic',
      'subtle_tease',
      'romantic_tension',
      'spicy_suggestive',
      'explicit_18plus',
    ];
    let spiceIdx = 0;
    if (isExplicit) {
      spiceIdx = 4;
    } else if (/\b(bed|bedroom|cuddle|sleepover|kiss|lips|looking good|miss you|cutie|gorgeous|trouble 😏)\b/i.test(lower)) {
      spiceIdx = 3;
    } else if (/\b(date|dinner|drinks|hang out just us|cute|admire|like you)\b/i.test(lower) || contact?.currentRelationship === 'crush' || contact?.currentRelationship === 'dating') {
      spiceIdx = 2;
    } else if (contact?.tone.flirtiness && contact.tone.flirtiness > 50) {
      spiceIdx = 1;
    }
    const intimacyAndSpiceLevel: LayaScoreAnswer = {
      score: spiceIdx / 4,
      levelLabel: spiceCriteria[spiceIdx],
      confidence: 0.9,
      criteria: spiceCriteria,
    };

    // C. effortAndEngagement
    const effortCriteria = [
      'one_word_dry',
      'low_effort',
      'normal_conversational',
      'high_investment',
    ];
    let effortIdx = 2;
    if (wordCount <= 1 && /^(k|kk|lol|ok|okay|cool|nice|hmm|hmmm|yeah|yep|nah)$/i.test(clean)) {
      effortIdx = 0;
    } else if (wordCount <= 3 && !/[?!]/.test(clean)) {
      effortIdx = 1;
    } else if (wordCount >= 18 || clean.includes('\n')) {
      effortIdx = 3;
    }
    const effortAndEngagement: LayaScoreAnswer = {
      score: effortIdx / 3,
      levelLabel: effortCriteria[effortIdx],
      confidence: 0.94,
      criteria: effortCriteria,
    };

    // --- PRIMITIVE 1: Choice (Intent & Situation Classification) ---
    const intentProbs: Record<MessageIntent, number> = {
      greeting: 0.01,
      conversation_restart: 0.01,
      dry_low_effort: 0.01,
      humor_hyperbole: 0.01,
      playful_accusation: 0.01,
      venting_casual: 0.01,
      serious_distress: 0.01,
      flirty_tease: 0.01,
      explicit_spicy_18plus: 0.01,
      question_personal: 0.01,
      question_flipped: 0.01,
      status_check: 0.01,
      compliment: 0.01,
      testing_waters: 0.01,
      making_plans: 0.01,
      late_night_check_in: 0.01,
      roast_banter: 0.01,
      storytelling: 0.01,
      closing: 0.01,
    };

    let dominantIntent: MessageIntent = 'status_check';

    if (seriousnessIdx >= 3) {
      dominantIntent = 'serious_distress';
    } else if (subtext === 'playful_challenge') {
      dominantIntent = 'playful_accusation';
    } else if (subtext === 'seeking_reassurance') {
      dominantIntent = 'venting_casual';
    } else if (subtext === 'tea_spill') {
      dominantIntent = 'storytelling';
    } else if (subtext === 'concrete_rescheduling') {
      dominantIntent = 'making_plans';
    } else if (subtext === 'passive_aggressive_withdrawal') {
      dominantIntent = 'venting_casual';
    } else if (/\b(seeing anyone|talking to other|are we exclusive|what are we|do you actually like me|would we work out)\b/i.test(lower)) {
      dominantIntent = 'testing_waters';
    } else if (isSlangOrHyperbole.verdict) {
      dominantIntent = 'humor_hyperbole';
    } else if (isExplicit18Plus.verdict) {
      dominantIntent = 'explicit_spicy_18plus';
    } else if (/^(wbu|hbu|and you\??|what about you\??|how bout you\??)$/i.test(lower)) {
      dominantIntent = 'question_flipped';
    } else if (effortIdx === 0) {
      dominantIntent = 'dry_low_effort';
    } else if (/\b(free this weekend|free tonight|get dinner|grab drinks|wanna hang|hang out sometime|when are we meeting)\b/i.test(lower)) {
      dominantIntent = 'making_plans';
    } else if (/\b(you are annoying|hate you|you're terrible|such a menace|such trouble|menace to society)\b/i.test(lower)) {
      dominantIntent = 'playful_accusation';
    } else if (/\b(you up\??|cant sleep|still awake|late night|cant fall asleep)\b/i.test(lower) || ((currentHour >= 23 || currentHour <= 4) && /^(hey|yo|hi|u up)\??$/i.test(lower))) {
      dominantIntent = 'late_night_check_in';
    } else if (/^(hey|hi|hello|yo|mornin|gm|good morning|sup)$/i.test(lower)) {
      if (gapHours >= 48) {
        dominantIntent = 'conversation_restart';
      } else {
        dominantIntent = 'greeting';
      }
    } else if (/\b(wyd|what are you doing|what r u doing|whatcha up to|what you up to)\b/i.test(lower)) {
      dominantIntent = 'status_check';
    } else if (/\b(you are cute|so handsome|you're funny|you smell good|pretty eyes|look amazing)\b/i.test(lower)) {
      dominantIntent = 'compliment';
    } else if (seriousnessIdx === 2) {
      dominantIntent = 'venting_casual';
    } else if (spiceIdx >= 2) {
      dominantIntent = 'flirty_tease';
    } else if (/\b(goodnight|gn|sleep well|talk tomorrow|gtg|heading to bed)\b/i.test(lower)) {
      dominantIntent = 'closing';
    } else if (clean.includes('?')) {
      dominantIntent = 'question_personal';
    } else if (wordCount >= 14) {
      dominantIntent = 'storytelling';
    } else {
      dominantIntent = 'roast_banter';
    }

    intentProbs[dominantIntent] = 0.85;
    const intentTotal = Object.values(intentProbs).reduce((a, b) => a + b, 0);
    for (const k of Object.keys(intentProbs) as MessageIntent[]) {
      intentProbs[k] = parseFloat((intentProbs[k] / intentTotal).toFixed(4));
    }

    const intentChoice: LayaChoiceAnswer<MessageIntent> = {
      choice: dominantIntent,
      confidence: 0.92,
      probabilities: intentProbs,
    };

    // Situation Classification
    const situationProbs: Record<ConversationSituation, number> = {
      cold_open: 0.01,
      high_momentum_banter: 0.01,
      stalling_dry_spell: 0.01,
      restart_after_silence: 0.01,
      deep_emotional_moment: 0.01,
      escalating_chemistry: 0.01,
      late_night_intimate: 0.01,
      spicy_18plus_intimate: 0.01,
      conflict_tension: 0.01,
      casual_catchup: 0.01,
    };

    let dominantSituation: ConversationSituation = 'casual_catchup';
    if (dominantIntent === 'serious_distress' || subtext === 'seeking_reassurance') {
      dominantSituation = 'deep_emotional_moment';
    } else if (subtext === 'passive_aggressive_withdrawal') {
      dominantSituation = 'conflict_tension';
    } else if (subtext === 'playful_challenge' || subtext === 'tea_spill') {
      dominantSituation = 'high_momentum_banter';
    } else if (dominantIntent === 'explicit_spicy_18plus') {
      dominantSituation = 'spicy_18plus_intimate';
    } else if (dominantIntent === 'late_night_check_in' || (currentHour >= 23 || currentHour <= 4)) {
      dominantSituation = 'late_night_intimate';
    } else if (gapHours >= 48 || dominantIntent === 'conversation_restart') {
      dominantSituation = 'restart_after_silence';
    } else if (history.length <= 1) {
      dominantSituation = 'cold_open';
    } else if (effortIdx === 0) {
      dominantSituation = 'stalling_dry_spell';
    } else if (spiceIdx >= 2) {
      dominantSituation = 'escalating_chemistry';
    } else if (wordCount > 3 && history.length >= 4) {
      dominantSituation = 'high_momentum_banter';
    }

    situationProbs[dominantSituation] = 0.82;
    const sitTotal = Object.values(situationProbs).reduce((a, b) => a + b, 0);
    for (const k of Object.keys(situationProbs) as ConversationSituation[]) {
      situationProbs[k] = parseFloat((situationProbs[k] / sitTotal).toFixed(4));
    }

    const situationChoice: LayaChoiceAnswer<ConversationSituation> = {
      choice: dominantSituation,
      confidence: 0.88,
      probabilities: situationProbs,
    };

    // Recommended Strategy Classification (Intent × Situation × Personality)
    const strategyProbs: Record<ResponseStrategy, number> = {
      direct_response: 0.01,
      humorous_response: 0.01,
      sarcastic_response: 0.01,
      playful_teasing: 0.01,
      unexpected_observation: 0.01,
      follow_up_question: 0.01,
      short_acknowledgment: 0.01,
      exaggerated_reaction: 0.01,
      clever_comeback: 0.01,
      topic_continuation: 0.01,
      supportive_response: 0.01,
      dramatic_response: 0.01,
      casual_response: 0.01,
    };

    let dominantStrategy: ResponseStrategy = 'playful_teasing';
    if (dominantSituation === 'deep_emotional_moment' || subtext === 'seeking_reassurance') {
      dominantStrategy = 'supportive_response';
    } else if (subtext === 'passive_aggressive_withdrawal') {
      dominantStrategy = 'unexpected_observation';
    } else if (subtext === 'playful_challenge') {
      dominantStrategy = 'clever_comeback';
    } else if (subtext === 'tea_spill') {
      dominantStrategy = 'follow_up_question';
    } else if (dominantIntent === 'humor_hyperbole') {
      dominantStrategy = 'exaggerated_reaction';
    } else if (dominantIntent === 'dry_low_effort') {
      dominantStrategy = 'playful_teasing';
    } else if (dominantIntent === 'playful_accusation') {
      dominantStrategy = 'clever_comeback';
    } else if (dominantIntent === 'question_flipped' || dominantIntent === 'status_check') {
      dominantStrategy = 'unexpected_observation';
    } else if (dominantSituation === 'late_night_intimate') {
      dominantStrategy = 'playful_teasing';
    } else if (dominantSituation === 'restart_after_silence') {
      dominantStrategy = 'clever_comeback';
    }

    strategyProbs[dominantStrategy] = 0.80;
    const stratTotal = Object.values(strategyProbs).reduce((a, b) => a + b, 0);
    for (const k of Object.keys(strategyProbs) as ResponseStrategy[]) {
      strategyProbs[k] = parseFloat((strategyProbs[k] / stratTotal).toFixed(4));
    }

    const strategyChoice: LayaChoiceAnswer<ResponseStrategy> = {
      choice: dominantStrategy,
      confidence: 0.85,
      probabilities: strategyProbs,
    };

    const matrix: LayaDecisionMatrix = {
      intent: intentChoice,
      situation: situationChoice,
      recommendedStrategy: strategyChoice,
      emotionalSeriousness,
      intimacyAndSpiceLevel,
      effortAndEngagement,
      isSlangOrHyperbole,
      needsQuestionHook,
      isExplicit18Plus,
      pragmaticSignals: {
        hasTrailingPeriodTension,
        hasLetterElongation,
        hasAllCapsBurst,
        consecutiveIncomingCount,
        subtext,
        detectedTopic,
      },
      routing: {
        engine: 'laya-contextual-calibrated',
        model: 'laya-heuristic-v1.4',
        latencyMs: 1,
      },
    };

    // Attach complete 6-Signal Structured Decision Plan
    matrix.structuredPlan = this.buildStructuredPlan(clean, deepHistory, matrix, contact);

    return matrix;
  }

  /**
   * Computes the 6-Signal Weighted Score and constructs the StructuredDecisionPlan.
   * Signal 1: Intent Confidence (25%)
   * Signal 2: Context Consistency (25%)
   * Signal 3: Relationship Alignment (20%)
   * Signal 4: Emotional Safety / Seriousness (15%)
   * Signal 5: Personality Synergy (10%)
   * Signal 6: Historical Preferences / Inside Jokes (5%)
   */
  public buildStructuredPlan(
    text: string,
    history: Message[],
    matrix: LayaDecisionMatrix,
    contact?: Contact
  ): StructuredDecisionPlan {
    const intentConf = matrix.intent.confidence || 0.9;
    const sitConf = matrix.situation.confidence || 0.85;

    const familiarity = contact?.personality?.relationshipIntel?.familiarity || 
      (contact?.currentRelationship === 'close_friend' || contact?.currentRelationship === 'partner' ? 9 : 6);

    const relAlign = Math.min(1.0, familiarity / 10);
    const seriousnessScore = matrix.emotionalSeriousness.score;
    const emotionalSafety = seriousnessScore >= 0.75 ? 0.95 : 0.85;
    const personalitySynergy = ((contact?.personality?.intensity || 80) / 100);
    const historyPref = (contact?.personality?.insideJokes?.length ? 0.95 : 0.7);

    // 6-Signal Weighted Score Formula
    const weightedScore = parseFloat((
      0.25 * intentConf +
      0.25 * sitConf +
      0.20 * relAlign +
      0.15 * emotionalSafety +
      0.10 * personalitySynergy +
      0.05 * historyPref
    ).toFixed(3));

    // Determine detected mood from text and contact currentMood
    let detectedMood: TemporaryMood = contact?.personality?.currentMood || 'neutral';
    const lower = text.toLowerCase();
    if (matrix.emotionalSeriousness.score >= 0.75) {
      detectedMood = 'sad';
    } else if (matrix.isSlangOrHyperbole.verdict || /😂|lmao|haha|💀/.test(text)) {
      detectedMood = 'playful';
    } else if (/\b(tired|sleepy|exhausted|bed)\b/.test(lower)) {
      detectedMood = 'tired';
    } else if (/\b(annoying|hate|ugh|mad|pissed)\b/.test(lower) || matrix.pragmaticSignals?.subtext === 'passive_aggressive_withdrawal') {
      detectedMood = 'annoyed';
    } else if (matrix.intimacyAndSpiceLevel.score >= 0.5) {
      detectedMood = 'affectionate';
    }

    const conversationStage: 'cold_open' | 'active' | 'restarting' | 'deepening' | 'closing' =
      matrix.situation.choice === 'cold_open' ? 'cold_open' :
      matrix.situation.choice === 'restart_after_silence' ? 'restarting' :
      matrix.situation.choice === 'deep_emotional_moment' || matrix.situation.choice === 'escalating_chemistry' ? 'deepening' :
      matrix.intent.choice === 'closing' ? 'closing' : 'active';

    const seriousnessLevel: 'low' | 'medium' | 'high' | 'critical' =
      seriousnessScore >= 0.8 ? 'critical' :
      seriousnessScore >= 0.5 ? 'high' :
      seriousnessScore >= 0.25 ? 'medium' : 'low';

    const isSerious = seriousnessScore >= 0.7;

    // Conversational trajectory calculation
    const subtext = matrix.pragmaticSignals?.subtext || 'none';
    type TrajectoryType = 'escalating' | 'deepening' | 'banter_loop' | 'cooling_down' | 'stalling' | 'recovering';
    let trajectory: TrajectoryType = 'banter_loop';

    if (subtext === 'passive_aggressive_withdrawal' || matrix.pragmaticSignals?.hasTrailingPeriodTension) {
      trajectory = 'stalling';
    } else if (matrix.intimacyAndSpiceLevel.score >= 0.5 || matrix.intent.choice === 'explicit_spicy_18plus' || matrix.intent.choice === 'flirty_tease') {
      trajectory = 'escalating';
    } else if (matrix.situation.choice === 'deep_emotional_moment' || matrix.intent.choice === 'serious_distress' || subtext === 'seeking_reassurance') {
      trajectory = 'deepening';
    } else if (matrix.effortAndEngagement.score <= 0.35 || subtext === 'soft_deflection') {
      trajectory = 'stalling';
    } else if (matrix.intent.choice === 'closing') {
      trajectory = 'cooling_down';
    } else {
      trajectory = 'banter_loop';
    }

    // Energy ratio (incoming vs recent outgoing average)
    const recentMyMsgs = history.filter(m => m.sender === 'me').slice(-3);
    const avgMyLength = recentMyMsgs.length > 0
      ? recentMyMsgs.reduce((acc, m) => acc + m.text.length, 0) / recentMyMsgs.length
      : 40;
    const energyRatio = parseFloat((text.length / Math.max(10, avgMyLength)).toFixed(2));

    // Push-pull dynamic calibration
    let pushPullDynamic: 'pull_warmth' | 'push_disqualify' | 'balanced' | 'hold_frame' = 'balanced';
    if (subtext === 'playful_challenge') {
      pushPullDynamic = 'hold_frame';
    } else if (subtext === 'passive_aggressive_withdrawal') {
      pushPullDynamic = 'pull_warmth';
    } else if (subtext === 'seeking_reassurance') {
      pushPullDynamic = 'pull_warmth';
    } else if (matrix.intimacyAndSpiceLevel.score >= 0.5) {
      pushPullDynamic = 'balanced';
    }

    return {
      intent: {
        primary: matrix.intent.choice,
        secondary: Object.keys(matrix.intent.probabilities)
          .filter(k => k !== matrix.intent.choice)
          .slice(0, 2) as MessageIntent[],
        confidence: matrix.intent.confidence,
      },
      context: {
        situation: matrix.situation.choice,
        conversation_stage: conversationStage,
        humor_appropriate: !isSerious && subtext !== 'passive_aggressive_withdrawal',
        sarcasm_appropriate: !isSerious && matrix.intimacyAndSpiceLevel.score < 0.8 && subtext !== 'passive_aggressive_withdrawal',
        flirting_appropriate: !isSerious && (contact?.tone?.flirtiness || 0) > 20 && subtext !== 'passive_aggressive_withdrawal',
        seriousness: seriousnessLevel,
        detected_mood: detectedMood,
        detectedSubtext: subtext,
        conversationalTrajectory: trajectory,
        energyRatio,
        extractedTopic: matrix.pragmaticSignals?.detectedTopic,
        unansweredQuestions: text.includes('?'),
      },
      relationship: {
        type: contact?.currentRelationship || 'talking_stage',
        familiarity,
      },
      personality: {
        base_mode: contact?.personality?.primaryPersonality || 'casual',
        traits: contact?.personality?.traits || ['witty', 'casual'],
        temporary_override: isSerious ? 'supportive_response' : undefined,
        active_mood: detectedMood,
      },
      response_strategy: {
        type: matrix.recommendedStrategy.choice,
        length: contact?.tone?.messageLength || 'short',
        emoji_usage: contact?.tone?.emojiUsage === 'low' ? 'rare' : (contact?.tone?.emojiUsage || 'moderate'),
        pushPullDynamic,
      },
      delivery: {
        requires_approval: contact?.automationMode !== 'delayed_auto',
        confidence_threshold_met: weightedScore >= 0.75,
        weighted_score: weightedScore,
      },
    };
  }
}

export const layaEngine = new LayaDecisionEngine();

export async function analyzeLayaDecisionMatrix(
  text: string,
  history: Message[] = [],
  contact?: Contact,
  layaEndpointUrl?: string
): Promise<LayaDecisionMatrix> {
  return layaEngine.analyze(text, history, contact, layaEndpointUrl);
}
