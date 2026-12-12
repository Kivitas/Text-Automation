import {
  Contact,
  ContactPersonalityConfig,
  LayaDecisionMatrix,
  Message,
  PersonalityPreset,
  ResponseStrategy,
  SuggestionOption,
} from '../types';
import { personalityLibrary } from './library';

export interface SemanticCheckResult {
  isRepetitive: boolean;
  similarityScore: number;
  matchedWith?: string;
}

export class DiversityEngine {
  /**
   * Serious Emotional Context Detector.
   * Catches genuine distress, grief, panic attacks, depression, hospitalizations, or loss.
   */
  public detectSeriousEmotionalContext(text: string, history: Message[] = []): { isSerious: boolean; reason?: string } {
    const lower = text.toLowerCase();

    // Guard: Slang hyperbole phrases are NOT serious distress unless paired with "dead serious"
    const isDeadSerious = /\b(im dead serious|i'm dead serious|dead serious)\b/i.test(text);
    const slangLaughter = /\b(im dead(?! serious)|i'm dead(?! serious)|i am dead|crying 😭|screaming|im weak|i cannot|stoppp|stop it 💀)\b/i;

    const historyTexts = history.slice(-15).map((m) => m.text.toLowerCase());
    const hasPriorDistress = historyTexts.some((t) =>
      /\b(genuinely can't do this|can't do this anymore|giving up|want to die|suicidal|panic attack|hate my life|breakdown)\b/i.test(t)
    );

    if (isDeadSerious && hasPriorDistress) {
      return { isSerious: true, reason: 'Escalated multi-turn crisis' };
    }

    if (!isDeadSerious && (slangLaughter.test(text) || (text.includes('💀') && !text.includes('passed away')))) {
      return { isSerious: false };
    }

    const emergencyPatterns: Array<{ pattern: RegExp; reason: string }> = [
      { pattern: /\b(passed away|died|funeral|in the hospital|icu|emergency room|ambulance|serious accident)\b/i, reason: 'Grief or medical emergency' },
      { pattern: /\b(having a panic attack|can't breathe|panic attack|breakdown|crying uncontrollably|crying right now)\b/i, reason: 'Acute emotional distress' },
      { pattern: /\b(depressed|hate myself|want to end it|feel worthless|no point anymore|hurting myself|can't do this anymore)\b/i, reason: 'Mental health crisis' },
      { pattern: /\b(lost my job|fired today|evicted|got robbed|car broke down)\b/i, reason: 'Severe life stressor' },
      { pattern: /\b(dog died|cat died|pet passed away|put my dog down|put my cat down)\b/i, reason: 'Pet loss' },
    ];

    for (const ep of emergencyPatterns) {
      if (ep.pattern.test(lower)) {
        return { isSerious: true, reason: ep.reason };
      }
    }

    return { isSerious: false };
  }

  /**
   * Computes semantic similarity (0.0 - 1.0) between two messages.
   * Uses token Jaccard similarity + n-gram overlap + prefix match penalties.
   */
  public computeSemanticSimilarity(textA: string, textB: string): number {
    const cleanA = this.normalize(textA);
    const cleanB = this.normalize(textB);

    if (!cleanA || !cleanB) return 0;
    if (cleanA === cleanB) return 1.0;

    const wordsA = cleanA.split(/\s+/).filter(Boolean);
    const wordsB = cleanB.split(/\s+/).filter(Boolean);

    // 1. Word Jaccard Similarity
    const setA = new Set(wordsA);
    const setB = new Set(wordsB);
    let intersection = 0;
    for (const w of setA) {
      if (setB.has(w)) intersection++;
    }
    const union = new Set([...setA, ...setB]).size;
    const jaccard = union > 0 ? intersection / union : 0;

    // 2. Bigram Character Overlap
    const bigramsA = this.getBigrams(cleanA);
    const bigramsB = this.getBigrams(cleanB);
    let bigramMatches = 0;
    for (const bg of bigramsA) {
      if (bigramsB.has(bg)) bigramMatches++;
    }
    const bigramUnion = new Set([...bigramsA, ...bigramsB]).size;
    const bigramScore = bigramUnion > 0 ? bigramMatches / bigramUnion : 0;

    // 3. Opening Word Match Penalty (e.g. "Currently doing..." vs "Currently sitting...")
    const firstTwoA = wordsA.slice(0, 2).join(' ');
    const firstTwoB = wordsB.slice(0, 2).join(' ');
    const prefixPenalty = firstTwoA && firstTwoA === firstTwoB ? 0.25 : 0;

    const combinedScore = jaccard * 0.5 + bigramScore * 0.35 + prefixPenalty;
    return Math.min(1.0, combinedScore);
  }

  /**
   * Checks whether a candidate reply is semantically repetitive against recent history or existing batch.
   */
  public isRepetitive(
    candidate: string,
    recentHistory: string[],
    threshold = 0.55
  ): SemanticCheckResult {
    let maxSim = 0;
    let matched: string | undefined;

    for (const past of recentHistory) {
      const sim = this.computeSemanticSimilarity(candidate, past);
      if (sim > maxSim) {
        maxSim = sim;
        matched = past;
      }
      if (sim >= threshold) {
        return { isRepetitive: true, similarityScore: sim, matchedWith: past };
      }
    }

    return { isRepetitive: false, similarityScore: maxSim, matchedWith: matched };
  }

  /**
   * Selects 3 complementary strategies based on primary preset, secondary preset, and serious context.
   */
  public selectStrategyTrio(
    primary: PersonalityPreset,
    secondary?: PersonalityPreset,
    isSerious = false,
    subtext?: string
  ): ResponseStrategy[] {
    if (isSerious) {
      return ['supportive_response', 'casual_response', 'topic_continuation'];
    }

    if (subtext === 'passive_aggressive_withdrawal') {
      return ['unexpected_observation', 'casual_response', 'direct_response'];
    }
    if (subtext === 'playful_challenge') {
      return ['clever_comeback', 'playful_teasing', 'unexpected_observation'];
    }
    if (subtext === 'seeking_reassurance') {
      return ['supportive_response', 'casual_response', 'playful_teasing'];
    }
    if (subtext === 'tea_spill') {
      return ['follow_up_question', 'exaggerated_reaction', 'dramatic_response'];
    }

    const primaryPool = primary.preferredStrategies || ['playful_teasing', 'casual_response'];
    const secondaryPool = secondary?.preferredStrategies || ['unexpected_observation', 'clever_comeback'];

    const strategyPool = Array.from(new Set([...primaryPool, ...secondaryPool]));
    const shuffled = [...strategyPool].sort(() => Math.random() - 0.5);
    return [
      shuffled[0] || 'playful_teasing',
      shuffled[1] || 'unexpected_observation',
      shuffled[2] || 'clever_comeback',
    ];
  }

  /**
   * Dynamic non-repetitive generation composer.
   * Generates varied candidates, filters duplicates against recent history, and respects contact boundaries.
   */
  public generateDiverseResponses(
    incomingText: string,
    contact: Contact,
    recentOutgoing: string[],
    customPresets: PersonalityPreset[] = [],
    layaDecision?: LayaDecisionMatrix
  ): SuggestionOption[] {
    const personality = contact.personality || {
      primaryPersonality: 'crush',
      blendWeight: 75,
      intensity: 80,
      customInstructions: '',
      nicknames: [],
      insideJokes: [],
      boundaries: [],
      allowExplicit18Plus: false,
    };

    // Apply contextual override if determined by Laya (e.g. serious conversation temporarily overrides blood_god to supportive)
    const effectiveBaseMode = layaDecision?.structuredPlan?.personality.temporary_override || personality.primaryPersonality;

    const primaryPreset =
      personalityLibrary.getPresetById(effectiveBaseMode, customPresets) ||
      personalityLibrary.getPresetById('casual')!;

    const secondaryPreset = personality.secondaryPersonality
      ? personalityLibrary.getPresetById(personality.secondaryPersonality, customPresets) || undefined
      : undefined;

    const emotionalCheck = this.detectSeriousEmotionalContext(incomingText);
    const isSerious = emotionalCheck.isSerious || layaDecision?.intent.choice === 'serious_distress' || layaDecision?.structuredPlan?.context.seriousness === 'critical';
    const subtext = layaDecision?.pragmaticSignals?.subtext || layaDecision?.structuredPlan?.context.detectedSubtext;

    const strategies = this.selectStrategyTrio(primaryPreset, secondaryPreset, isSerious, subtext);
    const chosenOptions: SuggestionOption[] = [];
    const usedTexts: string[] = [...recentOutgoing];

    for (let i = 0; i < strategies.length; i++) {
      const strategy = strategies[i];
      const candidates = this.buildCandidateVariants(
        incomingText,
        strategy,
        primaryPreset,
        secondaryPreset,
        personality,
        contact,
        isSerious,
        layaDecision
      );

      // Pick the first candidate that passes boundary check and semantic diversity filter
      let selectedText = candidates[0];
      for (const cand of candidates) {
        if (this.violatesBoundaries(cand, personality.boundaries)) {
          continue;
        }

        const repCheck = this.isRepetitive(cand, usedTexts, 0.55);
        if (!repCheck.isRepetitive) {
          selectedText = cand;
          break;
        }
      }

      usedTexts.push(selectedText);

      chosenOptions.push({
        text: selectedText,
        toneLabel: isSerious
          ? 'Supportive & Present'
          : subtext === 'passive_aggressive_withdrawal'
          ? 'De-escalate & Hold Frame'
          : subtext === 'playful_challenge'
          ? 'Banter Challenge'
          : subtext === 'seeking_reassurance'
          ? 'Warm Reassurance'
          : i === 0
          ? `${primaryPreset.name}`
          : i === 1
          ? secondaryPreset ? `${secondaryPreset.name} (Blend)` : 'Clever Twist'
          : 'Spontaneous Hook',
        whyItWorks: isSerious
          ? 'Provides sincere presence and empathy without dismissive humor.'
          : subtext === 'passive_aggressive_withdrawal'
          ? 'Holds frame calmly without groveling or escalating tension.'
          : subtext === 'playful_challenge'
          ? 'Responds to shit-test with confident push-pull dynamics.'
          : subtext === 'seeking_reassurance'
          ? 'Validates without reinforcing self-critical spirals.'
          : `Employs ${strategy.replace(/_/g, ' ')} with ${primaryPreset.name} voice dynamics.`,
        antiDryTactics: isSerious
          ? ['Genuine emotional validation', 'Safe supportive sanctuary']
          : ['Semantic anti-repetition', 'Personality blending', 'Hook & Ping-Pong tension'],
        strategyUsed: strategy,
      });
    }

    return chosenOptions;
  }

  /**
   * Builds candidate phrases for a given strategy, intent, subtext, and personality blend.
   */
  private buildCandidateVariants(
    incoming: string,
    strategy: ResponseStrategy,
    primary: PersonalityPreset,
    secondary: PersonalityPreset | undefined,
    config: ContactPersonalityConfig,
    contact: Contact,
    isSerious: boolean,
    layaDecision?: LayaDecisionMatrix
  ): string[] {
    const firstName = contact.name.split(' ')[0] || contact.name;
    const nickname = config.nicknames.length > 0
      ? config.nicknames[Math.floor(Math.random() * config.nicknames.length)]
      : firstName;
    const joke = config.insideJokes.length > 0
      ? config.insideJokes[Math.floor(Math.random() * config.insideJokes.length)]
      : undefined;

    // 1. Serious emotional distress overrides everything with sincere support
    if (isSerious) {
      return [
        `I am so sorry, ${nickname}. Please know I'm right here with you. Do you want to talk about it?`,
        `Take a slow breath. You don't have to navigate this alone today. What can I do to help?`,
        `I'm listening, no matter what you need right now. Take all the time you need.`,
      ];
    }

    const origId = config.primaryPersonality;
    const isBloodGod = primary.id === 'blood_god' || secondary?.id === 'blood_god' || origId === 'blood_god';
    const isPolitician = primary.id === 'politician' || secondary?.id === 'politician' || origId === 'politician';
    const isGenZ = primary.id === 'gen_z' || secondary?.id === 'gen_z' || origId === 'gen_z';
    const isDepressedHumor = primary.id === 'depressed_humor' || secondary?.id === 'depressed_humor' || config.traits?.includes('depressed_humor') || origId === 'depressed_humor';
    const isNonchalant = primary.id === 'nonchalant' || secondary?.id === 'nonchalant' || config.traits?.includes('nonchalant') || origId === 'nonchalant';
    const isIntrovert = primary.id === 'introvert' || secondary?.id === 'introvert' || origId === 'introvert';
    const isExtrovert = primary.id === 'extrovert' || secondary?.id === 'extrovert' || origId === 'extrovert';
    const isEq = primary.id === 'emotionally_intelligent' || secondary?.id === 'emotionally_intelligent' || config.traits?.includes('empathetic') || origId === 'emotionally_intelligent';
    const isPlayfulBrat = primary.id === 'playful_brat' || secondary?.id === 'playful_brat' || origId === 'playful_brat';
    const isFlirtMaster = primary.id === 'flirt_master' || secondary?.id === 'flirt_master' || origId === 'flirt_master';

    const isMom = primary.id === 'mom' || secondary?.id === 'mom' || origId === 'mom';
    const isDad = primary.id === 'dad' || secondary?.id === 'dad' || origId === 'dad';
    const isSibling = primary.id === 'sibling' || secondary?.id === 'sibling' || origId === 'sibling';
    const isHomies = primary.id === 'homies' || secondary?.id === 'homies' || origId === 'homies';
    const isCrush = primary.id === 'crush' || secondary?.id === 'crush' || origId === 'crush';
    const isBsf = primary.id === 'bsf' || secondary?.id === 'bsf' || origId === 'bsf';
    const isSpicy = primary.id === 'spicy_18plus' || secondary?.id === 'spicy_18plus' || config.allowExplicit18Plus || origId === 'spicy_18plus';

    const lowerIn = incoming.toLowerCase().trim();
    const intent = layaDecision?.intent.choice;
    const subtext = layaDecision?.pragmaticSignals?.subtext || layaDecision?.structuredPlan?.context.detectedSubtext;
    const topic = layaDecision?.pragmaticSignals?.detectedTopic || layaDecision?.structuredPlan?.context.extractedTopic;

    // --- SUBTEXT 1: Passive-Aggressive Withdrawal ("k.", "fine.", "whatever.", "do what you want") ---
    if (subtext === 'passive_aggressive_withdrawal') {
      if (isBloodGod) {
        return [
          'A full stop period on a one-word text? A declaration of war if I have ever seen one. What is on your mind?',
          'The hostile silent treatment. Sun Tzu once wrote: "In peace prepare for war, in war prepare for peace." What caused this administrative breakdown?',
          'The diplomatic channels have frozen over. State your terms for a ceasefire immediately.',
        ];
      }
      if (isPolitician) {
        return [
          'I sense some friction in this bilateral relationship. I am convening an emergency diplomatic summit to address this grievance.',
          'That period carried significant executive weight. I welcome a full debriefing on what went wrong.',
          'The administration detects a chilling effect. Let us table all minor disputes and speak candidly.',
        ];
      }
      if (isCrush || isFlirtMaster) {
        return [
          `That period at the end was loud... are you mad at me or just testing my patience? 😉`,
          `Cold response... what did I do to lose my favorite person privileges today?`,
          `Careful, the icy treatment only makes me want to tease you more 😏 what is going on?`,
        ];
      }
      if (isEq) {
        return [
          `That sounds like you might be feeling frustrated or let down. I am right here if you want to talk through it, no pressure.`,
          `I can tell you are not fully okay with this. What can we do to make it right?`,
          `I hear the tension in that. If you need some space that is okay, but I am here whenever you are ready.`,
        ];
      }
      if (isBsf || isHomies) {
        return [
          `The period at the end of that text was personal 💀 what is wrong spill right now`,
          `Okay the passive aggressive energy is loud. Did I do something or are we mad at someone else?`,
          `Bro hit me with the full stop. Who hurt you today 😭`,
        ];
      }
      if (isDad) {
        return [
          `Everything okay kiddo? That sounded pretty short.`,
          `Checking in. Let me know if you need to talk about anything.`,
          `Sounds like you had a rough day. Let me know if you need a hand with anything.`,
        ];
      }
      if (isSibling) {
        return [
          `Did your keyboard break or are you practicing being dramatically offended?`,
          `Oh no, someone is in a mood. Want me to play a tiny violin for you?`,
          `Not the full stop period! What did the world do to upset your royal highness?`,
        ];
      }
      if (isGenZ) {
        return [
          `not the full stop period 💀 who hurt you bestie`,
          `the passive aggressiveness is deafening ✨ what happened`,
          `period at the end of the text is crazy 😭 talk to me`,
        ];
      }
      return [
        `That period at the end was loud... are you mad at me or just testing my patience? 😉`,
        `Cold response... what did I do to lose my favorite person privileges today?`,
        `I sense some tension behind that. If something is bothering you, let's talk it out directly.`,
      ];
    }

    // --- SUBTEXT 2: Playful Challenge / Shit-Test ("bet you say that to everyone", "prove it", "make me") ---
    if (subtext === 'playful_challenge') {
      if (isBloodGod) {
        return [
          'Sun Tzu warned against issuing challenges to superior tacticians. You are walking into an ambush.',
          'Prove it? My battle record speaks for itself. You are simply refusing to read the archives.',
          'Make you? Sun Tzu once said: "He will win who knows when to fight and when not to fight." I do not negotiate with rebels.',
        ];
      }
      if (isPolitician) {
        return [
          'I have been vetted by numerous independent committees, and the results remain classified as strictly top tier.',
          'A daring challenge from the opposition. I accept the debate under mutually agreed rules of engagement.',
          'I do not need to prove anything; the independent polls already show overwhelming confidence in my capabilities.',
        ];
      }
      if (isCrush || isFlirtMaster) {
        return [
          `Only to the ones with exceptional taste. Don't let it go to your head 😉`,
          `Prove it? Sounds like an excuse to spend more time with me, but I'll allow it 😏`,
          `Make you? Careful, that sounds like a dare you aren't ready to lose.`,
          `Bold words for someone who took 4 hours to think of a comeback. Let's see if you can back that up in person.`,
        ];
      }
      if (isPlayfulBrat) {
        return [
          `Why would I prove anything to you? You haven't earned the demonstration yet 😉`,
          `Make you? You wish. I don't give away wins for free.`,
          `Bet I do? Keep guessing, the mystery is what keeps you hooked.`,
        ];
      }
      if (isHomies) {
        return [
          `Bro is yapping with zero credentials 💀 bring it on`,
          `Prove it? Watch me. You're getting cooked next round.`,
          `Big talk from someone with a 0% win rate against me.`,
        ];
      }
      if (isGenZ) {
        return [
          `bro thinks they are the main character no way 💀`,
          `big talk from someone who trips over flat carpets fr 😭`,
          `not me being challenged by an amateur ✨ watch this`,
        ];
      }
    }

    // --- SUBTEXT 3: Seeking Reassurance ("i look so bad", "im annoying you", "you probably hate me") ---
    if (subtext === 'seeking_reassurance') {
      if (isBloodGod) {
        return [
          'Self-deprecating propaganda is strictly banned in our empire. You are a valuable general, cease this nonsense.',
          'If I hated you, I would have deployed the potato cannons already. You are acceptable company, stop overthinking.',
          'Hate is an inefficient expenditure of resources. You are doing fine, regroup and stand tall.',
        ];
      }
      if (isCrush || isFlirtMaster) {
        return [
          `If I hated you, you definitely wouldn't be getting my attention 😉 stop overthinking, you're amazing.`,
          `Annoying me? You're actually my favorite distraction today. Don't be so hard on yourself.`,
          `Look bad? Literally impossible on your worst day. Stop looking for reasons to doubt yourself ✨`,
        ];
      }
      if (isEq) {
        return [
          `You're definitely not annoying me at all. We all have days where our inner critic gets loud—you're doing great, truly.`,
          `I promise you're not the worst. Take a breath; I appreciate you and genuinely enjoy talking to you.`,
          `You never have to worry about annoying me. You're allowed to just be yourself here.`,
        ];
      }
      if (isBsf) {
        return [
          `STOP THE SELF HATE RIGHT NOW BEFORE I COME OVER AND HYPE YOU UP PERSONALLY 😤`,
          `If you were annoying I would have roasted you 45 minutes ago. You're fine, stop spiraling!`,
          `Who told you that?? Name and address right now, we are going to war for you.`,
        ];
      }
      if (isMom) {
        return [
          `Don't you dare talk about yourself like that! You are wonderful and I love you so much.`,
          `Sweetheart, you are doing your best and that is more than enough. Give yourself some grace.`,
        ];
      }
    }

    // --- SUBTEXT 4: Tea-Spilling / Drama Momentum ("WAIT", "BRO LISTEN", "guess what") ---
    if (subtext === 'tea_spill') {
      if (isBloodGod) {
        return [
          'Intelligence report incoming? The war council is assembled, deliver the briefing immediately.',
          'A sudden tactical development? Do not leave the kingdom in suspense, explain.',
          'I have paused all agricultural production. What is the emergency?',
        ];
      }
      if (isPolitician) {
        return [
          'A breaking scandal? My press secretary is taking notes, brief the cabinet at once.',
          'The committee is in recess until this information is entered into the record. Proceed.',
        ];
      }
      if (isBsf || isGenZ) {
        return [
          'I AM SEATED. Popcorn in hand. Spill every single detail right now!!',
          'NO WAIT DO NOT LEAVE ME ON CLIFFHANGER WHAT HAPPENED 😭',
          'My jaw is already dropping and you haven’t even told me yet, SPEAK 💀',
        ];
      }
      if (isCrush) {
        return [
          'I just dropped everything I was doing. You have my undivided attention, tell me 😉',
          'Wait what happened?? Do not leave me hanging like this!',
        ];
      }
    }

    // --- TOPIC WEAVING (Contextual callbacks to food, sleep, work, gym, gaming) ---
    if (topic === 'food' || topic === 'coffee') {
      if (isBloodGod) {
        return [
          'Nutritional supplies are critical for maintaining sovereign borders. Are we acquiring tacos or organizing an agricultural expedition?',
          'Farming digital potatoes has taught me one thing: sustenance cannot be neglected. What are we eating?',
          'The kingdom faces starvation. Deploy immediate food reinforcements.',
        ];
      }
      if (isCrush) {
        return [
          'Mentioning food this late sounds like an open invitation. Are you trying to convince me to take you out for food? 😉',
          'Now you have me craving good food too... what is your go-to comfort meal?',
          'If you are getting food without me, I am going to take that personally 😏',
        ];
      }
      if (isMom) {
        return [
          'Make sure you eat something nutritious! Don’t just live on coffee and snacks, okay?',
          'Have a good meal and drink plenty of water! You need your energy.',
        ];
      }
      if (isGenZ) {
        return [
          'not me craving iced matcha and questionable snacks at this hour ✨ please tell me you’re getting food',
          'food is the only thing keeping my dopamine alive today fr 😭',
        ];
      }
    }

    if (topic === 'sleep') {
      if (isBloodGod) {
        return [
          'Sun Tzu once wrote that victory belongs to those who wake up after 2 PM. My tactical sleep schedule is unmatched.',
          'Retreating to quarters? The fortress defenses remain active in your absence.',
          'Sleeping is an administrative inefficiency, but even great generals must power down.',
        ];
      }
      if (isCrush) {
        return [
          'Can’t sleep? That usually happens when someone remarkably charming is on your mind 😏',
          'Late-night thoughts are always the most dangerous. What is keeping you up?',
          'Get some proper rest, or I will have to start sending bedtime reminders 😉',
        ];
      }
      if (isDepressedHumor) {
        return [
          'sleep is a myth invented by capitalism ✨ staring at the ceiling club meets now',
          'my circadian rhythm threw hands with me and won ✨ 3 AM gang',
        ];
      }
      if (isDad) {
        return [
          'Turn the phone off and get some solid rest. Early start tomorrow! 👍',
          'Don’t stay up all night burning the candle at both ends.',
        ];
      }
    }

    if (topic === 'work' || topic === 'study') {
      if (isBloodGod) {
        return [
          'Academic and corporate combat is brutal. We shall deploy strategic procrastination until victory is assured.',
          'Your boss/professor has clearly forgotten who has the tactical upper hand. Stay strong.',
        ];
      }
      if (isPolitician) {
        return [
          'The administrative workload is burdensome, but our deliverables will withstand congressional scrutiny.',
          'A comprehensive review of the project milestones indicates exceptional forward progress.',
        ];
      }
      if (isEq) {
        return [
          'You’ve been grinding so hard today. Make sure you take a real breather and step away from the screen for a bit.',
          'Work can be so draining. Proud of you for pushing through, but don’t forget to recharge.',
        ];
      }
    }

    if (topic === 'gym') {
      if (isBloodGod) {
        return [
          'Physical training for the impending siege. The iron temple approves of this discipline.',
          'Sun Tzu says: "In the midst of chaos, remember to hit your protein targets."',
        ];
      }
      if (isHomies) {
        return [
          'Bro is hitting PRs while I’m rotting in bed 💀 get those gains',
          'Don’t skip leg day bro or you will be walking like a newborn deer tomorrow.',
        ];
      }
      if (isCrush) {
        return [
          'Working out? Show off... make sure you save some energy for later 😉',
          'Impressive dedication! Hope you are not making everyone else at the gym look bad 😏',
        ];
      }
    }

    if (topic === 'gaming') {
      if (isBloodGod) {
        return [
          'Gaming is not a hobby, it is an 8-month geopolitical campaign. Are you prepared to carry or should I prepare the carry?',
          'My enemies have discovered the concept of teamwork in ranked, which is fundamentally unsportsmanlike.',
        ];
      }
      if (isHomies) {
        return [
          'Hop on right now bro, we got a lobby to terrorize.',
          'Bro is locked in the trenches. Invite me right now.',
        ];
      }
    }

    // 2. Explicit 18+ / Spicy messages
    if (intent === 'explicit_spicy_18plus' || /(come over to my bed|what are you wearing|take off|naked|touch me|want you so bad|miss your body)/i.test(lowerIn)) {
      if (isBloodGod) {
        return [
          'A tactical breach of containment. We shall deploy strategic reinforcements to your bed immediately.',
          'An audacious maneuver. Sun Tzu once wrote: "Let your plans be dark as night, and move like a thunderbolt."',
          'A dangerous tactical proposal. Prepare the battlefield, I am en route.',
        ];
      }
      if (isPolitician) {
        return [
          'While I acknowledge the intimate implications of this query, my administration fully endorses rapid executive action.',
          'I am forming a highly classified bipartisan delegation to visit your residence after dark.',
          'The data overwhelmingly supports an immediate personal conference at your quarters.',
        ];
      }
      if (isSpicy) {
        return [
          'Careful what you invite into your bed... I have zero intention of letting you sleep tonight 😏',
          'Tell me more before I lose my self-control and actually show up at your door.',
          'Less than you would like me to wear, but more than you would leave on me.',
        ];
      }
      if (isCrush) {
        return [
          'You talk a very big game over text... let us see if you can handle it in person 😉',
          'Careful now, you are playing with fire and you know exactly what you are doing.',
          'Are you daring me to come over? Because that sounds like a challenge I cannot refuse.',
        ];
      }
    }

    // 3. Humor Hyperbole (e.g. "I'm dead 💀", "im crying 😭", "stoppp 💀")
    if (intent === 'humor_hyperbole' || /(im dead(?! serious)|i'm dead(?! serious)|i am dead|crying 😭|screaming|im weak|i cannot|stoppp|stop it 💀)/i.test(incoming)) {
      if (isBloodGod) {
        return [
          'A fatal casualty on our watch? Unacceptable. Resurrect immediately, the campaign is not over.',
          'Fallen in battle from sheer amusement. Sun Tzu once wrote: "The supreme art of war is to subdue the enemy without fighting."',
          'Our tactical jokes are dealing critical damage. Legends never die, get back up.',
        ];
      }
      if (isPolitician) {
        return [
          'I am dispatching emergency rhetorical first responders to resuscitate you immediately.',
          'I can confirm that the comedic remarks made today were fully approved by the central committee.',
          'A catastrophic loss of composure. We have opened a formal inquiry into why this was so funny.',
        ];
      }
      if (isGenZ) {
        return [
          'no because why did you say that im crying 😭',
          'literally deceased right now bro cooked 💀',
          'crying and throwing up this is way too real 😭',
        ];
      }
      if (isDepressedHumor) {
        return [
          'rip to you, honestly sounds like a peaceful alternative to looking at my inbox ✨',
          'im right behind you, another day another casualty of life ✨',
          'death by laughter? love that for you honestly',
        ];
      }
      if (isHomies) {
        return [
          'Bro fell out of his chair 💀 get back up we got work to do',
          'Nah bro is actually deceased right now 😭',
          'Call the ambulance bro cannot handle basic banter 💀',
        ];
      }
      if (isBsf) {
        return [
          'DO NOT DIE ON ME I NEED SOMEONE TO MAKE BAD DECISIONS WITH 💀',
          'I am framing this message on my wall as proof of my comedic genius 😂',
          'Resurrect right now because the tea is not even finished yet!',
        ];
      }
      if (isCrush) {
        return [
          'RIP to you, but who gave you permission to die in the middle of our conversation? 😏',
          'I refuse to be held legally liable for causing this much amusement 😂',
          'Please resurrect yourself, we have important mischief to discuss ✨',
        ];
      }
    }

    // 4. Playful Accusations ("you're so annoying", "i hate you")
    if (intent === 'playful_accusation' || /(you're annoying|you are annoying|hate you|you're terrible|such a menace)/i.test(lowerIn)) {
      if (isBloodGod) {
        return [
          'Your hatred only fuels the war machine. Sun Tzu said: "In the midst of chaos, there is also opportunity."',
          'Accusations of being a menace are merely unearned compliments. We accept.',
          'Annoying? I believe the historical term is "tactically superior".',
        ];
      }
      if (isPolitician) {
        return [
          'I reject the premise of that accusation, and I submit that our track record speaks for itself.',
          'Now is not the time for finger-pointing, but for coming together as a united coalition.',
          'I regret if any offense was taken, but moving forward my administration remains steadfast.',
        ];
      }
      if (isGenZ) {
        return [
          'not me being blamed for your own questionable life choices ✨',
          'the audacity is actually sending me 💀',
          'bro is projecting so hard right now no cap',
        ];
      }
      if (isDepressedHumor) {
        return [
          'hate is fair, honestly i wouldn’t want to deal with me either ✨',
          'valid honestly, add it to the list of my shortcomings',
          'if it makes you feel better, my existential dread hates me too ✨',
        ];
      }
      if (isHomies) {
        return [
          'Skill issue bro, learn to appreciate greatness 💀',
          'Hate is crazy, admit you would be bored without me.',
          'Bro cannot handle a little friendly roasting.',
        ];
      }
      if (isCrush) {
        return [
          'Admit it, you would be bored to tears without my chaos 😏',
          'Hate is a very strong emotion... sounds like someone is deeply obsessed.',
          'A menace? I prefer the term "character-building experience" for you ✨',
        ];
      }
    }

    // 5. Late Night Check-ins ("you up?", "cant sleep")
    if (intent === 'late_night_check_in' || /(you up\??|cant sleep|still awake)/i.test(lowerIn)) {
      if (isBloodGod) {
        return [
          'Sun Tzu once wrote that victory belongs to those who wake up after 2 PM. My tactical sleep schedule is unmatched.',
          'The night watch never sleeps. What tactical emergency brings you to my gates at 2 AM?',
          'Sleeping is an administrative inefficiency. Why are your defenses down at this hour?',
        ];
      }
      if (isPolitician) {
        return [
          'The Oval Office never truly sleeps. What urgent state matters require our late-night briefing?',
          'I am holding an emergency late-night press conference exclusively for your insomnia.',
          'Now is the time for late-night bipartisanship. What is on the legislative agenda?',
        ];
      }
      if (isDepressedHumor) {
        return [
          'yeah brain decided 2 AM was peak time to replay every embarrassing thing i did in 2018 ✨',
          'still up, staring at the ceiling contemplating why we exist. what’s your excuse',
          'sleep is a concept i haven’t mastered yet. welcome to the midnight club',
        ];
      }
      if (isCrush) {
        return [
          'Wide awake. What thrilling insomnia thoughts are keeping you up right now?',
          'I was about to sleep, but your notification was far more interesting. What is on your mind? 😉',
          'Nothing good happens after 2 AM... which means this conversation is about to get very interesting.',
        ];
      }
      if (isHomies) {
        return [
          'Bro why are you awake at this ungodly hour 💀 hop on or go to sleep',
          'Insomnia hitting hard? Put the phone down bro.',
          'Still up grinding. What is on your mind?',
        ];
      }
    }

    // 6. Status Check / "Wyd" / "What are you doing"
    if (intent === 'status_check' || /(wyd|what are you doing|what r u doing|sup)/i.test(lowerIn)) {
      if (isBloodGod) {
        return [
          'Expanding my empire. Mostly through administrative negligence and farming digital potatoes for 9 months straight.',
          'Strategizing our next military campaign. My enemies have discovered the concept of teamwork, which is highly unfair.',
          'Plotting geopolitical domination while avoiding basic adult chores. Sun Tzu would approve.',
        ];
      }
      if (isPolitician) {
        return [
          'I appreciate you asking. My administration is currently convening a bipartisan panel to optimize today\'s deliverables.',
          'We are conducting an exhaustive review of our daily scheduling framework to maximize stakeholder satisfaction.',
          'Delivering measurable outcomes for the constituents. And by that, I mean sitting at my desk looking busy.',
        ];
      }
      if (isGenZ) {
        return [
          'rotting in bed staring at the ceiling ✨ what is the tea',
          'not me spending my last dollars on iced matcha while doing zero tasks 💀',
          'surviving the day on 2% battery and sheer spite. wyd',
        ];
      }
      if (isDepressedHumor) {
        return [
          'my social battery is at 1% and someone just plugged me into a potato ✨ what about you',
          'another day another questionable life decision. surviving, barely',
          'staring at a screen wondering where my motivation went in 2021 ✨',
        ];
      }
      if (isNonchalant) {
        return [
          'just chilling honestly. what’s up with you',
          'out for a bit, nothing crazy. you?',
          'just got back. what’s good',
        ];
      }
      if (isIntrovert) {
        return [
          'recharging with some quiet time and good music. how was your day?',
          'just taking a peaceful breather away from people. what are you up to?',
          'enjoying some quiet headspace. how are things on your side?',
        ];
      }
      if (isExtrovert) {
        return [
          'YES hello!! Just wrapped up a million things, what are we getting into tonight?!',
          'Bouncing around being productive! Tell me you have something fun planned!!',
          'Honestly just full of energy, what kind of mischief are you up to right now?!',
        ];
      }
      if (isEq) {
        return [
          'Just taking a calm moment to decompress. How has your day treated you so far?',
          'Winding down and reflecting. You seemed a bit busy earlier, how are you feeling?',
          'Taking it slow today. Hope your day hasn\'t been too draining.',
        ];
      }
      if (isMom) {
        return [
          'Just tidying up around here! Have you eaten anything nutritious today?',
          'Taking care of some chores. Make sure you get some proper rest tonight, okay?',
          'Just having some tea. Tell me you had a real lunch today!',
        ];
      }
      if (isDad) {
        return [
          'Mowing the lawn. Let me know if you need any oil checked on the car. 👍',
          'Just finishing up some yard work. Everything good with you?',
        ];
      }
      if (isHomies) {
        return [
          'Locked in right now bro. What chaos are you up to?',
          'Chilling honestly. What is the play for tonight?',
          'Surviving the day. Tell me you did not do something questionable again 💀',
        ];
      }
      if (isBsf) {
        return [
          `LITERALLY nothing, save me from my boredom ${nickname}! What is the tea today?`,
          'Currently rotting in bed contemplating my life choices. Entertain me right now.',
          'Procrastinating every single responsibility. What are we plotting?',
        ];
      }
      if (isCrush) {
        return [
          `Just winding down. Was actually wondering what you were up to over there 😉`,
          `Debating whether I should conquer the day or just get iced coffee. What's your verdict?`,
          `Plotting my next move. What kind of trouble are you causing right now?`,
        ];
      }
    }

    // 7. Context: "I'm bored"
    if (/(im bored|i am bored|so bored|bored)/i.test(lowerIn)) {
      if (isBloodGod) {
        return [
          'A dangerous situation. We must find a way to make this everyone else’s problem. Sun Tzu says boredom precedes invasion.',
          'Boredom is merely the strategic pause before the siege begins. Prepare the potato cannons.',
          'Unacceptable. The kingdom demands a conquest to relieve this stagnation.',
        ];
      }
      if (isPolitician) {
        return [
          'We cannot look at this boredom in a vacuum. I am appointing an exploratory bipartisan committee to assess recreational options.',
          'I hear your frustration, and I am introducing legislation to mandate immediate amusement.',
          'Boredom is a non-partisan issue that requires urgent, bold executive leadership.',
        ];
      }
      if (isDepressedHumor) {
        return [
          'boredom is just existential dread taking a lunch break ✨ embrace the void',
          'might walk into traffic later idk, but for now we rot in boredom',
          'love that for you, my brain does that every 10 minutes ✨',
        ];
      }
      if (isHomies) {
        return [
          'Bro is suffering from zero hobbies 💀 hop on or find a hobby immediately',
          'Skill issue honestly. Go hit the gym or something.',
          'Being bored in the year 2026 is wild bro, there is infinite entertainment.',
        ];
      }
      if (isBsf) {
        return [
          'Then explain to me why we are not hanging out right this second???',
          'Tell me your most unhinged hot take right now, I will grade it.',
          'If you are that bored, spill the tea you promised me last week.',
        ];
      }
      if (isCrush) {
        return [
          'Sounds like an open invitation to entertain you... what do I get in return? 😏',
          'Being bored is a choice, tell me what thrilling mischief we are getting into.',
          joke ? `Bored? Even with our ${joke} situation going on?` : 'Careful, I might challenge you to a debate you cannot win.',
        ];
      }
    }

    // 8. Flipped Questions ("wbu", "and you?")
    if (intent === 'question_flipped' || /^(wbu|hbu|and you\??|what about you\??)$/i.test(lowerIn)) {
      if (isBloodGod) {
        return [
          'Currently reigning over chaos. Your query has been noted by the sovereign council.',
          'Contemplating whether world peace or tactical potato farming is more lucrative.',
          'Surviving another day in the empire. What are your updates from the frontier?',
        ];
      }
      if (isPolitician) {
        return [
          'I appreciate the inquiry. My daily schedule remains aligned with our core strategic imperatives.',
          'When I was talking to a constituent in Ohio, they asked that exact same question.',
          'We are advancing key initiatives across multiple fronts with outstanding forward momentum.',
        ];
      }
      if (isCrush) {
        return [
          'Just recovering from your wildly entertaining presence. What are we plotting next?',
          'Thinking that my day would be 10x more interesting if you were here causing trouble.',
          'Contemplating life’s greatest mysteries... like why you took so long to reply 😏',
        ];
      }
    }

    // General fallbacks based on strategy
    switch (strategy) {
      case 'playful_teasing':
        return [
          `Careful ${nickname}, don't make me roll my eyes this early in the conversation 😏`,
          `Are you always this talkative or is today a special holiday?`,
          `Suspicious reply... what trouble are you currently orchestrating?`,
        ];
      case 'sarcastic_response':
        return [
          `Groundbreaking reporting. Truly on the cutting edge of journalism.`,
          `A masterclass in communication. We shall publish this exchange in textbooks.`,
          `Fascinating development. Alert the town crier immediately.`,
        ];
      case 'clever_comeback':
        return [
          `Flattery will get you everywhere, keep talking ✨`,
          `I knew I kept you around for your impeccable taste.`,
          `Bold claim, but let us see if you can back that up.`,
        ];
      case 'unexpected_observation':
        return [
          `Wait, this reminds me of an oddly specific theory I developed yesterday...`,
          `There is a 90% chance this leads directly to chaos, and I support it.`,
          `That sounds like something a main character would say right before the plot twist.`,
        ];
      case 'humorous_response':
        return [
          `Calling the authorities right now, this cannot be legal 😂`,
          `I would roast you for that, but life is clearly doing it for me.`,
          `That is peak comedy, tell me you did not do that with a straight face.`,
        ];
      case 'dramatic_response':
        return [
          `The audacity! The sheer, unadulterated drama of this moment!`,
          `I may never emotionally recover from this revelation.`,
          `An earth-shattering event. We must regroup and reassess the timeline.`,
        ];
      case 'short_acknowledgment':
        return [
          `Valid.`,
          `Real.`,
          `Fair enough honestly.`,
        ];
      case 'supportive_response':
        return [
          `I hear you, and I appreciate you telling me that.`,
          `That sounds like a lot to handle, but you're doing great.`,
          `Always in your corner, whenever you need to bounce ideas or vent.`,
        ];
      case 'casual_response':
      default:
        return [
          `Honestly that makes total sense, what happens next?`,
          `Haha I was literally just thinking that. What are you doing later?`,
          `Good to know. Tell me more before I make wild assumptions!`,
        ];
    }
  }

  /**
   * Ensures generated response does not violate contact boundaries.
   */
  private violatesBoundaries(text: string, boundaries: string[]): boolean {
    if (!boundaries || boundaries.length === 0) return false;
    const lower = text.toLowerCase();
    for (const b of boundaries) {
      const cleanB = b.toLowerCase().trim();
      if (cleanB && lower.includes(cleanB)) {
        return true;
      }
    }
    return false;
  }

  private normalize(text: string): string {
    return text
      .toLowerCase()
      .replace(/[^\w\s]/g, '')
      .trim();
  }

  private getBigrams(text: string): Set<string> {
    const bigrams = new Set<string>();
    const clean = text.replace(/\s+/g, ' ');
    for (let i = 0; i < clean.length - 1; i++) {
      bigrams.add(clean.slice(i, i + 2));
    }
    return bigrams;
  }
}

export const diversityEngine = new DiversityEngine();
