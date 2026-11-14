import React, { useState, useEffect } from 'react';
import { HeuristicRule, LayaDecisionMatrix } from '../../types';
import { layaEngine } from '../../lib/layaEngine';
import { 
  Cpu, 
  Flame, 
  Check, 
  Copy, 
  AlertCircle 
} from 'lucide-react';

function isSafeClientRegex(pattern: string): boolean {
  if (!pattern || pattern.length > 200) return false;
  // Reject nested quantifiers e.g. (a+)+, (a*)*, (a+){2,}
  if (/\([^)]*([*+]|\{\d+,?\d*\})\s*\)\s*([*+]|\{\d+,?\d*\})/.test(pattern)) return false;
  // Reject consecutive quantifiers e.g. a++, a*+
  if (/([*+?])\s*([*+?])/.test(pattern)) return false;
  // Reject alternations inside repeated groups e.g. (a|a)+ or (foo|foobar)*
  if (/\([^)]*\|[^)]*\)\s*([*+]|\{\d+,?\d*\})/.test(pattern)) return false;
  return true;
}

interface HeuristicsSandboxPanelProps {
  heuristics: HeuristicRule[];
}

export const HeuristicsSandboxPanel: React.FC<HeuristicsSandboxPanelProps> = ({ heuristics }) => {
  const [testInput, setTestInput] = useState<string>('');
  const [debouncedInput, setDebouncedInput] = useState<string>('');
  const [copiedTemplate, setCopiedTemplate] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedInput(testInput.slice(0, 1000));
    }, 200);
    return () => clearTimeout(timer);
  }, [testInput]);

  // Evaluate Laya System-1 Decision Matrix in Sandbox
  const layaResult: LayaDecisionMatrix | null = React.useMemo(() => {
    const trimmed = debouncedInput.trim();
    if (!trimmed) return null;
    return layaEngine.evaluateCalibratedLocal(trimmed);
  }, [debouncedInput]);

  // Evaluate matching rule in Sandbox with Laya intent boost
  const testMatchingRule: HeuristicRule | null = React.useMemo(() => {
    const trimmed = debouncedInput.trim();
    if (!trimmed) return null;

    const activeRules = heuristics
      .filter(r => r.enabled)
      .sort((a, b) => {
        const aBoost = layaResult && a.targetIntent === layaResult.intent.choice ? 50 : 0;
        const bBoost = layaResult && b.targetIntent === layaResult.intent.choice ? 50 : 0;
        return (b.priority + bBoost) - (a.priority + aBoost);
      });

    for (const rule of activeRules) {
      try {
        if (layaResult && rule.targetIntent && layaResult.intent.choice === rule.targetIntent && layaResult.intent.confidence >= 0.85) {
          return rule;
        }
        if (rule.isRegex) {
          if (!isSafeClientRegex(rule.pattern)) continue;
          if (new RegExp(rule.pattern, 'i').test(trimmed)) {
            return rule;
          }
        } else {
          if (trimmed.toLowerCase().includes(rule.pattern.toLowerCase())) {
            return rule;
          }
        }
      } catch {
        // Ignore invalid regex
      }
    }
    return null;
  }, [debouncedInput, heuristics, layaResult]);

  const handleCopySample = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedTemplate(text);
    setTimeout(() => setCopiedTemplate(null), 2000);
  };

  const quickTestSamples = [
    { label: 'Slang "I\'m dead 💀"', text: "I'm dead 💀" },
    { label: 'Passive-Aggressive "Fine."', text: 'Fine. Have fun.' },
    { label: 'Frame Test "bet you say that"', text: 'bet you say that to every girl 😏' },
    { label: 'Tea Spill "WAIT BRO"', text: 'WAIT BRO YOU WONT BELIEVE WHAT JUST HAPPENED' },
    { label: 'Reassurance "i look so bad"', text: 'ugh i look so awful today you prob hate me' },
    { label: 'Dry "k"', text: 'k' },
    { label: 'Spicy 18+', text: 'come over to my bed' },
    { label: 'Playful Accusation', text: 'you are so annoying lol' },
    { label: 'Late Night "u up?"', text: 'you up?' },
    { label: 'Ping-Pong "wbu?"', text: 'good, wbu?' },
  ];

  return (
    <div className="glass-card p-5 border-fuchsia-900/40 bg-gradient-to-br from-slate-900/90 via-slate-950 to-slate-900/90 shadow-xl space-y-3 relative overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-fuchsia-500/20 text-fuchsia-400 border border-fuchsia-500/30">
            <Cpu className="w-4 h-4 animate-pulse" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
              <span>Laya Intent × Situation × Personality Sandbox</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-fuchsia-500/20 text-fuchsia-300 font-mono font-normal">
                convaiinnovations/laya
              </span>
            </h3>
            <p className="text-[11px] text-slate-400">
              Instant System-1 decision matrix: Intent (Choice), Situation (Choice), Spice (Score), Slang/18+ (Noul) & Multi-Persona Previews
            </p>
          </div>
        </div>
      </div>

      {/* Input & Quick Chips */}
      <div className="space-y-2">
        <div className="relative">
          <input
            type="text"
            value={testInput}
            onChange={(e) => setTestInput(e.target.value)}
            placeholder="Type an incoming message e.g. 'I\'m dead 💀', 'come over to my bed', 'k', 'wyd'..."
            className="w-full bg-slate-950/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-fuchsia-500 focus:ring-1 focus:ring-fuchsia-500 font-medium transition-all"
          />
          {testInput && (
            <button
              onClick={() => setTestInput('')}
              className="absolute right-3 top-2.5 text-xs text-slate-400 hover:text-white"
            >
              Clear
            </button>
          )}
        </div>

        {/* Quick preset chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
          <span className="text-[11px] text-slate-400 mr-1 flex-shrink-0">Presets:</span>
          {quickTestSamples.map((sample) => (
            <button
              key={sample.label}
              type="button"
              onClick={() => setTestInput(sample.text)}
              className="px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700/50 text-[11px] font-medium whitespace-nowrap transition-all"
            >
              {sample.label}
            </button>
          ))}
        </div>
      </div>

      {/* Laya Matrix & Match Result Display */}
      {testInput.trim() && layaResult && (
        <div className="space-y-3 pt-2 animate-fade-in">
          {/* Laya System-1 Primitive Grid */}
          <div className="rounded-xl p-3.5 bg-slate-950 border border-fuchsia-500/30 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-fuchsia-300">
                  Laya Telemetry Primitives
                </span>
                <span className="text-[10px] font-mono text-slate-400 px-2 py-0.5 rounded-full bg-slate-900 border border-slate-800">
                  {layaResult.routing.model} • {layaResult.routing.latencyMs}ms
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[10px]">
                {layaResult.pragmaticSignals?.subtext && layaResult.pragmaticSignals.subtext !== 'none' && (
                  <span className={`px-2 py-0.5 rounded-full font-bold border ${
                    layaResult.pragmaticSignals.subtext === 'passive_aggressive_withdrawal'
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse'
                      : layaResult.pragmaticSignals.subtext === 'playful_challenge'
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : layaResult.pragmaticSignals.subtext === 'tea_spill'
                      ? 'bg-violet-500/20 text-violet-300 border-violet-500/40'
                      : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  }`}>
                    Subtext: {layaResult.pragmaticSignals.subtext.replace(/_/g, ' ')}
                  </span>
                )}
                {layaResult.pragmaticSignals?.hasTrailingPeriodTension && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-950/80 text-rose-300 border border-rose-800 font-mono text-[9px]">
                    ⚠️ Trailing Period Tension
                  </span>
                )}
                {layaResult.isExplicit18Plus.verdict && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40 font-bold flex items-center gap-1">
                    <Flame className="w-3 h-3 text-rose-400 animate-pulse" />
                    18+ Spicy Escalation
                  </span>
                )}
                {layaResult.isSlangOrHyperbole.verdict && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 font-semibold">
                    Slang Hyperbole (P={Math.round(layaResult.isSlangOrHyperbole.noul * 100)}%) — Not Sadness
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {/* Intent Choice */}
              <div className="p-2 rounded-lg bg-slate-900/90 border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 block mb-0.5">Intent</span>
                <div className="font-bold text-white flex items-center justify-between">
                  <span className="capitalize">{layaResult.intent.choice.replace(/_/g, ' ')}</span>
                  <span className="text-[10px] font-mono text-fuchsia-400">
                    {Math.round(layaResult.intent.confidence * 100)}%
                  </span>
                </div>
              </div>

              {/* Situation Choice */}
              <div className="p-2 rounded-lg bg-slate-900/90 border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 block mb-0.5">Situation</span>
                <div className="font-bold text-white flex items-center justify-between">
                  <span className="capitalize">{layaResult.situation.choice.replace(/_/g, ' ')}</span>
                  <span className="text-[10px] font-mono text-cyan-400">
                    {Math.round(layaResult.situation.confidence * 100)}%
                  </span>
                </div>
              </div>

              {/* Strategy Choice */}
              <div className="p-2 rounded-lg bg-slate-900/90 border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 block mb-0.5">Recommended Strategy</span>
                <div className="font-bold text-emerald-300 capitalize truncate">
                  {layaResult.recommendedStrategy.choice.replace(/_/g, ' ')}
                </div>
              </div>

              {/* Spice & Intimacy Score */}
              <div className="p-2 rounded-lg bg-slate-900/90 border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 block mb-0.5">Spice & Intimacy</span>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-pink-300 capitalize truncate">
                    {layaResult.intimacyAndSpiceLevel.levelLabel.replace(/_/g, ' ')}
                  </span>
                  <span className="text-[10px] font-mono text-pink-400 ml-1">
                    {Math.round(layaResult.intimacyAndSpiceLevel.score * 100)}%
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Heuristic Rule Result */}
          {testMatchingRule ? (
            <div className="p-4 rounded-xl bg-slate-950/90 border border-emerald-500/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-400 animate-ping" />
                  <span className="text-xs font-bold text-emerald-400 uppercase tracking-wide">
                    Rule Matched:
                  </span>
                  <span className="text-xs font-extrabold text-white">
                    {testMatchingRule.name}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-900 text-fuchsia-400 border border-fuchsia-500/30">
                    Priority: P{testMatchingRule.priority}
                  </span>
                  <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-md bg-slate-900 text-cyan-400 border border-cyan-500/30">
                    Context: {testMatchingRule.triggerContext.replace('_', ' ')}
                  </span>
                </div>
              </div>

              <div className="text-xs text-slate-300">
                <span className="text-slate-400 font-semibold">Tactic: </span>
                {testMatchingRule.explanation}
              </div>

              {/* Response Template Preview */}
              <div className="space-y-1.5 pt-1">
                <span className="text-[11px] uppercase font-bold text-slate-400 block tracking-wider">
                  Instant Output Templates ({testMatchingRule.responseTemplates.length})
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {testMatchingRule.responseTemplates.map((tpl, i) => (
                    <div 
                      key={i}
                      className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 flex items-start justify-between gap-2 text-xs text-slate-200 group hover:border-slate-700"
                    >
                      <span className="italic leading-relaxed">"{tpl}"</span>
                      <button
                        type="button"
                        onClick={() => handleCopySample(tpl)}
                        className="p-1 rounded text-slate-400 hover:text-white flex-shrink-0"
                        title="Copy template"
                      >
                        {copiedTemplate === tpl ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-slate-950/80 border border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-200">
              <AlertCircle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-amber-300">No Deterministic Regex Matched: </span>
                Laya will route this message using <strong className="text-white">{layaResult.recommendedStrategy.choice.replace(/_/g, ' ')}</strong> into the Dynamic Personality Synthesizer.
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
