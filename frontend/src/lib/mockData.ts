import { Contact, Message, Suggestion, HeuristicRule, MemoryFact, ContactReport, AISettings, RemoteSessionState } from '../types';

export const INITIAL_CONTACTS: Contact[] = [
  {
    id: 'c-sofia-01',
    name: 'Sofia Martinez',
    handle: '@sofiamartinez',
    avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
    platform: 'instagram',
    currentRelationship: 'talking_stage',
    desiredRelationship: 'dating',
    tone: {
      flirtiness: 75,
      friendliness: 80,
      humor: 85,
      formality: 15,
      messageLength: 'short',
      emojiUsage: 'moderate',
    },
    personality: {
      primaryPersonality: 'crush',
      secondaryPersonality: 'flirt_master',
      blendWeight: 70,
      intensity: 85,
      customInstructions: 'Tease her about croissant spreadsheets and architecture quirks',
      nicknames: ['Sof', 'Trouble'],
      insideJokes: ['croissant ranking spreadsheet', 'Ziggy raincoats'],
      boundaries: ['dating history', 'work stress'],
    },
    notes: 'Met at indie coffee pop-up. Loves architecture, Studio Ghibli, and sourdough pizza.',
    automationMode: 'manual_review',
    autoReplyTimerSec: 240,
    isAutoReplyEnabled: true,
    lastInteractionAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 14).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'c-chloe-02',
    name: 'Chloe Chen',
    handle: '+1 (415) 892-4102',
    avatarUrl: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=150&auto=format&fit=crop&q=80',
    platform: 'whatsapp',
    currentRelationship: 'close_friend',
    desiredRelationship: 'close_friend',
    tone: {
      flirtiness: 40,
      friendliness: 70,
      humor: 90,
      formality: 20,
      messageLength: 'short',
      emojiUsage: 'low',
    },
    personality: {
      primaryPersonality: 'bsf',
      secondaryPersonality: 'savage',
      blendWeight: 65,
      intensity: 90,
      customInstructions: 'Spill tea immediately, ruthlessly roast each other with affection',
      nicknames: ['Chlo', 'Design Gremlin'],
      insideJokes: ['Miso floppy ear', 'Monday retirement'],
      boundaries: [],
    },
    notes: 'Brand designer. Sharp sarcastic wit, vinyl collector, rescued corgi named Miso.',
    automationMode: 'delayed_auto',
    autoReplyTimerSec: 360,
    isAutoReplyEnabled: false,
    lastInteractionAt: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 7).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'c-blade-04',
    name: 'Alex "Blade" Miller',
    handle: '@blade_techno',
    avatarUrl: 'https://images.unsplash.com/photo-1566492031773-4f4e44671857?w=150&auto=format&fit=crop&q=80',
    platform: 'discord',
    currentRelationship: 'close_friend',
    desiredRelationship: 'close_friend',
    tone: {
      flirtiness: 15,
      friendliness: 75,
      humor: 95,
      formality: 35,
      messageLength: 'medium',
      emojiUsage: 'none',
    },
    personality: {
      primaryPersonality: 'blood_god',
      secondaryPersonality: 'homies',
      blendWeight: 75,
      intensity: 95,
      customInstructions: 'Speak with Technoblade deadpan superiority, casual references to potato farming, Sun Tzu, and total victory',
      nicknames: ['Blade', 'King', 'Techno'],
      insideJokes: ['potato war', 'Sun Tzu art of war'],
      boundaries: [],
    },
    notes: 'Gaming partner, competitive programmer, fellow Technoblade fan. Absolute legend.',
    automationMode: 'manual_review',
    autoReplyTimerSec: 180,
    isAutoReplyEnabled: true,
    lastInteractionAt: new Date(Date.now() - 1000 * 60 * 5).toISOString(),
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 20).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'c-mom-05',
    name: 'Mom (Linda)',
    handle: '+1 (555) 234-8899',
    avatarUrl: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=150&auto=format&fit=crop&q=80',
    platform: 'whatsapp',
    currentRelationship: 'partner',
    desiredRelationship: 'partner',
    tone: {
      flirtiness: 0,
      friendliness: 100,
      humor: 50,
      formality: 40,
      messageLength: 'medium',
      emojiUsage: 'moderate',
    },
    personality: {
      primaryPersonality: 'mom',
      blendWeight: 100,
      intensity: 85,
      customInstructions: 'Reassure her about eating and warm jackets, send love',
      nicknames: ['Mom', 'Mama'],
      insideJokes: ['dad burning the barbecue'],
      boundaries: ['snark', 'dating gossip'],
    },
    notes: 'Mother. Checks in about food, health, and weekend visits.',
    automationMode: 'manual_review',
    autoReplyTimerSec: 120,
    isAutoReplyEnabled: false,
    lastInteractionAt: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 90).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'c-maya-03',
    name: 'Maya Brooks',
    handle: '@mayabrooks',
    avatarUrl: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=150&auto=format&fit=crop&q=80',
    platform: 'telegram',
    currentRelationship: 'acquaintance',
    desiredRelationship: 'close_friend',
    tone: {
      flirtiness: 25,
      friendliness: 85,
      humor: 65,
      formality: 40,
      messageLength: 'medium',
      emojiUsage: 'moderate',
    },
    personality: {
      primaryPersonality: 'intellectual',
      secondaryPersonality: 'casual',
      blendWeight: 60,
      intensity: 75,
      customInstructions: 'Discuss AI benchmarks, climbing beta, and sci-fi books',
      nicknames: ['Maya'],
      insideJokes: ['bouldering dyno fails'],
      boundaries: [],
    },
    notes: 'Bouldering partner & AI researcher. Discusses papers, fitness, and sci-fi books.',
    automationMode: 'strictly_manual',
    autoReplyTimerSec: 180,
    isAutoReplyEnabled: false,
    lastInteractionAt: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 30).toISOString(),
    updatedAt: new Date().toISOString(),
  }
];

export const INITIAL_MESSAGES: Record<string, Message[]> = {
  'c-sofia-01': [
    {
      id: 'm-1',
      contactId: 'c-sofia-01',
      platform: 'instagram',
      sender: 'them',
      text: 'Okay wait, did you see the new bakery spot downtown??',
      timestamp: new Date(Date.now() - 1000 * 60 * 55).toISOString(),
      status: 'received',
    },
    {
      id: 'm-2',
      contactId: 'c-sofia-01',
      platform: 'instagram',
      sender: 'me',
      text: 'The one with the cardamom buns? I heard people wait 40 mins in rain for it haha',
      timestamp: new Date(Date.now() - 1000 * 60 * 48).toISOString(),
      status: 'sent',
    },
    {
      id: 'm-3',
      contactId: 'c-sofia-01',
      platform: 'instagram',
      sender: 'them',
      text: 'Haha yes!! I am totally that person though 😂 No shame',
      timestamp: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
      status: 'received',
    },
    {
      id: 'm-4',
      contactId: 'c-sofia-01',
      platform: 'instagram',
      sender: 'me',
      text: 'Dangerous obsession. Next you will tell me you rank croissants on a spreadsheet',
      timestamp: new Date(Date.now() - 1000 * 60 * 22).toISOString(),
      status: 'sent',
    },
    {
      id: 'm-5',
      contactId: 'c-sofia-01',
      platform: 'instagram',
      sender: 'them',
      text: 'haha wait are you actually coming to the pop-up tomorrow or just hyping it up? 👀',
      timestamp: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
      status: 'received',
    }
  ],
  'c-chloe-02': [
    {
      id: 'm-c1',
      contactId: 'c-chloe-02',
      platform: 'whatsapp',
      sender: 'me',
      text: 'Surviving the Monday standup meetings?',
      timestamp: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
      status: 'sent',
    },
    {
      id: 'm-c2',
      contactId: 'c-chloe-02',
      platform: 'whatsapp',
      sender: 'them',
      text: 'my coffee spilled all over my sketch pad today... officially retiring from Monday.',
      timestamp: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
      status: 'received',
    }
  ],
  'c-maya-03': [
    {
      id: 'm-m1',
      contactId: 'c-maya-03',
      platform: 'telegram',
      sender: 'them',
      text: 'Are you hitting the climbing gym this Wednesday or are you buried under code?',
      timestamp: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
      status: 'received',
    }
  ],
  'c-blade-04': [
    {
      id: 'm-b1',
      contactId: 'c-blade-04',
      platform: 'discord',
      sender: 'them',
      text: 'Bro the opposing guild claims they have an impenetrable defense for the tournament tomorrow. What do we do?',
      timestamp: new Date(Date.now() - 1000 * 60 * 5).toISOString(),
      status: 'received',
    }
  ],
  'c-mom-05': [
    {
      id: 'm-mom1',
      contactId: 'c-mom-05',
      platform: 'whatsapp',
      sender: 'them',
      text: 'Hi honey! Did you eat lunch today? It is going to rain this evening so take your umbrella.',
      timestamp: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
      status: 'received',
    }
  ]
};

export const INITIAL_SUGGESTIONS: Record<string, Suggestion> = {
  'c-sofia-01': {
    id: 'sug-sofia-01',
    contactId: 'c-sofia-01',
    incomingMessageId: 'm-5',
    generatedBy: 'gemini',
    createdAt: new Date().toISOString(),
    options: [
      {
        toneLabel: 'Playful & Teasing',
        text: 'Obviously showing up. Someone has to verify if your pastry taste is legit or if you just fall for pretty branding 🥐😏',
        whyItWorks: 'Playfully challenges her taste rather than giving a flat "yes I am", creating fun tension and a playful bet for when you meet.',
        antiDryTactics: [
          'Switches interview into playful banter',
          'Qualifies her standard with teasing hook',
          'Creates immediate conversational anchor for tomorrow'
        ]
      },
      {
        toneLabel: 'Smooth & Chill',
        text: 'Only if you promise to save me the last cardamom bun. Deal? 🤝',
        whyItWorks: 'High-confidence conditional agreement that assumes mutual interest while keeping the vibe relaxed, easy, and cooperative.',
        antiDryTactics: [
          'Playful micro-agreement / contract',
          'Keeps conversational momentum rolling',
          'Leaves open hook for immediate banter reply'
        ]
      },
      {
        toneLabel: 'Deep & Connecting',
        text: 'Count me in. Plus I want to see if their batch brew lives up to the hype you built. What time are you heading over?',
        whyItWorks: 'Validates her recommendation and smoothly transitions from casual text into coordinating specific logistics without feeling needy.',
        antiDryTactics: [
          'Validates shared interest in coffee culture',
          'Decisive step towards in-person meet',
          'Direct call-to-action'
        ]
      }
    ]
  },
  'c-chloe-02': {
    id: 'sug-chloe-02',
    contactId: 'c-chloe-02',
    incomingMessageId: 'm-c2',
    generatedBy: 'heuristics',
    createdAt: new Date().toISOString(),
    options: [
      {
        toneLabel: 'Playful & Teasing',
        text: 'Tell me you framed it and called it abstract modern art. That is at least $4,000 at a gallery 😂',
        whyItWorks: 'Reframes a minor disaster into comedic absurdity, instantly elevating her mood from frustrated to laughing.',
        antiDryTactics: [
          'Reframes drama into comedy',
          'Draws out creative identity',
          'Zero interview questions'
        ]
      },
      {
        toneLabel: 'Smooth & Chill',
        text: 'Rough start. Sending emergency emotional support iced latte vibes ☕',
        whyItWorks: 'Warm, low-investment sympathy that demonstrates you are on her team without over-dramatizing.',
        antiDryTactics: [
          'Warm empathy without problem-solving trap',
          'Playful imagery'
        ]
      },
      {
        toneLabel: 'Deep & Connecting',
        text: 'Oh no! Was it a client piece or your personal doodles? Hope Miso didn’t try to lick the evidence.',
        whyItWorks: 'Recalls her pet name (Miso) and shows genuine attentiveness to her creative work.',
        antiDryTactics: [
          'Subtle memory callback (dog name Miso)',
          'Demonstrates active listening and care'
        ]
      }
    ]
  },
  'c-blade-04': {
    id: 'sug-blade-04',
    contactId: 'c-blade-04',
    incomingMessageId: 'm-b1',
    generatedBy: 'gemini',
    createdAt: new Date().toISOString(),
    options: [
      {
        toneLabel: 'The Blood God',
        text: 'They have built a fortress of hubris. Sun Tzu once said: "An impenetrable defense simply means you haven’t brought enough TNT." We crush them at dawn. Blood for the Blood God.',
        whyItWorks: 'Classic Technoblade monologue framing tactical superiority with deadpan comedy and Sun Tzu wisdom.',
        antiDryTactics: [
          'Strategy: Unexpected Observation',
          'Technoblade Blood God persona',
          'Absolute comedic conviction'
        ],
        strategyUsed: 'unexpected_observation',
      },
      {
        toneLabel: 'Tactical Banter',
        text: 'Bro, I spent nine months farming potatoes out of pure spite. You think some casual guild defense is going to stop us? Hop on Discord, victory is already mathematically guaranteed.',
        whyItWorks: 'Blends 75% Blood God with 25% Homies mode, rallying the squad with iconic potato war lore.',
        antiDryTactics: [
          'Strategy: Clever Comeback',
          'Blend: 75% Blood God + 25% Homies',
          'Zero hesitation'
        ],
        strategyUsed: 'clever_comeback',
      },
      {
        toneLabel: 'Deadpan Mastermind',
        text: 'Whatever you do, don’t reveal our strategy in a public voice channel. Let them think they have a chance. It makes their defeat significantly more entertaining.',
        whyItWorks: 'Playful strategic misdirection that builds hype and humor before tournament night.',
        antiDryTactics: [
          'Strategy: Playful Teasing',
          'Deadpan superiority',
          'Hype builder'
        ],
        strategyUsed: 'playful_teasing',
      }
    ]
  },
  'c-mom-05': {
    id: 'sug-mom-05',
    contactId: 'c-mom-05',
    incomingMessageId: 'm-mom1',
    generatedBy: 'heuristics',
    createdAt: new Date().toISOString(),
    options: [
      {
        toneLabel: 'Mom Mode Reply',
        text: 'Hi Mom! Yes, had chicken and rice for lunch. Got my umbrella in my backpack ready to go! How is Dad doing with the barbecue? Love you! ❤️',
        whyItWorks: 'Directly answers all maternal check-in questions, references inside joke (Dad barbecue), and reassures with love.',
        antiDryTactics: [
          'Strategy: Supportive Response',
          'Reassures maternal health questions',
          'Affectionate callback'
        ],
        strategyUsed: 'supportive_response',
      },
      {
        toneLabel: 'Sweet & Attentive',
        text: 'All fed and hydrated! Thanks for the weather warning Mama. Coming by to visit this Sunday, do you want me to bring anything?',
        whyItWorks: 'Warm validation of motherly advice with proactive planning for weekend family visit.',
        antiDryTactics: [
          'Strategy: Follow-up Question',
          'Warm filial appreciation',
          'Plans in-person visit'
        ],
        strategyUsed: 'follow_up_question',
      },
      {
        toneLabel: 'Playful Son',
        text: 'Promise I am wearing two layers and drinking water! Hope you didn’t let Dad touch the thermostat today haha',
        whyItWorks: 'Playful teasing referencing family dynamics while putting her mind at ease.',
        antiDryTactics: [
          'Strategy: Playful Teasing',
          'Family inside joke',
          'Heartwarming'
        ],
        strategyUsed: 'playful_teasing',
      }
    ]
  }
};

export const INITIAL_HEURISTICS: HeuristicRule[] = [
  {
    id: 'rule-slang-hyperbole',
    name: 'Slang Hyperbole (I\'m dead 💀 / crying 😭)',
    pattern: '(im dead|i\'m dead|im dyin|i\'m dyin|crying 😭|screaming|im weak|i cannot|stoppp|stop it 💀|bruh 💀|lmao 💀|cooked 💀|💀)',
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
    targetSituation: 'high_momentum_banter',
  },
  {
    id: 'rule-playful-accusation',
    name: 'Playful Accusations (You are annoying / I hate you)',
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
    targetSituation: 'high_momentum_banter',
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
    targetSituation: 'stalling_dry_spell',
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
    targetSituation: 'casual_catchup',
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
    targetSituation: 'casual_catchup',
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
    targetSituation: 'late_night_intimate',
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
    targetSituation: 'restart_after_silence',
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
    targetSituation: 'spicy_18plus_intimate',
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
    targetSituation: 'escalating_chemistry',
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
    targetSituation: 'casual_catchup',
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
    targetSituation: 'casual_catchup',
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
    targetSituation: 'high_momentum_banter',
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
    targetSituation: 'escalating_chemistry',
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
    targetSituation: 'escalating_chemistry',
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
    targetSituation: 'casual_catchup',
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
    targetSituation: 'escalating_chemistry',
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
      "Undercover assignment. I can neither confirm nor deny that I missed you.",
      "Plotting my triumphant return. Admit it, life was dull without me."
    ],
    explanation: 'Turns playful accusation into an imaginative story hook.',
    priority: 84,
    enabled: true,
    targetIntent: 'playful_accusation',
    targetSituation: 'high_momentum_banter',
  },
  {
    id: 'rule-what-do-you-like',
    name: 'Deep Personal Question (What do you look for?)',
    pattern: '(what do you look for|what are you looking for|what do you like in someone)',
    isRegex: true,
    triggerContext: 'general',
    applicableStages: ['talking_stage', 'crush', 'dating'],
    responseTemplates: [
      "Someone who can match my banter, make a great cup of coffee, and doesn't take life too seriously. How do your credentials look? 😉",
      "A fellow partner-in-crime for spontaneous late-night adventures. Are you applying for the position?",
      "Good music taste, unapologetic ambition, and someone who laughs at my terrible jokes."
    ],
    explanation: 'Answers deep questions with personal values, humor, and a playful qualification frame.',
    priority: 83,
    enabled: true,
    targetIntent: 'question_personal',
    targetSituation: 'escalating_chemistry',
  }
];

export const INITIAL_MEMORY_FACTS: MemoryFact[] = [
  {
    id: 'mem-1',
    contactId: 'c-sofia-01',
    category: 'preference',
    fact: 'Prefers oat milk cortado, dislikes excessively sweet flavored syrups',
    detectedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 5).toISOString(),
  },
  {
    id: 'mem-2',
    contactId: 'c-sofia-01',
    category: 'pet',
    fact: 'Golden retriever puppy named Ziggy who hates raincoats',
    detectedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 8).toISOString(),
  },
  {
    id: 'mem-3',
    contactId: 'c-sofia-01',
    category: 'story',
    fact: 'Visited Tokyo last autumn, obsessed with Ghibli museum aesthetic',
    detectedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 10).toISOString(),
  },
  {
    id: 'mem-4',
    contactId: 'c-sofia-01',
    category: 'inside_joke',
    fact: 'Secret croissant ranking spreadsheet joke',
    detectedAt: new Date(Date.now() - 1000 * 60 * 25).toISOString(),
  },
  {
    id: 'mem-5',
    contactId: 'c-chloe-02',
    category: 'preference',
    fact: 'Obsessed with analog synth wave & vintage risograph printing',
    detectedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 3).toISOString(),
  },
  {
    id: 'mem-6',
    contactId: 'c-chloe-02',
    category: 'pet',
    fact: 'Rescued corgi named Miso with floppy left ear',
    detectedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 4).toISOString(),
  }
];

export const INITIAL_REPORTS: Record<string, Record<string, ContactReport>> = {
  'c-sofia-01': {
    daily: {
      id: 'rep-sofia-daily',
      contactId: 'c-sofia-01',
      period: 'daily',
      startDate: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
      endDate: new Date().toISOString(),
      metrics: {
        totalMessagesIn: 24,
        totalMessagesOut: 21,
        responseLatencyAvgMinutes: 3.8,
        initiatorRatioPercentage: 62,
        drynessAlertCount: 0,
        chemistryScore: 92,
        dominantTopics: ['Pastry Pop-Up', 'Weekend Plans', 'Ziggy Dog Stories', 'Sourdough']
      },
      aiNarrative: 'Peak engagement day! Sofia initiated the morning conversation and responded within 4 minutes on average. Banter reciprocity reached 92%, with zero dry conversational dead-ends detected.',
      keyMilestones: [
        'Organized in-person bakery meet for tomorrow morning',
        'Introduced inside joke regarding pastry spreadsheets',
        'Reciprocal double-texts received when discussing Ziggy'
      ],
      coachingTips: [
        'High chemistry window: Good time to keep messages concise and transition to in-person connection rather than endlessly texting.',
        'Her question ("are you coming or just hyping?") is a direct qualification test — tease her playfully before confirming.'
      ],
      createdAt: new Date().toISOString(),
    },
    weekly: {
      id: 'rep-sofia-weekly',
      contactId: 'c-sofia-01',
      period: 'weekly',
      startDate: new Date(Date.now() - 1000 * 60 * 60 * 24 * 7).toISOString(),
      endDate: new Date().toISOString(),
      metrics: {
        totalMessagesIn: 138,
        totalMessagesOut: 124,
        responseLatencyAvgMinutes: 5.4,
        initiatorRatioPercentage: 54,
        drynessAlertCount: 2,
        chemistryScore: 88,
        dominantTopics: ['Architecture Work', 'Indie Cafes', 'Movie Recommendations', 'Music Playlists']
      },
      aiNarrative: 'Strong, steady progression over the past 7 days. Successfully transitioned from surface-level small talk to reciprocal teasing, vulnerability, and sharing daily micro-moments. Both dry alerts were gracefully recovered using heuristic banter.',
      keyMilestones: [
        'Shifted from formal punctuation to casual lowercase & playful emojis',
        'Initiator ratio balanced out from 35% to 54% her initiation',
        'First voice note exchanged on Thursday night'
      ],
      coachingTips: [
        'Avoid sending multiple follow-up texts when she is at work — letting natural delays breathe builds anticipation.',
        'Keep relying on callback humor (Studio Ghibli references worked especially well).'
      ],
      createdAt: new Date().toISOString(),
    },
    monthly: {
      id: 'rep-sofia-monthly',
      contactId: 'c-sofia-01',
      period: 'monthly',
      startDate: new Date(Date.now() - 1000 * 60 * 60 * 24 * 30).toISOString(),
      endDate: new Date().toISOString(),
      metrics: {
        totalMessagesIn: 412,
        totalMessagesOut: 395,
        responseLatencyAvgMinutes: 7.2,
        initiatorRatioPercentage: 51,
        drynessAlertCount: 6,
        chemistryScore: 86,
        dominantTopics: ['First Date Planning', 'Cafe Exploration', 'Travel Stories', 'Personal Aspirations']
      },
      aiNarrative: 'Comprehensive month analysis indicates a clear upward trajectory from initial "talking_stage" to candidate "dating" status. Conversation cadence is healthy, with low ghosting risk.',
      keyMilestones: [
        'Established stable communication ritual without feeling clingy',
        'Average chemistry score rose steadily from 68% in week 1 to 92% today'
      ],
      coachingTips: [
        'Keep conversation stakes moving forward towards shared real-world experiences.',
        'Maintain the banter ratio: 70% playful/banter, 30% genuine logistical and deep check-ins.'
      ],
      createdAt: new Date().toISOString(),
    },
    yearly: {
      id: 'rep-sofia-yearly',
      contactId: 'c-sofia-01',
      period: 'yearly',
      startDate: new Date(Date.now() - 1000 * 60 * 60 * 24 * 365).toISOString(),
      endDate: new Date().toISOString(),
      metrics: {
        totalMessagesIn: 580,
        totalMessagesOut: 540,
        responseLatencyAvgMinutes: 6.9,
        initiatorRatioPercentage: 52,
        drynessAlertCount: 9,
        chemistryScore: 89,
        dominantTopics: ['Shared adventures', 'Creative endeavors', 'Coffee culture']
      },
      aiNarrative: 'Historical aggregate highlights high mutual compatibility. Response latency remained under 8 minutes across 95% of active conversational hours.',
      keyMilestones: [
        'Full progression from initial stranger greeting to steady dating prospect'
      ],
      coachingTips: [
        'Continue prioritizing thoughtful presence over continuous messaging.'
      ],
      createdAt: new Date().toISOString(),
    }
  }
};

export const INITIAL_AI_SETTINGS: AISettings = {
  preferredProvider: 'gemini',
  geminiModel: 'gemini-1.5-flash',
  geminiApiKey: '',
  openrouterApiKey: '',
  openrouterBaseUrl: 'https://openrouter.ai/api/v1',
  openrouterModel: 'meta-llama/llama-3.3-70b-instruct:free',
  anthropicApiKey: '',
  anthropicModel: 'claude-3-5-sonnet-20241022',
  filterExplicit: true,
  quietHoursStart: '23:30',
  quietHoursEnd: '08:30',
  minDelaySeconds: 180,
  maxDelaySeconds: 420,
};

export const INITIAL_REMOTE_SESSION: RemoteSessionState = {
  isConnected: true,
  vpsHost: 'oracle-arm-vps.internal:3001',
  activePlatform: 'instagram',
  platforms: {
    instagram: { status: 'connected', lastSeen: 'Just now', account: '@alex.codes' },
    whatsapp: { status: 'connected', lastSeen: '3m ago', account: '+1 (555) 014-9921' },
    telegram: { status: 'connected', lastSeen: '12m ago', account: '@alex_dev' },
  },
  latencyMs: 38,
  memoryUsageMb: 412,
  antiBanStatus: 'human_typing',
  currentAction: 'Simulating human mouse curve & typing speed (42 wpm)...',
};
