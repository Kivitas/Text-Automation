import type {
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
} from './types';

export class CalibratedLayaEngine {
  /**
   * Extracts conversational topic from incoming message and recent history.
   */
  public extractTopic(text: string, history: Message[] = []): string | undefined {
    const combined = [text, ...history.slice(-4).map((m) => m.text)].join(' ').toLowerCase();

    if (/\b(sleep|tired|bed|insomnia|nap|asleep|wake|woke|awake|night|rest)\b/i.test(combined)) return 'sleep';
    if (/\b(coffee|matcha|boba|latte|caffeine|starbucks)\b/i.test(combined)) return 'coffee';
    if (/\b(food|dinner|lunch|breakfast|eat|eating|hungry|tacos|pizza|burger|sushi|cook|cooking)\b/i.test(combined)) return 'food';
    if (/\b(work|office|job|boss|meeting|shift|manager|coworker|client|emails|spreadsheet)\b/i.test(combined)) return 'work';
    if (/\b(study|studying|exam|exams|class|homework|assignment|grades|college|university|school|library)\b/i.test(combined)) return 'study';
    if (/\b(gym|workout|lifting|running|leg day|cardio|fitness|exercise|gains|weights)\b/i.test(combined)) return 'gym';
    if (/\b(game|gaming|minecraft|playstation|xbox|pc|steam|ranked|match|clutch|pvp)\b/i.test(combined)) return 'gaming';
    if (/\b(weekend|friday|saturday|sunday|plans|party|drinks|bar|hangout|slide through)\b/i.test(combined)) return 'weekend_plans';
    if (/\b(music|album|song|playlist|spotify|movie|show|netflix|watching|cinema)\b/i.test(combined)) return 'media';
    if (/\b(rain|rainy|cold|freezing|snow|hot|sunny|weather|storm)\b/i.test(combined)) return 'weather';
    if (/\b(tea|drama|spill|ex|story|gossip|secret|unhinged|rumor)\b/i.test(combined)) return 'drama';
    if (/\b(stress|stressed|headache|overwhelmed|anxious|migraine)\b/i.test(combined)) return 'stress_health';
    if (/\b(dogs?|cats?|puppy|kitten|pets?)\b/i.test(combined)) return 'pets';

    return undefined;
  }

  public evaluateCalibratedLocal(text: string, history: Message[] = [], contact?: Contact): LayaDecisionMatrix {
    return this.evaluate(text, history, contact);
  }

  /**
   * Calibrated System-1 Rule & Probabilistic Engine implementing choice, score, and noul primitives,
   * with multi-turn history disambiguation, pragmatic subtext understanding, and StructuredDecisionPlan calculation.
   */
  protected evaluate(
    text: string,
    history: Message[] = [],
    contact?: Contact,
    prediction?: unknown
  ): LayaDecisionMatrix {
    const startedAt = performance.now();
    const clean = text.trim();
    const lower = clean.toLowerCase();
    const now = new Date();
    const currentHour = now.getUTCHours();

    // Calculate time gap since last message
    let gapHours = 0;
    if (history.length > 0) {
      const lastMsg = history[history.length - 1];
      const diffMs = now.getTime() - new Date(lastMsg.timestamp).getTime();
      gapHours = diffMs / (1000 * 60 * 60);
    }

    // Inspect multi-turn history (last 10 - 30 messages)
    const historySlice = history.slice(-30);
    const historyTexts = historySlice.map((m) => m.text.toLowerCase());

    const hasRecentSeriousDistress = historyTexts.some((t) =>
      /\b(genuinely can't do this|can't do this anymore|can't take this|giving up|want to die|suicidal|panic attack|hate my life|breaking down|breakdown|passed away|in the hospital|icu|emergency room)\b/i.test(t)
    );

    const hasRecentPlayfulContext = historyTexts.some((t) =>
      /\b(lmao|lol|haha|hahaha|lmfao|rofl|💀|😂|stoppp|bro)\b/i.test(t)
    );

    // Recent sender patterns
    const recentSentByMe = history.filter((m) => m.sender === 'me').slice(-3);
    const userConsecutiveQuestions = recentSentByMe.filter((m) => m.text.includes('?')).length;

    // Disambiguate "dead serious" / genuine crisis vs slang hyperbole ("I'm dead 💀")
    const isDeadSerious = /\b(im dead serious|i'm dead serious|dead serious|deadass serious)\b/i.test(clean);

    // --- TOPIC & PRAGMATIC SUBTEXT EXTRACTION ---
    const detectedTopic = this.extractTopic(clean, history);

    // Trailing period tension: Short text ending with a period (especially cold/passive-aggressive tokens)
    const cleanNoPeriod = clean.replace(/\.+$/, '').trim();
    const hasTrailingPeriodTension =
      clean.endsWith('.') &&
      clean.length <= 25 &&
      clean.split(/\s+/).length <= 4 &&
      /^(k|ok|okay|fine|whatever|sure|cool|nice|have fun|do what you want|if you say so|right|got it|sounds good)$/i.test(cleanNoPeriod);

    const hasLetterElongation = /(.)\1{2,}/.test(clean);
    const hasAllCapsBurst = /\b[A-Z]{3,}\b/.test(clean);

    // Consecutive incoming count
    let consecutiveIncomingCount = 0;
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].sender === 'them') consecutiveIncomingCount++;
      else break;
    }
    consecutiveIncomingCount += 1;

    // Unanswered questions tracking
    const lastUserMsg = [...history].reverse().find((m) => m.sender === 'me');
    const unansweredQuestions = !!lastUserMsg && lastUserMsg.text.includes('?') && !/[0-9]|yes|no|yeah|nah|definitely|prob|probably|sure/i.test(lower);

    // Energy ratio (my recent words vs their recent words)
    const recent5 = history.slice(-5);
    const myWords = recent5.filter((m) => m.sender === 'me').reduce((sum, m) => sum + m.text.split(/\s+/).length, 0);
    const theirWords = recent5.filter((m) => m.sender === 'them').reduce((sum, m) => sum + m.text.split(/\s+/).length, 0) + clean.split(/\s+/).length;
    const energyRatio = theirWords > 0 ? parseFloat((myWords / theirWords).toFixed(2)) : 1.0;

    // Length drop detection (e.g. was sending 10+ words, now suddenly 1-2 words)
    const previousTheirMsgs = history.filter((m) => m.sender === 'them').slice(-3);
    const hadLongPrior = previousTheirMsgs.some((m) => m.text.split(/\s+/).length >= 10);
    const suddenLengthDrop = hadLongPrior && clean.split(/\s+/).length <= 2;

    type SubtextType =
      | 'none'
      | 'passive_aggressive_withdrawal'
      | 'seeking_reassurance'
      | 'playful_challenge'
      | 'tea_spill'
      | 'soft_deflection'
      | 'concrete_rescheduling';

    let subtext: SubtextType = 'none';

    if (
      hasTrailingPeriodTension ||
      (suddenLengthDrop && /^(k|ok|fine|whatever|sure|cool|nice)\.?$/i.test(clean)) ||
      /\b(do what you want|have fun then|if you say so|whatever you think)\b/i.test(lower)
    ) {
      subtext = 'passive_aggressive_withdrawal';
    } else if (
      /\b(i look so bad|im so ugly|im annoying you|you probably hate me|im the worst|do you hate me|am i annoying|you probably think im weird)\b/i.test(lower)
    ) {
      subtext = 'seeking_reassurance';
    } else if (
      /\b(bet you say that to|say that to all|prove it|make me|oh really\??|big talk|show me|talk is cheap|you think you can handle|challenge accepted)\b/i.test(lower)
    ) {
      subtext = 'playful_challenge';
    } else if (
      /\b(wait\b|bro listen|you won't believe|guess what|omg guess what|i have tea|spill the tea|listen to this)\b/i.test(lower) ||
      (hasAllCapsBurst && /\b(WAIT|LISTEN|GUESS)\b/.test(clean))
    ) {
      subtext = 'tea_spill';
    } else if (
      /\b(busy (tonight|today|right now)|can't make it|rain check).*\b(how about|can we do|free on|what about|tomorrow|thursday|friday|saturday|sunday)\b/i.test(lower) ||
      (/\b(busy|can't)\b/i.test(lower) && /\b(instead|next week|tomorrow|later this week)\b/i.test(lower))
    ) {
      subtext = 'concrete_rescheduling';
    } else if (
      /\b(idk maybe|maybe sometime|we'll see|busy with stuff|a lot going on|sometime soon maybe)\b/i.test(lower)
    ) {
      subtext = 'soft_deflection';
    }

    // --- PRIMITIVE 3: Noul (Boolean Probabilities) ---
    // A. isSlangOrHyperbole
    const slangHyperbolePatterns = [
      /\b(im dead(?! serious)|i'm dead(?! serious)|im dyin|i'm dyin|crying 😭|screaming|im weak|i cannot|stoppp|stop it 💀|bruh 💀|lmao 💀)\b/i,
      /💀|😭{2,}|😂{3,}/,
    ];
    const rawSlangMatch = slangHyperbolePatterns.some((p) => p.test(clean));
    const isSlang = rawSlangMatch && !isDeadSerious && (!hasRecentSeriousDistress || hasRecentPlayfulContext);

    const isSlangOrHyperbole: LayaNoulAnswer = {
      noul: isSlang ? 0.98 : 0.05,
      verdict: isSlang,
      confidence: 0.95,
    };

    // B. isExplicit18Plus
    const explicitPatterns = [
      /\b(come over to my bed|in my bed|what are you wearing|take off|naked|touch me|kiss your|want you so bad|miss your body|stay the night|hook up with me)\b/i,
      /\b(so horny|sexy as hell|body looks insane|undress|spank|choke|hard right now|wet right now)\b/i,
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
    } else if (
      (isDeadSerious && (hasRecentSeriousDistress || /genuinely|anymore|can't/i.test(clean))) ||
      /\b(can't do this anymore|died|passed away|in the hospital|icu|emergency room|ambulance|panic attack|cant breathe|suicidal|end it all)\b/i.test(lower)
    ) {
      seriousnessIdx = 4; // acute_crisis / critical
    } else if (isDeadSerious || hasRecentSeriousDistress || /\b(lost my job|fired|crying all day|depressed|broken heart|heartbroken|worst day of my life)\b/i.test(lower)) {
      seriousnessIdx = 3; // genuinely_upset / high
    } else if (subtext === 'passive_aggressive_withdrawal' || /\b(ugh|exhausted|tired|work sucked|so busy|traffic was awful|annoying)\b/i.test(lower)) {
      seriousnessIdx = 2; // mildly_venting / medium
    }

    const emotionalSeriousness: LayaScoreAnswer = {
      score: seriousnessIdx / 4,
      levelLabel: seriousnessCriteria[seriousnessIdx],
      confidence: 0.94,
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
    } else if (contact?.tone?.flirtiness && contact.tone.flirtiness > 50) {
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
    const wordCount = clean.split(/\s+/).length;
    if (wordCount <= 1 && /^(k|kk|lol|ok|okay|cool|nice|hmm|hmmm|yeah|yep|nah)$/i.test(cleanNoPeriod)) {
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

    // Disambiguation hierarchy factoring subtext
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
    } else if (/\b((?:you|u) up\??|cant sleep|still awake|late night|cant fall asleep)\b/i.test(lower) ||
      ((currentHour >= 23 || currentHour <= 4) && gapHours < 48 && history.length > 1 && /^(hey|yo|hi)\??$/i.test(lower))) {
      dominantIntent = 'late_night_check_in';
    } else if (/\b(hey stranger|stranger|long time|you alive)\b/i.test(lower) || (gapHours >= 48 && /^(hey|hi|hello|yo|sup)(\s+stranger|\s+there)?$/i.test(lower))) {
      dominantIntent = 'conversation_restart';
    } else if (/^(hey|hi|hello|yo|mornin|gm|good morning|sup)(\s+there)?$/i.test(lower)) {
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

    // The Python service provides the learned intent and situation choices. The
    // calibrated engine still computes contextual signals and the delivery plan.
    const routed = asRecord(prediction);
    const remoteRouting = readLayaRouting(routed?.routing);
    const remoteIntent = readChoice(routed?.intent, intentProbs);
    const remoteSituation = readChoice(routed?.situation, situationProbs);
    const remote = routed?.fallback !== true &&
      remoteRouting?.engine === 'laya-neural-router' && remoteIntent && remoteSituation &&
      dominantIntent !== 'serious_distress' && !isExplicit18Plus.verdict &&
      remoteIntent.choice !== 'explicit_spicy_18plus' &&
      remoteSituation.choice !== 'spicy_18plus_intimate'
      ? { routing: remoteRouting, intent: remoteIntent, situation: remoteSituation }
      : undefined;

    if (remote) {
      dominantIntent = remote.intent.choice;
    }

    intentProbs[dominantIntent] = 0.85;
    const intentTotal = Object.values(intentProbs).reduce((a, b) => a + b, 0);
    for (const k of Object.keys(intentProbs) as MessageIntent[]) {
      intentProbs[k] = parseFloat((intentProbs[k] / intentTotal).toFixed(4));
    }

    const intentChoice: LayaChoiceAnswer<MessageIntent> = remote?.intent ?? {
      choice: dominantIntent,
      confidence: 0.92,
      probabilities: intentProbs,
    };

    let dominantSituation: ConversationSituation = 'casual_catchup';
    if (remote) {
      dominantSituation = remote.situation.choice;
    } else if (dominantIntent === 'serious_distress' || subtext === 'seeking_reassurance') {
      dominantSituation = 'deep_emotional_moment';
    } else if (subtext === 'passive_aggressive_withdrawal') {
      dominantSituation = 'conflict_tension';
    } else if (dominantIntent === 'explicit_spicy_18plus') {
      dominantSituation = 'spicy_18plus_intimate';
    } else if (dominantIntent === 'late_night_check_in') {
      dominantSituation = 'late_night_intimate';
    } else if (gapHours >= 48 || dominantIntent === 'conversation_restart') {
      dominantSituation = 'restart_after_silence';
    } else if (history.length <= 1) {
      dominantSituation = 'cold_open';
    } else if (subtext === 'soft_deflection' || effortIdx === 0) {
      dominantSituation = 'stalling_dry_spell';
    } else if (subtext === 'playful_challenge' || subtext === 'tea_spill' || (wordCount > 3 && history.length >= 4)) {
      dominantSituation = 'high_momentum_banter';
    } else if (spiceIdx >= 2) {
      dominantSituation = 'escalating_chemistry';
    }

    situationProbs[dominantSituation] = 0.82;
    const sitTotal = Object.values(situationProbs).reduce((a, b) => a + b, 0);
    for (const k of Object.keys(situationProbs) as ConversationSituation[]) {
      situationProbs[k] = parseFloat((situationProbs[k] / sitTotal).toFixed(4));
    }

    const situationChoice: LayaChoiceAnswer<ConversationSituation> = remote?.situation ?? {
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
    } else if (subtext === 'concrete_rescheduling') {
      dominantStrategy = 'direct_response';
    } else if (subtext === 'soft_deflection') {
      dominantStrategy = 'short_acknowledgment';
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

    // --- STRUCTURED DECISION PLAN (4D Architecture & 6-Weight Scoring Model) ---
    const intentPart = intentChoice.confidence * 100 * 0.25;
    const contextPart = situationChoice.confidence * 100 * 0.25;

    const relIntel = contact?.personality?.relationshipIntel;
    const familiarity = relIntel?.familiarity ?? (contact?.currentRelationship === 'crush' || contact?.currentRelationship === 'dating' ? 8 : contact?.currentRelationship === 'close_friend' ? 9 : 6);
    const relPart = (familiarity / 10) * 100 * 0.20;

    const isDistress = dominantIntent === 'serious_distress' || seriousnessIdx >= 3;
    const emotionalPart = (isDistress ? 0.95 : (1 - emotionalSeriousness.score * 0.25)) * 100 * 0.15;

    const personalityIntensity = contact?.personality?.intensity ?? 80;
    const personalityPart = personalityIntensity * 0.10;

    const historicalPart = 90 * 0.05;

    const weightedScore = parseFloat(
      ((intentPart + contextPart + relPart + emotionalPart + personalityPart + historicalPart) / 100).toFixed(4)
    );

    const seriousness: 'low' | 'medium' | 'high' | 'critical' =
      seriousnessIdx >= 4 ? 'critical' :
      seriousnessIdx === 3 ? 'high' :
      seriousnessIdx === 2 ? 'medium' : 'low';

    const humorAppropriate = seriousness !== 'critical' && seriousness !== 'high' && dominantIntent !== 'serious_distress';
    const sarcasmTolerance = relIntel?.sarcasmTolerance ?? 7;
    const sarcasmAppropriate = humorAppropriate && sarcasmTolerance >= 3 && subtext !== 'passive_aggressive_withdrawal';
    const flirtingAppropriate = (relIntel?.flirtingPermission ?? true) &&
      (contact?.tone?.flirtiness ?? 50) >= 30 &&
      humorAppropriate;

    let conversationStage: 'cold_open' | 'active' | 'restarting' | 'deepening' | 'closing' = 'active';
    if (dominantSituation === 'cold_open' || history.length <= 1) {
      conversationStage = 'cold_open';
    } else if (dominantSituation === 'restart_after_silence' || dominantIntent === 'conversation_restart') {
      conversationStage = 'restarting';
    } else if (dominantIntent === 'closing') {
      conversationStage = 'closing';
    } else if (
      dominantSituation === 'deep_emotional_moment' ||
      dominantSituation === 'escalating_chemistry' ||
      dominantSituation === 'late_night_intimate' ||
      dominantSituation === 'spicy_18plus_intimate'
    ) {
      conversationStage = 'deepening';
    }

    // Conversational trajectory
    type TrajectoryType = 'escalating' | 'deepening' | 'banter_loop' | 'cooling_down' | 'stalling' | 'recovering';
    let trajectory: TrajectoryType = 'banter_loop';
    if (subtext === 'passive_aggressive_withdrawal' || subtext === 'soft_deflection') {
      trajectory = 'cooling_down';
    } else if (dominantIntent === 'serious_distress' || seriousnessIdx >= 3 || subtext === 'seeking_reassurance') {
      trajectory = 'deepening';
    } else if (spiceIdx >= 2 || hasLetterElongation || consecutiveIncomingCount >= 3) {
      trajectory = 'escalating';
    } else if (effortIdx === 0 && gapHours > 12) {
      trajectory = 'stalling';
    } else if (gapHours >= 48 || dominantIntent === 'conversation_restart') {
      trajectory = 'recovering';
    }

    // Push-pull dynamic
    type PushPullType = 'pull_warmth' | 'push_disqualify' | 'balanced' | 'hold_frame';
    let pushPullDynamic: PushPullType = 'balanced';
    if (subtext === 'playful_challenge' || subtext === 'passive_aggressive_withdrawal') {
      pushPullDynamic = 'hold_frame';
    } else if (subtext === 'seeking_reassurance' || dominantIntent === 'serious_distress') {
      pushPullDynamic = 'pull_warmth';
    } else if (dominantIntent === 'flirty_tease' || dominantIntent === 'roast_banter') {
      pushPullDynamic = 'push_disqualify';
    }

    // Temporary conversational mood detection
    let detectedMood: TemporaryMood = contact?.personality?.currentMood || 'neutral';
    if (!contact?.personality?.currentMood || contact.personality.contextualOverrides?.autoMoodDetection !== false) {
      if (seriousness === 'critical' || dominantIntent === 'serious_distress') {
        detectedMood = 'sad';
      } else if (seriousness === 'high') {
        detectedMood = 'anxious';
      } else if (subtext === 'passive_aggressive_withdrawal') {
        detectedMood = 'annoyed';
      } else if (dominantIntent === 'humor_hyperbole') {
        detectedMood = 'playful';
      } else if (dominantIntent === 'venting_casual') {
        detectedMood = 'frustrated';
      } else if (dominantIntent === 'late_night_check_in') {
        detectedMood = 'tired';
      } else if (dominantIntent === 'explicit_spicy_18plus' || dominantSituation === 'spicy_18plus_intimate') {
        detectedMood = 'affectionate';
      } else if (dominantIntent === 'roast_banter' || dominantIntent === 'playful_accusation') {
        detectedMood = 'sarcastic';
      } else if (dominantIntent === 'dry_low_effort') {
        detectedMood = 'uninterested';
      } else if (dominantIntent === 'compliment') {
        detectedMood = 'happy';
      } else if (dominantIntent === 'making_plans' || subtext === 'tea_spill') {
        detectedMood = 'excited';
      }
    }

    // Contextual Overrides
    let temporaryOverride: string | undefined = undefined;
    const overrides = contact?.personality?.contextualOverrides;
    const sitStr = dominantSituation as string;
    if (seriousness === 'critical' || seriousness === 'high' || dominantIntent === 'serious_distress') {
      temporaryOverride = overrides?.seriousConversations || 'supportive';
    } else if (sitStr === 'conflict_tension' || subtext === 'passive_aggressive_withdrawal') {
      temporaryOverride = overrides?.arguments || 'calm_direct';
    } else if (/\b(game|gaming|minecraft|pvp|clutch|match|ranked)\b/i.test(clean)) {
      temporaryOverride = overrides?.gamingConversations || 'blood_god';
    }

    const requiresApproval =
      seriousness === 'critical' ||
      dominantIntent === 'serious_distress' ||
      contact?.automationMode === 'manual_review' ||
      contact?.automationMode === 'strictly_manual';

    const secondaryIntents = (Object.keys(intentChoice.probabilities) as MessageIntent[])
      .filter((k) => k !== dominantIntent)
      .sort((a, b) => (intentChoice.probabilities[b] || 0) - (intentChoice.probabilities[a] || 0))
      .slice(0, 3);

    const stratStr = dominantStrategy as string;
    let preferredEmoji: 'none' | 'rare' | 'moderate' | 'expressive' = 'moderate';
    if (contact?.tone?.emojiUsage === 'none') {
      preferredEmoji = 'none';
    } else if (contact?.tone?.emojiUsage === 'low') {
      preferredEmoji = 'rare';
    } else if (contact?.tone?.emojiUsage === 'expressive') {
      preferredEmoji = 'expressive';
    } else if (dominantIntent === 'humor_hyperbole') {
      preferredEmoji = 'expressive';
    } else if (dominantIntent === 'dry_low_effort') {
      preferredEmoji = 'none';
    }

    const structuredPlan: StructuredDecisionPlan = {
      intent: {
        primary: dominantIntent,
        secondary: secondaryIntents,
        confidence: intentChoice.confidence,
      },
      context: {
        situation: dominantSituation,
        conversation_stage: conversationStage,
        humor_appropriate: humorAppropriate,
        sarcasm_appropriate: sarcasmAppropriate,
        flirting_appropriate: flirtingAppropriate,
        seriousness,
        detected_mood: detectedMood,
        detectedSubtext: subtext,
        conversationalTrajectory: trajectory,
        energyRatio,
        extractedTopic: detectedTopic,
        unansweredQuestions,
      },
      relationship: {
        type: contact?.currentRelationship || 'talking_stage',
        familiarity,
      },
      personality: {
        base_mode: contact?.personality?.primaryPersonality || 'casual',
        traits: (contact?.personality?.traits as string[]) || [],
        temporary_override: temporaryOverride,
        active_mood: detectedMood,
      },
      response_strategy: {
        type: dominantStrategy,
        length: contact?.tone?.messageLength || (stratStr === 'short_acknowledgment' ? 'short' : dominantIntent === 'storytelling' ? 'detailed' : 'medium'),
        emoji_usage: preferredEmoji,
        pushPullDynamic,
      },
      delivery: {
        requires_approval: requiresApproval,
        confidence_threshold_met: weightedScore >= 0.65,
        weighted_score: weightedScore,
      },
    };

    return {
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
      structuredPlan,
      routing: remote?.routing ?? {
        engine: 'laya-contextual-calibrated',
        model: 'laya-heuristic-v2.0',
        latencyMs: Math.round(performance.now() - startedAt),
      },
    };
  }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function isProbability(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && value <= 1;
}

function readLayaRouting(value: unknown): LayaDecisionMatrix['routing'] | undefined {
  const routing = asRecord(value);
  if (
    routing &&
    (routing.engine === 'laya-neural-router' || routing.engine === 'laya-contextual-calibrated') &&
    typeof routing.model === 'string' && routing.model.length > 0 &&
    typeof routing.latencyMs === 'number' && Number.isFinite(routing.latencyMs) && routing.latencyMs >= 0
  ) {
    return { engine: routing.engine, model: routing.model, latencyMs: routing.latencyMs };
  }
}

function readChoice<T extends string>(value: unknown, labels: Record<T, number>): LayaChoiceAnswer<T> | undefined {
  const answer = asRecord(value);
  const probabilities = asRecord(answer?.probabilities);
  if (!answer || !probabilities || typeof answer.choice !== 'string' ||
      !Object.hasOwn(labels, answer.choice) || !isProbability(answer.confidence) ||
      !isProbability(probabilities[answer.choice])) {
    return undefined;
  }

  const entries = Object.keys(labels).map((label) => [label, probabilities[label] ?? 0] as const);
  if (!entries.every(([, probability]) => isProbability(probability))) {
    return undefined;
  }

  return {
    choice: answer.choice as T,
    confidence: answer.confidence,
    probabilities: Object.fromEntries(entries) as Record<T, number>,
  };
}

export function isLayaDecisionMatrix(value: unknown): value is LayaDecisionMatrix {
  const matrix = asRecord(value);
  if (!matrix || !readLayaRouting(matrix.routing)) return false;

  return [matrix.intent, matrix.situation, matrix.recommendedStrategy].every((value) => {
    const answer = asRecord(value);
    return !!answer && typeof answer.choice === 'string' && isProbability(answer.confidence) &&
      isProbability(asRecord(answer.probabilities)?.[answer.choice]);
  }) && [matrix.emotionalSeriousness, matrix.intimacyAndSpiceLevel, matrix.effortAndEngagement].every((value) => {
    const answer = asRecord(value);
    return !!answer && isProbability(answer.score) && isProbability(answer.confidence) &&
      typeof answer.levelLabel === 'string' && Array.isArray(answer.criteria);
  }) && [matrix.isSlangOrHyperbole, matrix.needsQuestionHook, matrix.isExplicit18Plus].every((value) => {
    const answer = asRecord(value);
    return !!answer && isProbability(answer.noul) && typeof answer.verdict === 'boolean' &&
      isProbability(answer.confidence);
  });
}
