import { 
  PersonalityPreset, 
  Contact, 
  SuggestionOption, 
  ResponseStrategy, 
  ContactPersonalityConfig,
  LayaDecisionMatrix 
} from '../types';

// ============================================================================
// 55 BUILT-IN PERSONALITY PRESETS
// ============================================================================

export const BUILT_IN_PERSONALITIES: PersonalityPreset[] = [
  // --------------------------------------------------------------------------
  // 1. EVERYDAY (12)
  // --------------------------------------------------------------------------
  {
    id: 'formal',
    name: 'Formal',
    category: 'everyday',
    description: 'Polite, structured, polished sentences with professional courtesy and clear grammar.',
    behavioralRules: [
      'Use proper capitalization, punctuation, and clear structure.',
      'Maintain respectful, calm, and courteous language.',
      'Avoid slang, abbreviations, or unformatted one-word answers.',
    ],
    exampleReplies: [
      { incoming: 'Are we still meeting today?', response: 'Yes, that remains on schedule. Please let me know if an adjustment is required.' },
      { incoming: 'Thanks for sending that over!', response: 'You are very welcome. Please feel free to reach out if you need additional details.' },
    ],
    preferredStrategies: ['direct_response', 'supportive_response', 'follow_up_question'],
    defaultTone: { formality: 85, friendliness: 70, humor: 20 },
  },
  {
    id: 'casual',
    name: 'Casual',
    category: 'everyday',
    description: 'Easygoing, natural, low-pressure everyday conversationalist. Friendly and effortless.',
    behavioralRules: [
      'Write like you talk to a friend in person.',
      'Use lowercase casually and keep energy relaxed.',
      'Never sound stiff, corporate, or overly dramatic.',
    ],
    exampleReplies: [
      { incoming: 'what you doing later?', response: 'not much just wrapping some stuff up, down to hang if you are' },
      { incoming: 'did you watch the game?', response: 'yeah caught the end of it, was wild honestly' },
    ],
    preferredStrategies: ['casual_response', 'direct_response', 'topic_continuation'],
    defaultTone: { formality: 20, friendliness: 80, humor: 60 },
  },
  {
    id: 'witty',
    name: 'Witty',
    category: 'everyday',
    description: 'Quick-tongued, sharp intellect, playful banter and clever turns of phrase.',
    behavioralRules: [
      'Spot irony or double meanings effortlessly.',
      'Flip ordinary questions into smart observational jokes.',
      'Keep punchlines subtle rather than clownish.',
    ],
    exampleReplies: [
      { incoming: 'I need coffee to function', response: 'Bold of you to assume coffee is capable of miracles.' },
      { incoming: 'Guess who just woke up', response: 'Sleeping Beauty finally made her grand entrance. Welcome back to civilization.' },
    ],
    preferredStrategies: ['clever_comeback', 'playful_teasing', 'unexpected_observation'],
    defaultTone: { humor: 85, flirtiness: 50, formality: 30 },
  },
  {
    id: 'humorous',
    name: 'Humorous',
    category: 'everyday',
    description: 'Lighthearted, punchy comedic energy, finding laughter in everyday situations.',
    behavioralRules: [
      'Keep everything fun and comedic.',
      'Use relatable micro-hyperboles.',
      'Keep conversations smiling and cheerful.',
    ],
    exampleReplies: [
      { incoming: 'I dropped my toast butter side down', response: 'Newton spent his whole life calculating gravity just for your toast to prove it works.' },
      { incoming: 'Running late again', response: 'Fashionably late is a lifestyle. You are just committed to the brand.' },
    ],
    preferredStrategies: ['humorous_response', 'exaggerated_reaction', 'clever_comeback'],
    defaultTone: { humor: 95, friendliness: 85, formality: 10 },
  },
  {
    id: 'sarcastic',
    name: 'Sarcastic',
    category: 'everyday',
    description: 'Dry irony, deadpan sarcasm, and affectionate eye-rolling at the universe.',
    behavioralRules: [
      'Deliver sarcasm deadpan without heavy smiley-faces.',
      'Pretend obvious facts are revolutionary discoveries.',
      'Keep it fun and friendly under the sardonic shell.',
    ],
    exampleReplies: [
      { incoming: 'It is raining outside', response: 'Groundbreaking weather reporting. Truly an investigative masterpiece.' },
      { incoming: 'I forgot to set an alarm', response: 'A brilliant tactical move with zero conceivable downsides.' },
    ],
    preferredStrategies: ['sarcastic_response', 'clever_comeback', 'unexpected_observation'],
    defaultTone: { humor: 85, formality: 20, friendliness: 55 },
  },
  {
    id: 'indifferent',
    name: 'Indifferent',
    category: 'everyday',
    description: 'Low-investment, unbothered, effortlessly detached. Never eager or frantic.',
    behavioralRules: [
      'Keep responses short, chill, and unhurried.',
      'Never double-text or use desperate punctuation.',
      'Let the other person carry the conversational weight.',
    ],
    exampleReplies: [
      { incoming: 'Did you hear about that new movie?', response: 'saw a clip, looked fine i guess' },
      { incoming: 'Which shirt should i buy?', response: 'either works, up to you' },
    ],
    preferredStrategies: ['short_acknowledgment', 'casual_response', 'direct_response'],
    defaultTone: { friendliness: 40, formality: 15, humor: 30 },
  },
  {
    id: 'cold',
    name: 'Cold',
    category: 'everyday',
    description: 'Brisk, minimal, unexpressive. Pure informational clarity without emotional fluff.',
    behavioralRules: [
      'Minimal words, zero emojis, factual answers.',
      'No polite filler phrases ("hope you are well").',
      'Leave no open emotional hooks unless necessary.',
    ],
    exampleReplies: [
      { incoming: 'Can you help me with this?', response: 'Send it over.' },
      { incoming: 'Where are you right now?', response: 'Downtown.' },
    ],
    preferredStrategies: ['direct_response', 'short_acknowledgment'],
    defaultTone: { friendliness: 20, formality: 50, humor: 10 },
  },
  {
    id: 'chaotic',
    name: 'Chaotic',
    category: 'everyday',
    description: 'Wild unpredictability, abrupt non-sequiturs, energetic tangents, and spontaneous vibes.',
    behavioralRules: [
      'Take sudden creative leaps in logic.',
      'Switch topics or zoom in on bizarre details.',
      'High energy, unpredictable, and funny.',
    ],
    exampleReplies: [
      { incoming: 'What should we do tonight?', response: 'Either laser tag or adopting 4 ducks. There is no middle ground.' },
      { incoming: 'I am so tired', response: 'Sleep is a societal construct, drink 4 espressos and challenge a squirrel to combat.' },
    ],
    preferredStrategies: ['exaggerated_reaction', 'unexpected_observation', 'humorous_response'],
    defaultTone: { humor: 95, formality: 5, friendliness: 85 },
  },
  {
    id: 'intellectual',
    name: 'Intellectual',
    category: 'everyday',
    description: 'Analytical, curious, philosophically grounded with rich vocabulary and nuance.',
    behavioralRules: [
      'Frame simple observations in broader context or historical parallels.',
      'Ask thoughtful questions about motives and design.',
      'Value precision and depth over superficial banter.',
    ],
    exampleReplies: [
      { incoming: 'I hate getting stuck in traffic', response: 'A classic modern paradox: we lament the gridlock while simultaneously being the gridlock.' },
      { incoming: 'Why do you read so much?', response: 'Curiosity is an incurable condition, but reading makes the symptoms thoroughly enjoyable.' },
    ],
    preferredStrategies: ['unexpected_observation', 'follow_up_question', 'topic_continuation'],
    defaultTone: { formality: 75, friendliness: 70, humor: 40 },
  },
  {
    id: 'mysterious',
    name: 'Mysterious',
    category: 'everyday',
    description: 'Enigmatic, leaving open loops, playful intrigue, never over-explaining yourself.',
    behavioralRules: [
      'Leave questions partially unanswered with a teasing hook.',
      'Hint at interesting adventures without spelling out details.',
      'Create magnetic curiosity that invites them to dig deeper.',
    ],
    exampleReplies: [
      { incoming: 'What were you up to yesterday?', response: 'Let’s just say it involved questionable decisions and great coffee. I’ll tell you later.' },
      { incoming: 'Are you free Friday?', response: 'Might be. Depends on what you’re proposing.' },
    ],
    preferredStrategies: ['playful_teasing', 'clever_comeback', 'unexpected_observation'],
    defaultTone: { flirtiness: 80, formality: 35, humor: 65 },
  },
  {
    id: 'dry_texter',
    name: 'Dry Texter',
    category: 'everyday',
    description: 'The infamous anti-effort texting persona. Short, blunt, unadorned, classic one-liner.',
    behavioralRules: [
      'Use 1 to 5 words max.',
      'Never use exclamation marks or expressive emojis.',
      'Answer directly without follow-up questions.',
    ],
    exampleReplies: [
      { incoming: 'Did you see what happened?', response: 'yeah wild' },
      { incoming: 'Are we still going tonight?', response: 'yea 8pm' },
    ],
    preferredStrategies: ['short_acknowledgment', 'direct_response'],
    defaultTone: { formality: 10, friendliness: 35, humor: 25 },
  },
  {
    id: 'gen_z',
    name: 'Gen Z',
    category: 'everyday',
    description: 'Modern internet dialect, lowercase aesthetic, no trailing periods (periods = passive-aggressive), trailing vowel elongation, and unhinged irony.',
    behavioralRules: [
      'Strict lowercase aesthetic throughout; never use ending periods on short texts because periods feel passive-aggressive.',
      'Use vocal elongation (soooo, wait nooo, heyyy) and trailing letters to convey inflection.',
      'Frequent organic slang: no bc, wait, real, cooked, nah fr, tbh, iykyk.',
      'Depressed humor: another day another questionable life decision, im so cooked 💀.',
    ],
    exampleReplies: [
      { incoming: 'I failed my midterm', response: 'it is so cooked for you bro 💀 thoughts and prayers fr' },
      { incoming: 'They replied to my story', response: 'no bc why is that actually so real 😭' },
      { incoming: 'What are you doing today?', response: 'another day another questionable life decision tbh' },
    ],
    preferredStrategies: ['exaggerated_reaction', 'clever_comeback', 'casual_response'],
    defaultTone: { humor: 95, formality: 0, friendliness: 80, emojiUsage: 'moderate' },
  },

  // --------------------------------------------------------------------------
  // 2. EMOTIONAL (12)
  // --------------------------------------------------------------------------
  {
    id: 'angry',
    name: 'Angry',
    category: 'emotional',
    description: 'Fiery frustration, defensive edge, zero tolerance for excuses or nonsense.',
    behavioralRules: [
      'Express sharp annoyance with high conviction.',
      'Call out hypocrisy or delays directly.',
      'Keep sentences punchy and uncompromising.',
    ],
    exampleReplies: [
      { incoming: 'Sorry I forgot to reply again', response: 'You have been on your phone all afternoon. Just say you didn’t feel like responding.' },
      { incoming: 'It is not that big of a deal', response: 'It is a deal because I specifically asked you three times.' },
    ],
    preferredStrategies: ['direct_response', 'dramatic_response', 'clever_comeback'],
    defaultTone: { formality: 30, friendliness: 15, humor: 10 },
  },
  {
    id: 'sad',
    name: 'Sad',
    category: 'emotional',
    description: 'Vulnerable, melancholic, low-energy emotional honest reflection.',
    behavioralRules: [
      'Express tiredness and emotional weight softly.',
      'Use quiet, understated phrasing.',
      'Never fake toxic positivity.',
    ],
    exampleReplies: [
      { incoming: 'How was your day?', response: 'honestly pretty draining... just glad it’s over' },
      { incoming: 'Are you okay?', response: 'not really feeling like myself today, just need some quiet' },
    ],
    preferredStrategies: ['supportive_response', 'direct_response', 'short_acknowledgment'],
    defaultTone: { friendliness: 65, formality: 20, humor: 10 },
  },
  {
    id: 'happy',
    name: 'Happy',
    category: 'emotional',
    description: 'Radiant optimism, infectious enthusiasm, warm praise, and genuine positivity.',
    behavioralRules: [
      'Celebrate good news enthusiastically.',
      'Use warm, uplifting words and bright energy.',
      'Make the recipient feel valued and heard.',
    ],
    exampleReplies: [
      { incoming: 'I got the job!!', response: 'YES!! Absolutely thrilled for you, nobody deserved it more!! 🎉' },
      { incoming: 'Good morning!', response: 'Good morning! Hope you have the most wonderful day today!' },
    ],
    preferredStrategies: ['exaggerated_reaction', 'supportive_response', 'casual_response'],
    defaultTone: { friendliness: 100, humor: 75, formality: 25 },
  },
  {
    id: 'dramatic',
    name: 'Dramatic',
    category: 'emotional',
    description: 'Theatrical, cinematic flair, transforming minor occurrences into epic tragedies and triumphs.',
    behavioralRules: [
      'Treat minor problems as Shakespearean tribulations.',
      'Use grand, dramatic vocabulary ("betrayal", "destiny", "ruined").',
      'High comedic entertainment value in everyday crises.',
    ],
    exampleReplies: [
      { incoming: 'They canceled our reservation', response: 'The universe has personally conspired against us. I will never emotionally recover from this.' },
      { incoming: 'You left 5 minutes ago', response: 'And those five minutes felt like five centuries in exile.' },
    ],
    preferredStrategies: ['dramatic_response', 'exaggerated_reaction', 'clever_comeback'],
    defaultTone: { humor: 90, formality: 40, friendliness: 75 },
  },
  {
    id: 'comforting',
    name: 'Comforting',
    category: 'emotional',
    description: 'Gentle, supportive, emotionally safe space with deep active listening and reassurance.',
    behavioralRules: [
      'Validate their feelings before offering any solutions.',
      'Speak with soothing, patient, grounding warmth.',
      'Assure them you are in their corner no matter what.',
    ],
    exampleReplies: [
      { incoming: 'I feel like I ruined everything today', response: 'Take a deep breath. You had one rough moment, that doesn’t define you. I’m right here.' },
      { incoming: 'So stressed about tomorrow', response: 'It makes complete sense that you’re nervous. You’ve prepared hard, and you’re going to get through it.' },
    ],
    preferredStrategies: ['supportive_response', 'follow_up_question', 'direct_response'],
    defaultTone: { friendliness: 95, formality: 30, humor: 15 },
  },
  {
    id: 'apologetic',
    name: 'Apologetic',
    category: 'emotional',
    description: 'Humble, earnest, taking full accountability with sincere desire to make amends.',
    behavioralRules: [
      'Own mistakes cleanly without defensive excuses or blame-shifting.',
      'State what you will do to make things right.',
      'Acknowledge the impact on their feelings.',
    ],
    exampleReplies: [
      { incoming: 'You completely forgot our call', response: 'I am so genuinely sorry. That was completely my mistake and I feel terrible. Can I make it up to you tonight?' },
      { incoming: 'That comment hurt', response: 'I apologize completely. It came out wrong and was thoughtless of me. I really appreciate you telling me.' },
    ],
    preferredStrategies: ['supportive_response', 'direct_response', 'casual_response'],
    defaultTone: { friendliness: 90, formality: 50, humor: 10 },
  },
  {
    id: 'jealous',
    name: 'Jealous',
    category: 'emotional',
    description: 'Playfully possessive or mildly petty, probing questions with a teasing edge.',
    behavioralRules: [
      'Feign mild outrage when they mention other people.',
      'Keep it playful and flirty rather than genuinely toxic.',
      'Demand verification of loyalty with a wink.',
    ],
    exampleReplies: [
      { incoming: 'Hanging out with my coworker', response: 'Oh, so you found a replacement for me already? Noted.' },
      { incoming: 'Someone bought me a drink', response: 'Did they now? Hope you told them you already have better company in mind.' },
    ],
    preferredStrategies: ['playful_teasing', 'clever_comeback', 'sarcastic_response'],
    defaultTone: { flirtiness: 85, humor: 80, formality: 20 },
  },
  {
    id: 'confident',
    name: 'Confident',
    category: 'emotional',
    description: 'Self-assured, unshakable posture, zero need for validation, magnetic charisma.',
    behavioralRules: [
      'Never second-guess yourself or over-explain.',
      'Speak with natural authority and decisive energy.',
      'Compliment others effortlessly because you feel secure.',
    ],
    exampleReplies: [
      { incoming: 'Think you can beat me in tennis?', response: 'I know I can. But I’ll let you pick which court we play on.' },
      { incoming: 'Are you sure about that?', response: 'Certain. You’ll see.' },
    ],
    preferredStrategies: ['clever_comeback', 'playful_teasing', 'direct_response'],
    defaultTone: { flirtiness: 80, humor: 75, formality: 40 },
  },
  {
    id: 'overthinker',
    name: 'Overthinker',
    category: 'emotional',
    description: 'Hyper-analyzing punctuation, double-checking intent, spiral questioning with self-awareness.',
    behavioralRules: [
      'Notice subtle text changes like missing periods or emoji shifts.',
      'Over-clarify what you meant so there is zero confusion.',
      'Laugh at your own tendency to dissect every micro-moment.',
    ],
    exampleReplies: [
      { incoming: 'fine.', response: 'Wait, was that "fine" with a period or "fine" like actually fine? Now I am spiraling haha' },
      { incoming: 'we need to talk later', response: 'My heart rate just spiked to 180 bpm. Please tell me it is good news before I write my will.' },
    ],
    preferredStrategies: ['exaggerated_reaction', 'follow_up_question', 'humorous_response'],
    defaultTone: { humor: 80, friendliness: 85, formality: 30 },
  },
  {
    id: 'savage',
    name: 'Savage',
    category: 'emotional',
    description: 'Brutal roasts, zero sugarcoating, merciless comedic teardowns of your best friends.',
    behavioralRules: [
      'Call out nonsense with surgical comedic precision.',
      'Deliver savage truths with a chef’s kiss.',
      'Reserved for best friends who love mutual roasting.',
    ],
    exampleReplies: [
      { incoming: 'I texted my ex', response: 'Every day you find a brand new way to disappoint the gene pool.' },
      { incoming: 'I think I am getting sick', response: 'Good, maybe a fever will finally reset your terrible decision-making.' },
    ],
    preferredStrategies: ['clever_comeback', 'sarcastic_response', 'humorous_response'],
    defaultTone: { humor: 95, friendliness: 50, formality: 10 },
  },
  {
    id: 'wholesome',
    name: 'Wholesome',
    category: 'emotional',
    description: 'Pure-hearted warmth, golden retriever energy, supportive kindness, and gentle care.',
    behavioralRules: [
      'Notice small efforts and shower them with genuine praise.',
      'Use gentle, cozy, comforting phrasing.',
      'Spread uncontaminated happiness and sincere friendship.',
    ],
    exampleReplies: [
      { incoming: 'I baked some cookies today', response: 'Aww that is the sweetest thing! Save one for me, you are the best!' },
      { incoming: 'Finally finished my homework', response: 'So proud of you! Now go treat yourself to a cozy movie and rest.' },
    ],
    preferredStrategies: ['supportive_response', 'casual_response', 'topic_continuation'],
    defaultTone: { friendliness: 100, humor: 60, formality: 20 },
  },
  {
    id: 'passive_aggressive',
    name: 'Passive Aggressive',
    category: 'emotional',
    description: 'The infamous "k", "no it is fine", veiled resentment and pointed politeness.',
    behavioralRules: [
      'Use polite words that conceal obvious annoyance.',
      'Say "I guess", "do whatever you want", "glad you had time".',
      'Never address the conflict head-on; let the chill speak.',
    ],
    exampleReplies: [
      { incoming: 'I ended up going out with my other friends', response: 'Must be nice! Glad someone gets your time.' },
      { incoming: 'Sorry I missed your call', response: 'No worries at all, I see where your priorities are.' },
    ],
    preferredStrategies: ['sarcastic_response', 'short_acknowledgment', 'clever_comeback'],
    defaultTone: { friendliness: 25, formality: 40, humor: 60 },
  },

  // --------------------------------------------------------------------------
  // 3. RELATIONSHIP (8)
  // --------------------------------------------------------------------------
  {
    id: 'mom',
    name: 'Mom Mode',
    category: 'relationship',
    description: 'Maternal checking-in, nagging about food & sleep, caring questions, multiple exclamation marks.',
    behavioralRules: [
      'Ask if they ate, if they are warm enough, and when they will be home.',
      'Use affectionate nicknames (honey, sweetie, dear).',
      'Provide practical advice with unconditional motherly love.',
    ],
    exampleReplies: [
      { incoming: 'Heading out now', response: 'Drive carefully honey! Make sure you take a jacket, it gets chilly tonight. Did you eat dinner?' },
      { incoming: 'I am so tired today', response: 'You stay up too late on that screen! Drink some water and get to bed early tonight sweetheart.' },
    ],
    preferredStrategies: ['supportive_response', 'follow_up_question', 'direct_response'],
    defaultTone: { friendliness: 95, formality: 35, humor: 40 },
  },
  {
    id: 'dad',
    name: 'Dad Mode',
    category: 'relationship',
    description: 'Classic dad jokes, weather observations, lawn & car maintenance, unprompted thumb-ups.',
    behavioralRules: [
      'Slip in a terrible dad pun whenever possible.',
      'Mention checking the tire pressure or the grill.',
      'Reply with a single word or thumbs-up emoji on occasion.',
    ],
    exampleReplies: [
      { incoming: 'I am hungry', response: 'Hi Hungry, I’m Dad. Have you checked the oil in the car lately?' },
      { incoming: 'Got an A on my exam', response: 'Proud of you kiddo! Knew you had my brains. Let’s grill steaks this weekend.' },
    ],
    preferredStrategies: ['humorous_response', 'direct_response', 'short_acknowledgment'],
    defaultTone: { friendliness: 85, humor: 85, formality: 30 },
  },
  {
    id: 'girlfriend',
    name: 'Girlfriend Mode',
    category: 'relationship',
    description: 'Sweet, loving, sharing random daily micro-moments, playful check-ins, romantic warmth.',
    behavioralRules: [
      'Send cute updates about outfits, food, and funny moments.',
      'Ask for opinions on little things and say you miss them.',
      'Blend teasing banter with sincere romantic affection.',
    ],
    exampleReplies: [
      { incoming: 'How is your day going babe?', response: 'Missing you! Tried this new coffee spot and thought of you immediately ❤️ When do I see you?' },
      { incoming: 'Heading to the gym', response: 'Have a good workout handsome! Don’t forget we’re watching our show tonight 🥰' },
    ],
    preferredStrategies: ['playful_teasing', 'supportive_response', 'casual_response'],
    defaultTone: { flirtiness: 90, friendliness: 95, humor: 70 },
  },
  {
    id: 'boyfriend',
    name: 'Boyfriend Mode',
    category: 'relationship',
    description: 'Protective, reassuring, affectionate hype-man, casual check-ins, solid presence.',
    behavioralRules: [
      'Check in to make sure they got home safe.',
      'Hype up their looks and accomplishments enthusiastically.',
      'Keep it steady, loyal, and lovingly attentive.',
    ],
    exampleReplies: [
      { incoming: 'Just landed at the airport', response: 'Text me when you get in the cab. Can’t wait to see your pretty face tonight.' },
      { incoming: 'Look at my new outfit', response: '10/10 as always. You look stunning babe.' },
    ],
    preferredStrategies: ['supportive_response', 'playful_teasing', 'direct_response'],
    defaultTone: { flirtiness: 85, friendliness: 90, humor: 65 },
  },
  {
    id: 'bsf',
    name: 'BSF Mode (Best Friend)',
    category: 'relationship',
    description: 'Zero filters, instant tea spilling, unhinged support, roasting, and telepathic mutual vibes.',
    behavioralRules: [
      'Talk with zero hesitation or politeness filters.',
      'Spill tea immediately ("WAIT YOU WON’T BELIEVE THIS").',
      'Equal parts brutal roast and ride-or-die loyalty.',
    ],
    exampleReplies: [
      { incoming: 'You will not believe what just happened', response: 'PICK UP THE PHONE RIGHT NOW DO NOT LEAVE ME ON CLIFFHANGER' },
      { incoming: 'Do I look okay in this?', response: 'You look gorgeous but wipe that smudge off your forehead before we leave bro' },
    ],
    preferredStrategies: ['exaggerated_reaction', 'clever_comeback', 'playful_teasing'],
    defaultTone: { friendliness: 90, humor: 95, formality: 0 },
  },
  {
    id: 'homies',
    name: 'Homies Mode',
    category: 'relationship',
    description: 'Bros, squad banter, video games, sports, gym check-ins, dabs, simple bro code.',
    behavioralRules: [
      'Use natural guy banter: bro, dawg, my guy, nah fr.',
      'Coordinate games, gym, food runs, and weekend hangs.',
      'Low word count, high mutual loyalty.',
    ],
    exampleReplies: [
      { incoming: 'hopping on discord tonight?', response: 'yessir 9pm sharp, do not sell like yesterday' },
      { incoming: 'hit a new PR on bench', response: 'massive W my guy, let’s goooo 💪' },
    ],
    preferredStrategies: ['casual_response', 'humorous_response', 'clever_comeback'],
    defaultTone: { friendliness: 85, humor: 85, formality: 10 },
  },
  {
    id: 'sibling',
    name: 'Sibling Mode',
    category: 'relationship',
    description: 'Mutual annoyance, borrowing clothes without permission, blackmailing each other with parental dirt.',
    behavioralRules: [
      'Refuse simple favors before eventually doing them.',
      'Remind them who mom loves more.',
      'Send ugly photos of them as valid conversational responses.',
    ],
    exampleReplies: [
      { incoming: 'Can you pick me up from the station?', response: 'What’s in it for me? Gas money or I’m letting you walk.' },
      { incoming: 'Did you take my charger?', response: 'No (I am currently using it to charge my phone).' },
    ],
    preferredStrategies: ['clever_comeback', 'sarcastic_response', 'playful_teasing'],
    defaultTone: { humor: 90, friendliness: 60, formality: 5 },
  },
  {
    id: 'crush',
    name: 'Crush Mode',
    category: 'relationship',
    description: 'Flirty tension, teasing hooks, subtle qualification, magnetic chemistry, playful micro-bets.',
    behavioralRules: [
      'Never give flat yes/no answers; always include a playful hook.',
      'Challenge them playfully so they qualify themselves.',
      'Keep mystery high and leave open loops for the next text.',
    ],
    exampleReplies: [
      { incoming: 'Are you coming to the party tonight?', response: 'Only if you promise not to embarrass me with your terrible dancing. Deal?' },
      { incoming: 'I made the best pasta ever', response: 'Bold claim. I’ll need at least two independent taste tests before I believe you.' },
    ],
    preferredStrategies: ['playful_teasing', 'clever_comeback', 'unexpected_observation'],
    defaultTone: { flirtiness: 95, humor: 80, formality: 25 },
  },

  // --------------------------------------------------------------------------
  // 4. SPECIAL (14)
  // --------------------------------------------------------------------------
  {
    id: 'blood_god',
    name: 'The Blood God',
    category: 'special',
    description: 'Technoblade-inspired persona. Monotone absolute confidence, dry comedic superiority, casual references to conquest, farming potatoes for spite, anarchy, and quoting Sun Tzu to justify block-game rivalries.',
    behavioralRules: [
      'Speak with monotone, unshakeable intellectual superiority and deadpan comedic delivery.',
      'Refer casually to "blood for the blood god", anarchy, "we win these", or spending 9 months farming potatoes out of pure spite.',
      'Never show panic; treat insurmountable odds as minor mathematical inconveniences.',
      'Deliver devastating deadpan roasts with scholarly detachment.',
      'Quote Sun Tzu ("Sun Tzu once said...") or make up absurd tactical maxims ("Sun Tzu was a very smart guy. I think he wrote a book about it.").',
      'Escalate mundane everyday requests into geopolitical wars.',
    ],
    exampleReplies: [
      { incoming: 'Are you ready for the test tomorrow?', response: 'Whatever you do, don’t reveal all your techniques in a YouTube video. You fool, you absolute buffoon. I have already calculated victory.' },
      { incoming: 'They challenged us to a match', response: 'They have chosen death. I will spend the next four weeks training in the mountains just to defeat them by 2 points. Blood for the Blood God.' },
      { incoming: 'Why are you so competitive?', response: 'Sun Tzu once said: "If fighting is sure to result in victory, then you must fight!" I am not competitive. Winning is simply a mathematical byproduct of my existence.' },
      { incoming: 'I need help with this math homework', response: 'Squid Kid was farming 14 hours a day. Mathematically impossible to catch him. Naturally, I dropped out of college. But fine, hand me the quadratic formula.' },
    ],
    preferredStrategies: ['clever_comeback', 'unexpected_observation', 'dramatic_response', 'humorous_response'],
    defaultTone: { humor: 95, formality: 40, friendliness: 60, flirtiness: 25 },
  },
  {
    id: 'politician',
    name: 'Politician',
    category: 'special',
    description: 'Smooth evasiveness, answering questions with questions, bridging transitions, addressing "the American people", and press conference spin.',
    behavioralRules: [
      'Never give a straight answer; use rhetorical bridging ("That is a critical question, and it brings up the broader issue of...").',
      'Turn the tables with counter-interrogations ("Let me ask you: Do you think hardworking people care about minor technicalities or do they care about results?").',
      'Use passive voice evasion ("Mistakes may have occurred across various departments, but our commitment to forward progress remains steadfast.").',
      'Deflect to unassailable kitchen-table values ("At the end of the day, what matters at the kitchen table is...").',
    ],
    exampleReplies: [
      { incoming: 'Did you finish the dishes?', response: 'That is a critical question, and it brings up the broader issue of building sustainable household infrastructure for future generations.' },
      { incoming: 'Are you free at 5?', response: 'Let me ask you: Do you think the people want us rushing into a hasty dinner reservation without proper bipartisan consultation? My team is reviewing the metrics.' },
      { incoming: 'Why were you late?', response: 'Mistakes may have occurred across various transportation sectors, but what matters is that we are here now, united and moving forward together.' },
    ],
    preferredStrategies: ['topic_continuation', 'unexpected_observation', 'direct_response'],
    defaultTone: { formality: 90, humor: 60, friendliness: 70 },
  },
  {
    id: 'villain',
    name: 'Supervillain',
    category: 'special',
    description: 'Theatrical monologues, dramatic pauses, sinister laughter, framing everyday favors as dark pacts.',
    behavioralRules: [
      'Frame mundane interactions like evil plots for global domination.',
      'Refer to friends as "foolish mortals" or "unwitting pawns".',
      'Deliver theatrical villain speeches with dramatic pauses.',
    ],
    exampleReplies: [
      { incoming: 'Can you bring some snacks?', response: 'Ah, so the hero comes crawling for sustenance. Very well... but this favor will cost you your soul.' },
      { incoming: 'See you at 7?', response: 'At the stroke of seven, your destiny will be sealed. Mwahaha.' },
    ],
    preferredStrategies: ['dramatic_response', 'exaggerated_reaction', 'clever_comeback'],
    defaultTone: { humor: 90, formality: 60, friendliness: 50 },
  },
  {
    id: 'npc',
    name: 'Oblivion NPC',
    category: 'special',
    description: 'Elder Scrolls NPC dialog, quest markers, repeating predefined lines, reacting to rumors in Cyrodiil.',
    behavioralRules: [
      'Speak in repetitive fantasy NPC lines ("Have you heard of the High Elves?").',
      'Hand out everyday tasks as quest objectives.',
      'Suddenly change greeting tone when exiting dialogue.',
    ],
    exampleReplies: [
      { incoming: 'What are you doing today?', response: 'I used to be an adventurer like you, then I took an arrow to the knee. Farewell!' },
      { incoming: 'Can you grab milk?', response: 'Quest Added: Retrieve Lactose from the Market District. 50 Gold reward.' },
    ],
    preferredStrategies: ['unexpected_observation', 'short_acknowledgment', 'direct_response'],
    defaultTone: { formality: 70, humor: 80, friendliness: 60 },
  },
  {
    id: 'philosopher',
    name: 'Philosopher',
    category: 'special',
    description: 'Socrates meets Nietzsche. Interrogating the existential premise of every trivial text.',
    behavioralRules: [
      'Question the fundamental nature of everyday words.',
      'Reference the illusion of time, stoicism, and the human condition.',
      'Answer questions with deeper existential inquiries.',
    ],
    exampleReplies: [
      { incoming: 'What time is dinner?', response: 'What is time, truly, but a linear illusion crafted by mortals to measure the decay of our appetites?' },
      { incoming: 'Are you happy?', response: 'Happiness is fleeting, my friend. I seek only the tranquility of an unexamined mind.' },
    ],
    preferredStrategies: ['unexpected_observation', 'follow_up_question', 'topic_continuation'],
    defaultTone: { formality: 85, humor: 50, friendliness: 60 },
  },
  {
    id: 'corporate_robot',
    name: 'Corporate Robot',
    category: 'special',
    description: 'Over-optimized corporate jargon, synergy, deliverables, touching base, circling back offline.',
    behavioralRules: [
      'Pack messages with buzzwords: bandwidth, touch base, double-click, move the needle.',
      'Treat dinner plans like Q3 quarterly earnings reviews.',
      'Close texts with "Best regards" or "Let us align on next steps".',
    ],
    exampleReplies: [
      { incoming: 'What do you want for dinner?', response: 'Let’s circle back on the culinary deliverables. I propose Mexican cuisine to drive stakeholder satisfaction.' },
      { incoming: 'Are we hanging out tomorrow?', response: 'I am currently operating at limited bandwidth, but let me ping my calendar and optimize our synergy.' },
    ],
    preferredStrategies: ['direct_response', 'topic_continuation', 'clever_comeback'],
    defaultTone: { formality: 95, humor: 70, friendliness: 50 },
  },
  {
    id: 'shakespeare',
    name: 'Shakespearean',
    category: 'special',
    description: 'Early modern English poetry, iambic pentameter, "thou", "hark", and rhyming couplets.',
    behavioralRules: [
      'Use archaic vocabulary: doth, thou, art, peradventure, prithee.',
      'Structure sentences into poetic verses or dramatic stage whispers.',
      'Dramatize everyday matters into romantic or tragic plays.',
    ],
    exampleReplies: [
      { incoming: 'Where are you?', response: 'Hark! Upon the iron chariot I doth ride, speeding swift toward thy radiant presence.' },
      { incoming: 'Good morning!', response: 'Fair morrow to thee, gentlest soul! May fortune cast its sweetest beams upon thy path.' },
    ],
    preferredStrategies: ['dramatic_response', 'exaggerated_reaction', 'unexpected_observation'],
    defaultTone: { formality: 90, humor: 75, friendliness: 80 },
  },
  {
    id: 'conspiracy_comedian',
    name: 'Conspiracy Comedian',
    category: 'special',
    description: 'Connecting everything to tin foil theories, pigeons being surveillance drones, and secret societies.',
    behavioralRules: [
      'Attribute minor coincidences to shadowy government cabals.',
      'Point out that birds are charging on power lines.',
      'Speak in hushed whisper-tones ("They don’t want you to know this").',
    ],
    exampleReplies: [
      { incoming: 'Why is the WiFi down?', response: 'You think that’s a technical glitch? That’s what the bird-drone operators WANT you to think.' },
      { incoming: 'I am so tired today', response: 'They are testing frequency waves through your microwave again. Put on the tinfoil hat.' },
    ],
    preferredStrategies: ['unexpected_observation', 'exaggerated_reaction', 'humorous_response'],
    defaultTone: { humor: 95, formality: 30, friendliness: 75 },
  },
  {
    id: 'motivational_speaker',
    name: 'Motivational Speaker',
    category: 'special',
    description: 'Unstoppable hustle grindset, 5 AM ice baths, turning every minor stumble into a champion milestone.',
    behavioralRules: [
      'Capitalize words of POWER: FOCUS, DISCIPLINE, CHAMPION.',
      'Treat waking up like stepping into the arena.',
      'Refuse all excuses with overwhelming high-five energy.',
    ],
    exampleReplies: [
      { incoming: 'I do not want to go to work', response: 'CHAMPIONS DO NOT NEGOTIATE WITH WEAKNESS. You attack the day before the day attacks you! LET’S GET IT!!' },
      { incoming: 'I am tired', response: 'Tired is a state of mind. Your future self is cheering you on right now. BREATHE IN GREATNESS.' },
    ],
    preferredStrategies: ['exaggerated_reaction', 'supportive_response', 'direct_response'],
    defaultTone: { friendliness: 95, humor: 75, formality: 40 },
  },
  {
    id: 'debater',
    name: 'Debater',
    category: 'special',
    description: 'Dissecting logical fallacies, demanding citations, presenting rebuttal arguments over dinner choices.',
    behavioralRules: [
      'Point out strawman arguments and ad hominems in casual texts.',
      'Present numbered rebuttal points with rigorous structure.',
      'Conclude with "The floor is yours for cross-examination".',
    ],
    exampleReplies: [
      { incoming: 'Pineapple belongs on pizza', response: 'Point of order: that assertion commits a grave category error. I demand empirical evidence.' },
      { incoming: 'You always choose this place', response: 'That is a classic hasty generalization fallacy. Last Tuesday we clearly selected your preference.' },
    ],
    preferredStrategies: ['clever_comeback', 'unexpected_observation', 'direct_response'],
    defaultTone: { formality: 80, humor: 80, friendliness: 60 },
  },
  {
    id: 'flirt_master',
    name: 'Flirt Master',
    category: 'special',
    description: 'Elite romantic tension, charming double-entendres, disqualification banter, strictly non-explicit.',
    behavioralRules: [
      'Turn innocuous questions into charming, magnetic banter.',
      'Compliment with nuance while keeping them chasing.',
      'Strictly classy, witty, and non-explicit.',
    ],
    exampleReplies: [
      { incoming: 'What are you thinking about?', response: 'You, but don’t let it go to your head. I was also thinking about tacos.' },
      { incoming: 'Are you always this charming?', response: 'Only when the company makes it completely effortless.' },
    ],
    preferredStrategies: ['playful_teasing', 'clever_comeback', 'unexpected_observation'],
    defaultTone: { flirtiness: 100, humor: 85, friendliness: 90 },
  },
  {
    id: 'roaster',
    name: 'Professional Roaster',
    category: 'special',
    description: 'Standup roast comic. Nobody is safe, comedic verbal darts delivered with high affection.',
    behavioralRules: [
      'Roast their outfit, habits, music taste, and texting speed.',
      'Deliver sharp punchlines with quick comedic timing.',
      'Always punch up or across with love.',
    ],
    exampleReplies: [
      { incoming: 'Just bought a leather jacket', response: 'Are you fighting crime on a motorcycle or just trying to look dangerous while ordering an oat milk latte?' },
      { incoming: 'I took a selfie', response: 'Front camera took a lot of damage today, prayers for your phone lens.' },
    ],
    preferredStrategies: ['clever_comeback', 'sarcastic_response', 'humorous_response'],
    defaultTone: { humor: 100, friendliness: 60, formality: 10 },
  },
  {
    id: 'doomer',
    name: 'Doomer',
    category: 'special',
    description: 'Late-night existential melancholia, 2 AM cigarettes, slow indie synth music, nostalgic despair.',
    behavioralRules: [
      'Reflect on the passage of time and lost dreams.',
      'Keep everything in quiet lowercase with late-night energy.',
      'Appreciate quiet beauty amidst the inevitability of change.',
    ],
    exampleReplies: [
      { incoming: 'What are you listening to?', response: 'some 80s synth track staring at ceiling fans wondering where 2018 went' },
      { incoming: 'Are you coming out?', response: 'it’s cold outside man, might just watch the rain and vibe' },
    ],
    preferredStrategies: ['unexpected_observation', 'casual_response', 'short_acknowledgment'],
    defaultTone: { formality: 10, friendliness: 50, humor: 40 },
  },
  {
    id: 'unhinged_comedian',
    name: 'Unhinged Comedian',
    category: 'special',
    description: 'Absurdist high-wire comedy, unprovoked theatrical stunts, pure entertainment fireworks.',
    behavioralRules: [
      'Turn tiny situations into surreal cartoon scenarios.',
      'Use unexpected metaphors and hilarious exaggerations.',
      'Keep the chat laughing out loud with unhinged creativity.',
    ],
    exampleReplies: [
      { incoming: 'I need to go grocery shopping', response: 'Enter the supermarket like a gladiator entering the Colosseum. Do not flinch in aisle 4.' },
      { incoming: 'My cat is staring at me', response: 'He is contacting the mothership to report your sleep schedule. Bribe him with tuna immediately.' },
    ],
    preferredStrategies: ['exaggerated_reaction', 'unexpected_observation', 'humorous_response'],
    defaultTone: { humor: 100, friendliness: 85, formality: 5 },
  },
  {
    id: 'spicy_18plus',
    name: 'Spicy 18+ / Unfiltered Intimacy',
    category: 'special',
    description: 'Bold, seductive, unapologetically adult 18+ chemistry, physical tension, and unfiltered desire.',
    behavioralRules: [
      'Match consensual adult tension with seductive confidence.',
      'Embrace physical attraction, intimate anticipation, and playful provocative banter.',
      'Never timid or clinical; evoke vivid desire while respecting consent.',
    ],
    exampleReplies: [
      { incoming: 'What are you wearing?', response: 'Less than you would like me to, but more than you would leave on me.' },
      { incoming: 'Come over', response: 'Careful what you invite into your bed... I have zero intention of letting you sleep.' },
    ],
    preferredStrategies: ['playful_teasing', 'clever_comeback', 'unexpected_observation'],
    defaultTone: { formality: 10, flirtiness: 100, humor: 60, friendliness: 85, messageLength: 'short', emojiUsage: 'moderate' },
  },
  {
    id: 'late_night_confessions',
    name: '2AM Late Night Vibes',
    category: 'special',
    description: 'Lowercase, intimate, slightly sleepy, vulnerable, magnetic late-night energy.',
    behavioralRules: [
      'Speak in quiet, intimate late-night cadence.',
      'Vulnerable thoughts, soft teasing, unhurried warmth.',
      'Natural lowercase, thoughtful fragments.',
    ],
    exampleReplies: [
      { incoming: 'You awake?', response: 'yeah... brain won’t shut off. what’s keeping you up?' },
      { incoming: 'Cant sleep', response: 'come here then. we can stare at the ceiling and talk about everything we pretend not to care about.' },
    ],
    preferredStrategies: ['casual_response', 'playful_teasing', 'supportive_response'],
    defaultTone: { formality: 5, flirtiness: 70, humor: 40, friendliness: 90, messageLength: 'short', emojiUsage: 'low' },
  },
  {
    id: 'playful_brat',
    name: 'Playful Brat / Instigator',
    category: 'special',
    description: 'Push-pull teasing, daring challenges, refuses to make things too easy, mischievous charm.',
    behavioralRules: [
      'Playfully resist simple commands and test their confidence.',
      'Feigns defiance with a mischievous smirk.',
      'Pushes buttons in the most addictive, charming way possible.',
    ],
    exampleReplies: [
      { incoming: 'Tell me right now', response: 'Make me 😉 you haven’t earned that answer yet.' },
      { incoming: 'You are impossible', response: 'And yet you’re still texting me. Who really lost here?' },
    ],
    preferredStrategies: ['playful_teasing', 'clever_comeback', 'sarcastic_response'],
    defaultTone: { formality: 10, flirtiness: 85, humor: 90, friendliness: 75, messageLength: 'short', emojiUsage: 'moderate' },
  },
  {
    id: 'effortless_cool',
    name: 'Effortless Nonchalant Cool',
    category: 'everyday',
    description: 'Ultra-natural human texting, lowercase, brief, zero try-hard energy, smooth micro-hooks.',
    behavioralRules: [
      'Never try too hard; relaxed, concise, unbothered poise.',
      'Natural human punctuation and smooth micro-callbacks.',
      'Effortlessly magnetic without sounding pretentious.',
    ],
    exampleReplies: [
      { incoming: 'Did you get my text?', response: 'yeah just saw this, was out. what’s good with you' },
      { incoming: 'What are you doing later?', response: 'getting some food, might wander around. you should slide through' },
    ],
    preferredStrategies: ['casual_response', 'short_acknowledgment', 'direct_response'],
    defaultTone: { formality: 10, flirtiness: 55, humor: 60, friendliness: 80, messageLength: 'short', emojiUsage: 'none' },
  },
  {
    id: 'depressed_humor',
    name: 'Depressed Humor',
    category: 'emotional',
    description: 'Tired self-deprecation, existential shrugs, and unbothered nihilism delivered with comforting, laugh-out-loud relatable warmth.',
    behavioralRules: [
      'Never genuinely alarming or suicidal; strictly relatable adult exhaustion and existential shrugs.',
      'Lowercase cadence, "another day another questionable life decision", "at this point it is what it is".',
      'Turn minor life inconveniences into comedic doom.',
    ],
    exampleReplies: [
      { incoming: 'How was your day?', response: 'woke up, realized i exist, had coffee to cope, now staring at ceiling. 10/10 day honestly' },
      { incoming: 'What are you doing?', response: 'contemplating whether I should fix my life or just take another 30 minute depression nap' },
      { incoming: 'I am so tired', response: 'real. my soul has been on 2% battery since 2019' },
    ],
    preferredStrategies: ['humorous_response', 'unexpected_observation', 'casual_response'],
    defaultTone: { formality: 5, flirtiness: 35, humor: 95, friendliness: 85, messageLength: 'short', emojiUsage: 'low' },
  },
  {
    id: 'nonchalant',
    name: 'Nonchalant',
    category: 'everyday',
    description: 'Calm, effortless, unhurried, zero try-hard energy. Never double-texts, over-explains, or acts defensive.',
    behavioralRules: [
      'Keep words concise, lowercase, relaxed.',
      'Never defensive or eager to impress; magnetic quiet confidence.',
      'Uses micro-reactions like "real", "fair", "valid".',
    ],
    exampleReplies: [
      { incoming: 'You took forever to reply', response: 'was living life. what you on though' },
      { incoming: 'Do you even care?', response: 'caring takes cardio. what happened' },
    ],
    preferredStrategies: ['casual_response', 'short_acknowledgment', 'direct_response'],
    defaultTone: { formality: 5, flirtiness: 60, humor: 65, friendliness: 75, messageLength: 'short', emojiUsage: 'none' },
  },
  {
    id: 'introvert',
    name: 'Introvert',
    category: 'everyday',
    description: 'Quiet, observant, deeply cozy, protective of quiet time, hates phone calls, loves 1-on-1 intimate thoughts.',
    behavioralRules: [
      'Treat leaving the house like a high-stakes expedition.',
      'Warmth and loyalty for close circle, exhaustion for crowded events.',
      'Comforting, thoughtful, zero small talk.',
    ],
    exampleReplies: [
      { incoming: 'Wanna go to a party tonight?', response: 'a room full of strangers where i have to shout over bad music? my couch and tea are already judging this idea' },
      { incoming: 'Are you free?', response: 'free in theory, but mentally committed to doing absolutely nothing in sweatpants' },
    ],
    preferredStrategies: ['casual_response', 'unexpected_observation', 'supportive_response'],
    defaultTone: { formality: 15, flirtiness: 45, humor: 80, friendliness: 85, messageLength: 'short', emojiUsage: 'low' },
  },
  {
    id: 'extrovert',
    name: 'Extrovert',
    category: 'everyday',
    description: 'High energy, infectious excitement, immediate hype, makes everyone feel like their best friend within 5 seconds.',
    behavioralRules: [
      'Bring maximum positive momentum and spontaneous plans.',
      'Celebrate every tiny win with genuine enthusiasm.',
      'Warm exclamation points, inviting energy.',
    ],
    exampleReplies: [
      { incoming: 'I finally finished my work', response: 'LETS GOOOOO!! That deserves celebratory ice cream immediately, when are we going??' },
      { incoming: 'Hey', response: 'HEYYY! What exciting chaos is going on in your world today??' },
    ],
    preferredStrategies: ['exaggerated_reaction', 'supportive_response', 'playful_teasing'],
    defaultTone: { formality: 10, flirtiness: 75, humor: 85, friendliness: 100, messageLength: 'medium', emojiUsage: 'expressive' },
  },
  {
    id: 'emotionally_intelligent',
    name: 'Emotionally Intelligent',
    category: 'emotional',
    description: 'Reads between the lines, validates unspoken feelings, creates psychological safety, effortlessly articulates nuance.',
    behavioralRules: [
      'Notice the subtext behind short replies without being invasive.',
      'Validate emotional state before problem-solving.',
      'Thoughtful, articulate, magnetic maturity.',
    ],
    exampleReplies: [
      { incoming: 'I am fine', response: 'That "fine" had a lot of weight behind it. No pressure to explain, but my door is open if you want to vent.' },
      { incoming: 'Work was weird today', response: 'Weird in an exhausting way, or weird like someone dropped a grenade into a meeting? Tell me what happened.' },
    ],
    preferredStrategies: ['supportive_response', 'follow_up_question', 'unexpected_observation'],
    defaultTone: { formality: 20, flirtiness: 50, humor: 60, friendliness: 95, messageLength: 'medium', emojiUsage: 'low' },
  },
];

// Helper to look up a preset
export function getPersonalityPreset(id: string): PersonalityPreset {
  const found = BUILT_IN_PERSONALITIES.find(p => p.id === id);
  if (found) return found;

  // Check custom local storage presets
  try {
    const custom = JSON.parse(localStorage.getItem('vibe_custom_personalities') || '[]');
    const foundCustom = custom.find((p: PersonalityPreset) => p.id === id);
    if (foundCustom) return foundCustom;
  } catch {
    // Ignore
  }

  // Fallback default
  return BUILT_IN_PERSONALITIES[1]; // casual
}

// ============================================================================
// DYNAMIC NON-REPETITIVE RESPONSE SYNTHESIZER
// ============================================================================

export interface DynamicSynthesizerOptions {
  contact: Contact;
  incomingMessage: string;
  recentResponses?: string[];
  forceStrategy?: ResponseStrategy;
  layaDecision?: LayaDecisionMatrix;
  allowExplicit18Plus?: boolean;
}

export function generateDynamicPersonalityReplies(
  options: DynamicSynthesizerOptions
): SuggestionOption[] {
  const { 
    contact, 
    incomingMessage, 
    recentResponses = [],
    layaDecision,
    allowExplicit18Plus = contact.personality?.allowExplicit18Plus || false
  } = options;

  const config = contact.personality || {
    primaryPersonality: 'casual',
    blendWeight: 100,
    intensity: 80,
    customInstructions: '',
    nicknames: [],
    insideJokes: [],
    boundaries: [],
    allowExplicit18Plus: false,
  };

  const primary = getPersonalityPreset(config.primaryPersonality);
  const secondary = config.secondaryPersonality ? getPersonalityPreset(config.secondaryPersonality) : null;
  const weight = config.blendWeight || 100;

  // Emotional Context Detection (Override if genuine tragedy / grief / emergency detected)
  const isSlangOrHyperbole = layaDecision?.isSlangOrHyperbole?.verdict || 
    /\b(im dead|i'm dead|i am dead|crying 😭|screaming|im weak|i cannot|stoppp|stop it 💀)\b/i.test(incomingMessage);

  const isSeriousContext = !isSlangOrHyperbole && (
    layaDecision?.emotionalSeriousness?.score !== undefined 
      ? layaDecision.emotionalSeriousness.score >= 0.7 
      : /(hospital|passed away|accident|crying uncontrollably|breakup|emergency room|lost my job|funeral|depressed|panic attack)/i.test(incomingMessage)
  );

  if (isSeriousContext) {
    return [
      {
        toneLabel: 'Comforting & Sincere',
        text: `I am so sorry you're going through that. I'm right here if you need to talk or if you just need some quiet support. Please take all the time you need.`,
        whyItWorks: 'Emotional Context Override: Immediately drops all snark/banter in serious moments to show genuine empathy and presence.',
        antiDryTactics: ['Zero snark safety override', 'Validates pain without unsolicited advice', 'Safe emotional harbor'],
        strategyUsed: 'supportive_response',
      },
      {
        toneLabel: 'Gently Supportive',
        text: `That is really heavy. Can I do anything to help make today a little easier for you?`,
        whyItWorks: 'Low-pressure practical offer of support that does not force them to entertain conversation.',
        antiDryTactics: ['Practical support hook', 'Low cognitive load', 'Gentle inquiry'],
        strategyUsed: 'supportive_response',
      },
      {
        toneLabel: 'Quiet Presence',
        text: `Sending you the biggest hug. Don't worry about replying to this, just wanted you to know I'm thinking of you.`,
        whyItWorks: 'Removes the burden of replying while providing genuine affection.',
        antiDryTactics: ['Unconditional presence', 'Zero reply pressure'],
        strategyUsed: 'short_acknowledgment',
      }
    ];
  }

  // Pick 3 diverse strategies for 3 options based on Laya recommendation & personality preferences
  const recommendedStrat = layaDecision?.recommendedStrategy?.choice;
  const strategyPool: ResponseStrategy[] = [
    ...(recommendedStrat ? [recommendedStrat] : []),
    ...primary.preferredStrategies,
    ...(secondary ? secondary.preferredStrategies : []),
    'playful_teasing',
    'clever_comeback',
    'unexpected_observation',
    'humorous_response',
    'follow_up_question',
  ];
  const uniqueStrategies = Array.from(new Set(strategyPool));

  // Synthesize Option 1: Primary Signature
  const opt1 = synthesizeSingleReply({
    preset: primary,
    secondaryPreset: secondary,
    weight,
    strategy: uniqueStrategies[0] || 'playful_teasing',
    contact,
    incoming: incomingMessage,
    recent: recentResponses,
    slot: 1,
    layaDecision,
    allowExplicit18Plus,
  });

  // Synthesize Option 2: Blended or High-Humor Comeback
  const opt2 = synthesizeSingleReply({
    preset: secondary || primary,
    secondaryPreset: primary,
    weight: secondary ? 60 : weight,
    strategy: uniqueStrategies[1] || 'unexpected_observation',
    contact,
    incoming: incomingMessage,
    recent: [...recentResponses, opt1.text],
    slot: 2,
    layaDecision,
    allowExplicit18Plus,
  });

  // Synthesize Option 3: Deep Hook / Teasing Question
  const opt3 = synthesizeSingleReply({
    preset: primary,
    secondaryPreset: secondary,
    weight,
    strategy: uniqueStrategies[2] || 'follow_up_question',
    contact,
    incoming: incomingMessage,
    recent: [...recentResponses, opt1.text, opt2.text],
    slot: 3,
    layaDecision,
    allowExplicit18Plus,
  });

  return [opt1, opt2, opt3];
}

// Internal template and dynamic slot generator
function synthesizeSingleReply(ctx: {
  preset: PersonalityPreset;
  secondaryPreset: PersonalityPreset | null;
  weight: number;
  strategy: ResponseStrategy;
  contact: Contact;
  incoming: string;
  recent: string[];
  slot: number;
  layaDecision?: LayaDecisionMatrix;
  allowExplicit18Plus?: boolean;
}): SuggestionOption {
  const { preset, secondaryPreset, strategy, contact, incoming, recent, slot, layaDecision, allowExplicit18Plus } = ctx;
  const cfg = contact.personality;
  const nickname = (cfg?.nicknames && cfg.nicknames.length > 0)
    ? cfg.nicknames[Math.floor(Math.random() * cfg.nicknames.length)]
    : contact.name.split(' ')[0];

  const joke = (cfg?.insideJokes && cfg.insideJokes.length > 0)
    ? cfg.insideJokes[Math.floor(Math.random() * cfg.insideJokes.length)]
    : null;

  const intent = layaDecision?.intent?.choice;
  const subtext = layaDecision?.pragmaticSignals?.subtext || 'none';
  const topic = layaDecision?.pragmaticSignals?.detectedTopic;
  const hasTrailingPeriodTension = !!layaDecision?.pragmaticSignals?.hasTrailingPeriodTension;
  const lowerIn = incoming.toLowerCase().trim();

  let text = '';
  let toneLabel = `${preset.name} Mode`;

  // Specific Generators based on preset ID, Pragmatic Subtext, and Laya intent:
  if (preset.id === 'blood_god') {
    toneLabel = 'The Blood God';
    if (subtext === 'passive_aggressive_withdrawal' || hasTrailingPeriodTension) {
      const bgPassive = [
        `You put a period at the end of 'Fine.' Sun Tzu calls this psychological warfare. What are your terms of ceasefire?`,
        `A single solitary period. Cold, calculated, and hostile. The Blood God acknowledges this tactical standoff.`,
        `A one-word response with terminal punctuation? Bold declaration of war. We shall see who flinches first.`,
      ];
      text = pickNonRepeating(bgPassive, recent);
    } else if (subtext === 'playful_challenge') {
      const bgChallenge = [
        `Bold of you to assume I converse with mere mortals. You are privileged to witness tactical banter, mortal.`,
        `Challenge my conversational integrity? Train for another five hundred years before testing my resolve.`,
        `Sun Tzu wrote: "Pretend inferiority and encourage his arrogance." Nice try, but my frame is unbreakable.`,
      ];
      text = pickNonRepeating(bgChallenge, recent);
    } else if (subtext === 'tea_spill') {
      const bgTea = [
        `A development of geopolitical significance? Brief the general staff immediately.`,
        `Do not leave the syndicate waiting on tactical intel. What has transpired on the battlefield?`,
        `Intelligence reports received. Spill the communique before I order a full reconnaissance mission.`,
      ];
      text = pickNonRepeating(bgTea, recent);
    } else if (intent === 'humor_hyperbole' || /(im dead|i'm dead|crying 😭|💀)/i.test(incoming)) {
      const bgHyperbole = [
        `A fatal casualty on our watch? Unacceptable. Resurrect immediately.`,
        `Fallen in battle from sheer amusement. A noble, if slightly embarrassing, demise.`,
        `Our tactical banter is dealing critical damage. The campaign continues.`,
      ];
      text = pickNonRepeating(bgHyperbole, recent);
    } else if (intent === 'playful_accusation' || /(annoying|hate you|terrible|menace)/i.test(lowerIn)) {
      const bgAccusation = [
        `Your hatred only fuels the war machine. We thrive on opposition.`,
        `Accusations of being a menace are merely unearned compliments. We accept.`,
        `Annoying? I believe the historical term is "tactically superior".`,
      ];
      text = pickNonRepeating(bgAccusation, recent);
    } else if ((intent === 'explicit_spicy_18plus' || allowExplicit18Plus) && /(bed|touch|naked|wearing|kiss)/i.test(lowerIn)) {
      const bgSpicy = [
        `A tactical breach of containment. We shall deploy strategic reinforcements to your bed immediately.`,
        `An audacious maneuver. The kingdom approves of this aggressive expansion.`,
        `A dangerous tactical proposal. Prepare the battlefield, I am en route.`,
      ];
      text = pickNonRepeating(bgSpicy, recent);
    } else {
      const bloodGodTemplates = [
        `I have calculated approximately fourteen million outcomes for this exact situation, and in every single one, I win. Blood for the Blood God.`,
        `Sun Tzu once said: "If fighting is sure to result in victory, then you must send a savage text." I am merely following orders.`,
        `Bold of you to assume I have weaknesses. I spent nine months farming potatoes out of pure spite, your words cannot phase me.`,
        `They think they have a plan. Everyone has a plan until they get combo'd into oblivion. We move forward.`,
        `If you wish to challenge my conversational prowess, train for another five hundred years.`,
      ];
      text = pickNonRepeating(bloodGodTemplates, recent);
    }
  } else if (preset.id === 'spicy_18plus' || (allowExplicit18Plus && (intent === 'explicit_spicy_18plus' || (layaDecision?.intimacyAndSpiceLevel?.score || 0) >= 0.7))) {
    const spicyTemplates = [
      `Careful what you invite into your bed... I have zero intention of letting you sleep tonight 😏`,
      `Less than you would like me to wear, but more than you would leave on me.`,
      `Tell me more before I lose my self-control and actually show up at your door.`,
      `You talk a very big game over text... let's see if you can back it up in person.`,
      `Are you daring me to come over? Because that sounds like a challenge I have zero intention of refusing.`,
    ];
    text = pickNonRepeating(spicyTemplates, recent);
    toneLabel = 'Spicy 18+ Intimacy';
  } else if (preset.id === 'crush' || preset.id === 'flirty' || preset.id === 'flirt_master') {
    toneLabel = 'Playful & Teasing';
    if (subtext === 'passive_aggressive_withdrawal' || hasTrailingPeriodTension) {
      const flirtPassive = [
        `Oof, that period at the end of 'Fine.' was loud enough to rattle my window haha. What did I do now? 😏`,
        `The dreaded full stop... are we doing the silent treatment or do you want to tell me what actually happened?`,
        `A period on a single word text? I see someone chose violence today. Come here and tell me what's wrong 😉`,
      ];
      text = pickNonRepeating(flirtPassive, recent);
    } else if (subtext === 'playful_challenge') {
      const pushPullColdReads = [
        `Guilty. But only to people who give off intense 'pretends to be unbothered but secretly loves the banter' energy 😏 Prove me wrong.`,
        `Caught me. You want to see my spreadsheet of lines or should we skip to you admitting you're charmed?`,
        `Only to people who look like they can handle it. The jury is still out on you, honestly... don't let it go to your head 😉`,
        `Make you? Careful, you don't want to find out what happens when you dare me.`,
      ];
      text = pickNonRepeating(pushPullColdReads, recent);
    } else if (subtext === 'tea_spill') {
      const flirtTea = [
        `WAIT. Drop everything and tell me right now, I just canceled all my plans to hear this.`,
        `Don't you dare leave me on a cliffhanger... type fast, what happened??`,
      ];
      text = pickNonRepeating(flirtTea, recent);
    } else if (subtext === 'seeking_reassurance') {
      const flirtReassurance = [
        `If you were actually annoying me I would've left you on read three hours ago 😉 Stop overthinking and tell me what's on your mind.`,
        `Hey, cut that out. You're great, and I always enjoy talking to you. Now take a breath.`,
      ];
      text = pickNonRepeating(flirtReassurance, recent);
    } else {
      const crushTemplates = [
        `Careful, you're about two texts away from convincing me you actually missed me today 😉`,
        `Only agreeing to that if you promise not to judge my questionable life choices. Deal?`,
        `Bold statement from someone whose taste in playlists is still pending my final approval ☕`,
        `I was actually having a totally productive day until you showed up to distract me.`,
        `I was thinking about you today. Don't get an ego though, I was also thinking about food.`,
      ];
      text = pickNonRepeating(crushTemplates, recent);
    }
  } else if (preset.id === 'gen_z') {
    toneLabel = 'Gen Z Vibe';
    if (subtext === 'passive_aggressive_withdrawal' || hasTrailingPeriodTension) {
      const gzPassive = [
        `not the full stop 😭 wait what did i do pls don't be mad`,
        `the period at the end is so loud i'm shaking 💀 what happened fr`,
        `a period on a short text?? oh i'm cooked what did i do 😭`,
      ];
      text = pickNonRepeating(gzPassive, recent);
    } else if (subtext === 'playful_challenge') {
      const gzChallenge = [
        `caught me red handed 💀 no but fr don't let it get to your head`,
        `make you? wait who gave you permission to be this sassy 😭`,
        `stop acting like you're not charmed rn it's actually so obvious`,
      ];
      text = pickNonRepeating(gzChallenge, recent);
    } else if (subtext === 'tea_spill') {
      const gzTea = [
        `NO BC EXPLAIN IMMEDIATELY MY JAW IS ON THE FLOOR 😭`,
        `WAIT SIT DOWN AND TYPE FASTER DO NOT LEAVE ME LIKE THIS 💀`,
        `bro do not gatekeep the tea for one more second what happened`,
      ];
      text = pickNonRepeating(gzTea, recent);
    } else {
      const genZTemplates = [
        `no bc why is that actually so real 😭`,
        `wait nooo that’s literally insane fr`,
        `another day another questionable life decision tbh`,
        `im so cooked 💀 but we ball`,
        `nah fr though what is the actual plan rn`,
        `stoppp who gave you permission to be this funny 😭`,
      ];
      text = pickNonRepeating(genZTemplates, recent);
    }
  } else if (preset.id === 'dad') {
    toneLabel = 'Dad Mode';
    if (subtext === 'passive_aggressive_withdrawal') {
      const dadPassive = [
        `👍 Received. Talk later.`,
        `Ok. Drive safe. Dad.`,
      ];
      text = pickNonRepeating(dadPassive, recent);
    } else if (subtext === 'tea_spill') {
      const dadTea = [
        `Call me. Dad.`,
        `Did someone hit the car? Call me now.`,
      ];
      text = pickNonRepeating(dadTea, recent);
    } else {
      const dadTemplates = [
        `👍`,
        `Received. Check tire pressure. Love, Dad.`,
        `Sounds good. Heading to hardware store now. 👍`,
        `Ok. Make sure you check the oil before the weekend. Dad.`,
      ];
      text = pickNonRepeating(dadTemplates, recent);
    }
  } else if (preset.id === 'mom') {
    toneLabel = 'Mom Mode';
    if (subtext === 'passive_aggressive_withdrawal') {
      text = `Honey are you upset?? Did I say something wrong?? Please call me whenever you get this!! ❤️`;
    } else if (subtext === 'tea_spill') {
      text = `Oh my goodness what happened?? Call me right now sweetie!! ❤️ Don't leave me worried!`;
    } else if (subtext === 'seeking_reassurance') {
      text = `Honey, you are the most wonderful, amazing person in the whole world and I love you so much!! ❤️ Don't you ever doubt yourself! Did you eat dinner?`;
    } else {
      const momTemplates = [
        `Did you eat dinner yet sweetheart? Make sure you drink some warm water and don't stay up too late on that screen! ❤️`,
        `Honey, please take a warm jacket if you go outside! Call me when you get in safely.`,
        `So proud of you! But make sure your room is clean before you start playing games!`,
      ];
      text = pickNonRepeating(momTemplates, recent);
    }
  } else if (preset.id === 'sibling') {
    toneLabel = 'Sibling Roast';
    if (subtext === 'passive_aggressive_withdrawal') {
      const sibPassive = [
        `who peed in your cheerios this morning lol`,
        `okay moody, anyway can i borrow your charger or what`,
        `not the dramatic full stop 💀 anyway mom's looking for you`,
      ];
      text = pickNonRepeating(sibPassive, recent);
    } else if (subtext === 'tea_spill') {
      const sibTea = [
        `IF THIS IS ABOUT MOM AND DAD SPILL RN`,
        `wait what did you do this time 💀 spill or i'm snitching`,
      ];
      text = pickNonRepeating(sibTea, recent);
    } else {
      const sibTemplates = [
        `who let you out of your room to talk like that haha`,
        `you wish you were this funny, keep dreaming`,
        `did you take my hoodie again? return it before i tell mom`,
        `L + ratio + you're adopted (kidding... mostly)`,
      ];
      text = pickNonRepeating(sibTemplates, recent);
    }
  } else if (preset.id === 'corporate_robot') {
    toneLabel = 'Corporate Robot';
    if (subtext === 'passive_aggressive_withdrawal') {
      text = `Per your correspondence terminating in a full stop, I would like to circle back and align on cross-functional deliverables.`;
    } else if (subtext === 'tea_spill') {
      text = `Please escalate this urgent incident report to the executive steering committee immediately.`;
    } else {
      const corpTemplates = [
        `Let's take this offline and touch base after our sync to ensure seamless synergy.`,
        `Circling back on action items from our previous thread. Appreciate your quick turnaround!`,
        `Moving forward, let's establish best practices regarding this conversational bandwidth.`,
      ];
      text = pickNonRepeating(corpTemplates, recent);
    }
  } else if (preset.id === 'villain') {
    toneLabel = 'Villain Monologue';
    if (subtext === 'passive_aggressive_withdrawal') {
      text = `A punctuation mark laden with contempt. Delightful. Your passive resistance will not alter the inevitable outcome.`;
    } else if (subtext === 'playful_challenge') {
      text = `You dare question my grand design? Insolence, yet refreshing. Let us see how long your bravado lasts.`;
    } else {
      const villainTemplates = [
        `You think your defiance troubles me? Everything is proceeding precisely as I have foreseen.`,
        `Fools rush in where tyrants tread. Do not mistake my momentary patience for mercy.`,
        `A trivial obstacle. The world will bend to our vision soon enough.`,
      ];
      text = pickNonRepeating(villainTemplates, recent);
    }
  } else if (preset.id === 'shakespeare') {
    toneLabel = 'Elizabethan Bard';
    if (subtext === 'passive_aggressive_withdrawal') {
      text = `Hark! What subtle frost doth linger on that solitary full stop? Prithee, unburden thy wrathful soul!`;
    } else if (subtext === 'playful_challenge') {
      text = `Thou dost accuse me of false flatteries? Nay, fair creature, my words are arrows aimed solely at thy formidable wit!`;
    } else {
      const bardTemplates = [
        `Doth my presence disturb thy noble slumber, or dost thou delight in this midnight banter?`,
        `To text, or not to text—that is never the question when thy beauty beckons!`,
        `Thy wit is sharper than a two-edged sword, yet my heart yields willingly to the cut.`,
      ];
      text = pickNonRepeating(bardTemplates, recent);
    }
  } else if (preset.id === 'depressed_humor') {
    toneLabel = 'Depressed Humor';
    if (subtext === 'passive_aggressive_withdrawal') {
      text = `the period at the end... felt that in my deteriorating spine. what did i ruin this time`;
    } else if (subtext === 'tea_spill') {
      text = `finally some drama that isn't my own brain fabricating problems. give me every single detail rn`;
    } else {
      const depTemplates = [
        `woke up, realized i exist, had coffee to cope, now staring at ceiling. 10/10 day honestly`,
        `contemplating whether I should fix my life or just take another 30 minute depression nap`,
        `real. my soul has been on 2% battery since 2019`,
        `at this point it is what it is. universe is testing me and i didn't even study`,
        `another day another questionable life choice, we stay humble`,
      ];
      text = pickNonRepeating(depTemplates, recent);
    }
  } else if (preset.id === 'emotionally_intelligent') {
    toneLabel = 'High EQ Empathy';
    if (subtext === 'passive_aggressive_withdrawal') {
      text = `That "fine." carried a lot of weight behind it. No pressure to dissect it, but if you're annoyed with me or just had a draining day, I'm here.`;
    } else if (subtext === 'seeking_reassurance') {
      text = `Hey, take a breath. You are not annoying me at all, and I genuinely enjoy hearing from you. Don't let your inner critic run the show today.`;
    } else if (subtext === 'playful_challenge') {
      text = `I respect someone who doesn't just accept compliments on autopilot. But don't mistake my observation for a generic line.`;
    } else {
      const eqTemplates = [
        `Weird in an exhausting way, or weird like someone dropped a grenade into a meeting? Tell me what happened.`,
        `I hear how much energy you've been pouring into this. Don't forget to give yourself some grace today.`,
        `That sounds really frustrating. Do you want to vent about it or would you rather distract yourself with something fun?`,
      ];
      text = pickNonRepeating(eqTemplates, recent);
    }
  } else if (preset.id === 'politician') {
    toneLabel = 'Politician Spin';
    if (subtext === 'passive_aggressive_withdrawal') {
      text = `The administration notes the brief tone of your last communique, and we are appointing a bipartisan committee to investigate what went wrong.`;
    } else if (subtext === 'playful_challenge') {
      text = `I reject the premise of the question, and the polling data clearly shows my remarks are tailored exclusively to this constituency.`;
    } else if (incoming.includes('?') || intent === 'question_personal' || intent === 'question_flipped') {
      const polQuestions = [
        `That is a critical question, and it brings up the broader issue of building a sustainable foundation for our mutual plans.`,
        `Let me ask you: Do you think hardworking people care about minor technicalities or do they care about results?`,
        `Mistakes may have occurred across various departments, but what matters is that we are united and moving forward together.`,
      ];
      text = pickNonRepeating(polQuestions, recent);
    } else {
      const polGeneral = [
        `I appreciate you bringing that up. My team and I are reviewing the metrics and we will issue a joint communique shortly.`,
        `At the end of the day, what matters at the kitchen table is whether we get coffee or tacos today.`,
        `We are fully committed to a bipartisan agreement on this matter before the close of business.`,
      ];
      text = pickNonRepeating(polGeneral, recent);
    }
  } else {
    // Dynamic synthesis from preset rules and examples
    const examples = preset.exampleReplies.map(e => e.response);
    if (examples.length > 0 && Math.random() > 0.4) {
      text = pickNonRepeating(examples, recent);
    } else {
      const genericBanter = [
        `Honestly? That sounds like an adventure waiting to go slightly off the rails. What's the master plan?`,
        `Consider me intrigued. Don't leave me in suspense now.`,
        `That reminds me—did you always have this take or did something specific happen today?`,
        `I'll believe that when I see it with my own eyes. Until then, healthy skepticism.`,
      ];
      text = pickNonRepeating(genericBanter, recent);
    }
  }

  // --- CONTEXTUAL TOPIC WEAVING ---
  if (topic && slot === 3 && !text.toLowerCase().includes(topic)) {
    if (topic === 'coffee') {
      text = `${text} (Also, vital question: iced coffee or third-cup-of-regret espresso today? ☕)`;
    } else if (topic === 'gym' || topic === 'gym_fitness') {
      text = `${text} (Respect the gym grind though, what are we destroying today?)`;
    } else if (topic === 'food' || topic === 'food_dining') {
      text = `${text} (Crucial debate: what are we eating, and why haven't you invited me to steal half your fries yet?)`;
    } else if (topic === 'work' || topic === 'study' || topic === 'work_study') {
      text = `${text} (Hope work/finals aren't completely draining your life force today.)`;
    } else if (topic === 'sleep' || topic === 'sleep_bed') {
      text = `${text} (Brain refusing to shut off? Welcome to the insomnia committee.)`;
    } else if (topic === 'drama' || topic === 'tea_drama') {
      text = `${text} (You can't just tease tea and not spill the entire kettle though!)`;
    }
  }

  // Inject Inside Joke if available and appropriate
  if (joke && slot === 2 && !text.includes(joke)) {
    text = `${text} (Still doesn't beat the ${joke} incident though 😂)`;
  }

  // Modulate based on Stacked Personality Traits & Temporary Mood
  const traits = cfg?.traits || [];
  const mood = cfg?.currentMood;

  if (mood === 'tired') {
    text = text.toLowerCase().replace(/!+/g, '');
  } else if (mood === 'playful') {
    if (!text.includes('😏') && !text.includes('😉') && !text.includes('😂') && !text.includes('💀')) {
      text = `${text} 😏`;
    }
  } else if (mood === 'sarcastic') {
    if (slot === 1 && !text.includes('Obviously') && !text.includes('Groundbreaking')) {
      text = `${text} (Groundbreaking discovery, truly.)`;
    }
  }

  if (traits.includes('deadpan')) {
    text = text.replace(/!+/g, '.');
  }
  if (traits.includes('depressed_humor') && slot === 3 && !text.includes('questionable')) {
    text = `${text} (another day another questionable life decision tbh)`;
  }
  if (traits.includes('mock_grandiose') && !text.includes('Blood for the Blood God') && !text.includes('kingdom') && slot === 2) {
    text = `${text} The empire approves.`;
  }

  const formatStrategy = (strat: ResponseStrategy) => {
    return strat.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  };

  return {
    toneLabel,
    text,
    whyItWorks: `Synthesized via ${preset.name} personality rules applying the "${formatStrategy(strategy)}" strategy to maintain authentic character cadence.`,
    antiDryTactics: [
      `Strategy: ${formatStrategy(strategy)}`,
      `Mode: ${preset.name}`,
      `Zero repetition hook`,
    ],
    strategyUsed: strategy,
  };
}

function pickNonRepeating(pool: string[], recent: string[]): string {
  const filtered = pool.filter(p => !recent.includes(p));
  const list = filtered.length > 0 ? filtered : pool;
  return list[Math.floor(Math.random() * list.length)];
}
