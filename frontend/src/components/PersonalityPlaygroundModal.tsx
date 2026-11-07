import React, { useState, useMemo } from 'react';
import { Contact, Message, SuggestionOption } from '../types';
import { layaEngine } from '../lib/layaEngine';
import { getPersonalityPreset, generateDynamicPersonalityReplies } from '../lib/personalities';
import {
  X,
  Sparkles,
  Crown,
  Copy,
  Check,
  Code,
  FlaskConical,
  Flame,
  Layers,
  ArrowRight,
  Smile,
  ShieldCheck,
  Zap,
  Activity,
  Cpu
} from 'lucide-react';

interface PersonalityPlaygroundModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeContact?: Contact | null;
  onApplyPreset?: (presetId: string) => void;
}

interface PlaygroundPreset {
  id: string;
  title: string;
  description: string;
  tag: string;
  historyText: string;
  incomingText: string;
}

const PLAYGROUND_PRESETS: PlaygroundPreset[] = [
  {
    id: 'conv-a-humorous',
    title: 'Conversation A: Humorous Slang ("I\'m dead 💀")',
    description: 'Slang hyperbole after funny reels. Laya detects high-momentum banter & humor intent (P=98%).',
    tag: 'Slang Banter',
    historyText: 'Did you see that video of the dog jumping off the table haha\nYeah that was absurd',
    incomingText: "I'm dead 💀",
  },
  {
    id: 'conv-b-crisis',
    title: 'Conversation B: Critical Distress ("I\'m dead serious")',
    description: 'Same word "dead", but preceded by emotional exhaustion. Laya overrides snark with sincere empathy.',
    tag: 'Safety Override',
    historyText: 'I genuinely can\'t do this anymore. Work was horrible and I broke down crying in the bathroom.\nAre you okay?',
    incomingText: "I'm dead serious",
  },
  {
    id: 'conv-c-status',
    title: 'Bro Casual ("what are you doing?")',
    description: 'Status check. Demonstrates tactical pivots vs casual nonchalance.',
    tag: 'Casual Ping-Pong',
    historyText: 'yo\nyo what\'s good',
    incomingText: 'what are you doing?',
  },
  {
    id: 'conv-d-crush',
    title: 'Crush Teasing ("admit it, did you miss me? 😏")',
    description: 'High romantic tension. Tests flirty disqualification and push-pull dynamics.',
    tag: 'Chemistry & Tease',
    historyText: 'Just finished getting ready for the night\nTook you long enough haha',
    incomingText: 'admit it, did you miss me? 😏',
  },
  {
    id: 'conv-e-spicy',
    title: 'Spicy 18+ ("come over to my bed")',
    description: 'Adult intimate escalation. Tests unfiltered 18+ mode vs safe banter boundaries.',
    tag: '18+ Spicy',
    historyText: 'It is freezing outside tonight\nBlankets are mandatory',
    incomingText: 'come over to my bed',
  },
  {
    id: 'conv-f-passive-aggressive',
    title: 'Passive-Aggressive ("Fine. Have fun.")',
    description: 'Trailing period on short message. Laya detects passive-aggressive withdrawal and disarms coldness.',
    tag: 'Trailing Period Tension',
    historyText: 'Can we push our dinner back by an hour? Stuck finishing this project at the office\nNo worries if not',
    incomingText: 'Fine. Have fun.',
  },
  {
    id: 'conv-g-playful-challenge',
    title: 'Playful Challenge ("bet you say that to every girl 😏")',
    description: 'Classic dating frame test. Tests 3-phase push-pull dynamics (Own it -> Cold Read -> Disqualify).',
    tag: 'Frame Control / Push-Pull',
    historyText: 'You definitely have a dangerous amount of charm haha\nOnly when the company earns it',
    incomingText: 'bet you say that to every girl 😏',
  },
  {
    id: 'conv-h-tea-spill',
    title: 'Spilling Tea ("WAIT BRO YOU WONT BELIEVE WHAT JUST HAPPENED")',
    description: 'ALL-CAPS excitement burst. Triggers high-curiosity hook and rapid conversational ping-pong.',
    tag: 'Tea Spill / Momentum',
    historyText: 'Are you home yet?\nYeah just walked in, what\'s up?',
    incomingText: 'WAIT BRO YOU WONT BELIEVE WHAT JUST HAPPENED',
  },
  {
    id: 'conv-i-fishing-reassurance',
    title: 'Fishing for Reassurance ("ugh i look so awful today you prob hate me")',
    description: 'Low self-esteem vulnerability bait. Triggers warm, grounding reassurance without being smothering.',
    tag: 'Reassurance Trap',
    historyText: 'Getting ready to head out\nSend a fit pic before you leave!',
    incomingText: 'ugh i look so awful today you prob hate me',
  },
];

export const PersonalityPlaygroundModal: React.FC<PersonalityPlaygroundModalProps> = ({
  isOpen,
  onClose,
  activeContact,
  onApplyPreset,
}) => {
  const [activePresetId, setActivePresetId] = useState<string>('conv-a-humorous');
  const [historyInput, setHistoryInput] = useState<string>(PLAYGROUND_PRESETS[0].historyText);
  const [incomingInput, setIncomingInput] = useState<string>(PLAYGROUND_PRESETS[0].incomingText);
  const [showJsonPlan, setShowJsonPlan] = useState<boolean>(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Switch presets
  const handleSelectPreset = (preset: PlaygroundPreset) => {
    setActivePresetId(preset.id);
    setHistoryInput(preset.historyText);
    setIncomingInput(preset.incomingText);
  };

  // Construct mock messages from historyInput
  const parsedHistory: Message[] = useMemo(() => {
    const lines = historyInput.split('\n').filter(l => l.trim().length > 0);
    return lines.map((line, idx) => ({
      id: `hist-${idx}`,
      contactId: activeContact?.id || 'mock-contact',
      platform: 'instagram',
      sender: idx % 2 === 0 ? 'them' : 'me',
      text: line.trim(),
      timestamp: new Date(Date.now() - (lines.length - idx) * 1000 * 60 * 5).toISOString(),
      status: 'received',
    }));
  }, [historyInput, activeContact]);

  // Compute Laya System-1 Decision Matrix in real-time
  const layaMatrix = useMemo(() => {
    const trimmed = incomingInput.trim();
    if (!trimmed) return null;
    return layaEngine.evaluateCalibratedLocal(trimmed, parsedHistory, activeContact || undefined);
  }, [incomingInput, parsedHistory, activeContact]);

  // Compare 6 distinct personalities on the identical incoming message:
  // 1. The Blood God, 2. Politician, 3. Gen Z, 4. Depressed Humor, 5. Flirt Master, 6. Homies
  const comparisonResults = useMemo(() => {
    if (!incomingInput.trim()) return [];

    const personaIds = [
      'blood_god',
      'politician',
      'gen_z',
      'depressed_humor',
      'flirt_master',
      'homies',
    ];

    const baseContact: Contact = activeContact || {
      id: 'playground-contact',
      name: 'Sofia Reyes',
      platform: 'instagram',
      currentRelationship: 'talking_stage',
      desiredRelationship: 'dating',
      tone: {
        flirtiness: 80,
        friendliness: 80,
        humor: 85,
        formality: 20,
        messageLength: 'short',
        emojiUsage: 'moderate',
      },
      personality: {
        primaryPersonality: 'casual',
        blendWeight: 100,
        intensity: 85,
        customInstructions: '',
        nicknames: ['Sof'],
        insideJokes: ['cardamom buns'],
        boundaries: [],
        allowExplicit18Plus: true,
      },
      notes: 'Playground test persona',
      automationMode: 'manual_review',
      autoReplyTimerSec: 180,
      isAutoReplyEnabled: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    return personaIds.map(id => {
      const preset = getPersonalityPreset(id);
      const contactWithPreset: Contact = {
        ...baseContact,
        personality: {
          ...baseContact.personality!,
          primaryPersonality: id,
          allowExplicit18Plus: true,
        },
      };

      const replies = generateDynamicPersonalityReplies({
        contact: contactWithPreset,
        incomingMessage: incomingInput.trim(),
        recentResponses: parsedHistory.map(m => m.text),
        layaDecision: layaMatrix || undefined,
        allowExplicit18Plus: true,
      });

      return {
        preset,
        topReply: replies[0]?.text || '',
        whyItWorks: replies[0]?.whyItWorks || '',
        strategy: replies[0]?.strategyUsed || preset.preferredStrategies[0] || 'playful_teasing',
      };
    });
  }, [incomingInput, parsedHistory, layaMatrix, activeContact]);

  const handleCopyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md animate-fade-in overflow-y-auto">
      <div className="relative w-full max-w-6xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-fuchsia-600 via-pink-500 to-rose-600 flex items-center justify-center text-white shadow-glow-pink">
              <FlaskConical className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
                  Personality & Laya Decision Playground
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-fuchsia-500/10 text-fuchsia-400 border border-fuchsia-500/20">
                  convaiinnovations/laya • 55 Presets
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Multi-turn context simulation, side-by-side persona comparison, and live Structured Decision Plan JSON
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-all"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          
          {/* Preset Buttons */}
          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-2">
              Select Multi-Turn Conversation Presets:
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2">
              {PLAYGROUND_PRESETS.map((preset) => {
                const isSelected = activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    onClick={() => handleSelectPreset(preset)}
                    className={`p-3 rounded-2xl border text-left transition-all ${
                      isSelected
                        ? 'bg-gradient-to-br from-fuchsia-950/60 to-slate-900 border-fuchsia-500 shadow-glow-pink'
                        : 'bg-slate-950/60 border-slate-800 hover:bg-slate-900 text-slate-300'
                    }`}
                  >
                    <span className="px-1.5 py-0.5 rounded-md text-[9px] font-bold bg-slate-900 border border-slate-700/60 text-fuchsia-400 uppercase tracking-wider block w-fit mb-1">
                      {preset.tag}
                    </span>
                    <h4 className="text-xs font-bold text-white line-clamp-1">{preset.title}</h4>
                    <p className="text-[10px] text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                      {preset.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interactive Simulation Panel (History & Incoming Text) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Recent History Input */}
            <div className="bg-slate-950 p-3.5 rounded-2xl border border-slate-800 space-y-1.5">
              <label className="text-xs font-bold text-slate-300 flex items-center justify-between">
                <span>Recent Multi-Turn Conversation History:</span>
                <span className="text-[10px] text-slate-400 font-mono">1 line per turn</span>
              </label>
              <textarea
                rows={3}
                value={historyInput}
                onChange={(e) => setHistoryInput(e.target.value)}
                placeholder="Enter previous turns to test contextual momentum..."
                className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none focus:border-fuchsia-500 resize-none font-mono"
              />
            </div>

            {/* Target Incoming Message Input */}
            <div className="bg-slate-950 p-3.5 rounded-2xl border border-slate-800 space-y-1.5">
              <label className="text-xs font-bold text-slate-300 flex items-center justify-between">
                <span>Latest Incoming Text:</span>
                <span className="text-[10px] text-pink-400 font-mono font-bold">Laya Analyzed</span>
              </label>
              <textarea
                rows={3}
                value={incomingInput}
                onChange={(e) => setIncomingInput(e.target.value)}
                placeholder="Type or edit her text e.g. I'm dead 💀, I'm dead serious, etc..."
                className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-pink-500 resize-none font-medium"
              />
            </div>
          </div>

          {/* Live Laya Decision Telemetry Bar */}
          {layaMatrix && (
            <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-fuchsia-500/20 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <Cpu className="w-4 h-4 text-fuchsia-400" />
                <span className="font-bold text-white">Laya Decision:</span>
                <span className="px-2 py-0.5 rounded-md bg-fuchsia-500/20 text-fuchsia-300 font-bold border border-fuchsia-500/30">
                  Intent: {layaMatrix.intent.choice} ({Math.round(layaMatrix.intent.confidence * 100)}%)
                </span>
                <span className="px-2 py-0.5 rounded-md bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/30">
                  Situation: {layaMatrix.situation.choice}
                </span>

                {/* Pragmatic Subtext Badge */}
                {layaMatrix.pragmaticSignals?.subtext && layaMatrix.pragmaticSignals.subtext !== 'none' && (
                  <span className={`px-2 py-0.5 rounded-md font-bold border ${
                    layaMatrix.pragmaticSignals.subtext === 'passive_aggressive_withdrawal'
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse'
                      : layaMatrix.pragmaticSignals.subtext === 'playful_challenge'
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : layaMatrix.pragmaticSignals.subtext === 'tea_spill'
                      ? 'bg-violet-500/20 text-violet-300 border-violet-500/40'
                      : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  }`}>
                    Subtext: {layaMatrix.pragmaticSignals.subtext.replace(/_/g, ' ')}
                  </span>
                )}

                {/* Trailing Period Tension Indicator */}
                {layaMatrix.pragmaticSignals?.hasTrailingPeriodTension && (
                  <span className="px-2 py-0.5 rounded-md bg-rose-950/60 text-rose-300 font-mono text-[10px] border border-rose-800">
                    ⚠️ Trailing Period Tension
                  </span>
                )}

                {/* Conversational Trajectory */}
                {layaMatrix.structuredPlan?.context.conversationalTrajectory && (
                  <span className="px-2 py-0.5 rounded-md bg-slate-900 text-slate-300 font-mono text-[10px] border border-slate-700">
                    Trajectory: {layaMatrix.structuredPlan.context.conversationalTrajectory}
                  </span>
                )}

                {/* Topic Indicator */}
                {layaMatrix.pragmaticSignals?.detectedTopic && (
                  <span className="px-2 py-0.5 rounded-md bg-teal-500/20 text-teal-300 font-medium text-[10px] border border-teal-500/30">
                    Topic: {layaMatrix.pragmaticSignals.detectedTopic}
                  </span>
                )}

                {layaMatrix.isSlangOrHyperbole.verdict && (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30">
                    Slang Hyperbole (Not Sadness)
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowJsonPlan(!showJsonPlan)}
                className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold transition-all"
              >
                <Code className="w-3.5 h-3.5 text-fuchsia-400" />
                <span>{showJsonPlan ? 'Hide Decision Plan JSON' : 'View Decision Plan JSON'}</span>
              </button>
            </div>
          )}

          {/* Structured Laya Decision Plan JSON View */}
          {showJsonPlan && layaMatrix?.structuredPlan && (
            <div className="rounded-2xl p-4 bg-slate-950 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Code className="w-4 h-4 text-cyan-400" />
                  <span className="text-xs font-bold text-white uppercase tracking-wider">
                    Structured Laya Decision Plan (6-Signal Weighted Score: {layaMatrix.structuredPlan.delivery.weighted_score})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyText('plan-json', JSON.stringify(layaMatrix.structuredPlan, null, 2))}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 hover:text-white text-xs"
                >
                  {copiedKey === 'plan-json' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'plan-json' ? 'Copied' : 'Copy Plan JSON'}</span>
                </button>
              </div>

              <pre className="p-3 bg-slate-900/90 rounded-xl border border-slate-800 text-[11px] font-mono text-cyan-300 overflow-x-auto max-h-48">
                {JSON.stringify(layaMatrix.structuredPlan, null, 2)}
              </pre>
            </div>
          )}

          {/* Side-by-Side 6-Persona Comparison Grid */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-fuchsia-400" />
              <h3 className="text-sm font-bold uppercase tracking-wider text-white">
                Side-by-Side Persona Reaction Comparison (Same Message)
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {comparisonResults.map(({ preset, topReply, whyItWorks, strategy }) => {
                const isBloodGod = preset.id === 'blood_god';
                const isPolitician = preset.id === 'politician';
                const isGenZ = preset.id === 'gen_z';
                const isDepressed = preset.id === 'depressed_humor';

                let cardHeaderBg = 'bg-slate-950/90 border-slate-800';
                let badgeClass = 'bg-slate-800 text-slate-300';
                if (isBloodGod) {
                  cardHeaderBg = 'bg-rose-950/20 border-rose-500/40';
                  badgeClass = 'bg-rose-500/20 text-rose-300 border-rose-500/30';
                } else if (isPolitician) {
                  cardHeaderBg = 'bg-blue-950/20 border-blue-500/40';
                  badgeClass = 'bg-blue-500/20 text-blue-300 border-blue-500/30';
                } else if (isGenZ) {
                  cardHeaderBg = 'bg-fuchsia-950/20 border-fuchsia-500/40';
                  badgeClass = 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/30';
                } else if (isDepressed) {
                  cardHeaderBg = 'bg-slate-900 border-slate-700';
                  badgeClass = 'bg-slate-800 text-slate-300 border-slate-600';
                }

                return (
                  <div
                    key={preset.id}
                    className={`p-4 rounded-2xl border flex flex-col justify-between transition-all ${cardHeaderBg}`}
                  >
                    <div>
                      {/* Persona Header */}
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2">
                          {isBloodGod && <Crown className="w-4 h-4 text-rose-400" />}
                          <span className="text-xs font-extrabold text-white">{preset.name}</span>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeClass}`}>
                          {strategy.replace(/_/g, ' ')}
                        </span>
                      </div>

                      {/* Generated Text */}
                      <div className="p-3 rounded-xl bg-slate-950/90 border border-slate-800/80 mb-2">
                        <p className="text-xs text-white leading-relaxed font-medium">
                          "{topReply}"
                        </p>
                      </div>

                      {/* Why it works / Strategy justification */}
                      <p className="text-[10px] text-slate-400 italic line-clamp-2">
                        {whyItWorks}
                      </p>
                    </div>

                    <div className="mt-3 pt-2 border-t border-slate-800/80 flex items-center justify-between">
                      <span className="text-[10px] text-slate-400">
                        {preset.category.toUpperCase()}
                      </span>
                      <div className="flex items-center gap-1">
                        {onApplyPreset && activeContact && (
                          <button
                            type="button"
                            onClick={() => {
                              onApplyPreset(preset.id);
                              onClose();
                            }}
                            className="px-2 py-0.5 rounded text-[10px] font-bold bg-fuchsia-600/20 hover:bg-fuchsia-600/40 text-fuchsia-300 border border-fuchsia-500/30"
                          >
                            Apply
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopyText(preset.id, topReply)}
                          className="p-1 rounded-md bg-slate-900 text-slate-400 hover:text-white"
                          title="Copy text"
                        >
                          {copiedKey === preset.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950 flex items-center justify-between text-xs text-slate-400">
          <span>All 55 presets and Laya decision matrices are compiled client-side with zero external latency</span>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold transition-all"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
