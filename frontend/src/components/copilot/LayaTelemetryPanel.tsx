import React, { useState } from 'react';
import { LayaDecisionMatrix } from '../../types';
import { 
  Cpu, 
  Zap, 
  Flame, 
  Activity, 
  Wand2, 
  Code, 
  ChevronUp, 
  ChevronDown, 
  Check, 
  Copy, 
  AlertCircle, 
  Sparkles 
} from 'lucide-react';

interface LayaTelemetryPanelProps {
  layaAnalysis: LayaDecisionMatrix;
  onOpenPlayground: () => void;
}

export const LayaTelemetryPanel: React.FC<LayaTelemetryPanelProps> = ({
  layaAnalysis,
  onOpenPlayground,
}) => {
  const [showPlanJson, setShowPlanJson] = useState(false);
  const [copiedPlan, setCopiedPlan] = useState(false);

  return (
    <div className="rounded-2xl p-4 bg-slate-950/80 border border-fuchsia-500/20 shadow-inner relative overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pb-2.5 border-b border-slate-800/80">
        <div className="flex items-center gap-2">
          <Cpu className="w-4 h-4 text-fuchsia-400" />
          <span className="text-xs font-bold uppercase tracking-wider text-fuchsia-300">
            Laya System-1 Decision Matrix
          </span>
          <span className="text-[10px] font-mono text-slate-400 px-2 py-0.5 rounded-full bg-slate-900 border border-slate-800">
            {layaAnalysis.routing.engine === 'laya-neural-router' ? 'Neural' : 'Calibrated'}
            {' • '}{layaAnalysis.routing.model} • {layaAnalysis.routing.latencyMs}ms
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {layaAnalysis.pragmaticSignals?.subtext && layaAnalysis.pragmaticSignals.subtext !== 'none' && (
            <span className={`px-2 py-0.5 rounded-full font-bold border flex items-center gap-1 ${
              layaAnalysis.pragmaticSignals.subtext === 'passive_aggressive_withdrawal'
                ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse'
                : layaAnalysis.pragmaticSignals.subtext === 'playful_challenge'
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                : layaAnalysis.pragmaticSignals.subtext === 'tea_spill'
                ? 'bg-violet-500/20 text-violet-300 border-violet-500/40'
                : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
            }`}>
              <Zap className="w-3 h-3 text-current" />
              Subtext: {layaAnalysis.pragmaticSignals.subtext.replace(/_/g, ' ')}
            </span>
          )}
          {layaAnalysis.pragmaticSignals?.hasTrailingPeriodTension && (
            <span className="px-2 py-0.5 rounded-full bg-rose-950/80 text-rose-300 border border-rose-700/60 font-mono text-[10px]">
              ⚠️ Trailing Period Tension
            </span>
          )}
          {layaAnalysis.isExplicit18Plus.verdict && (
            <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40 font-bold flex items-center gap-1">
              <Flame className="w-3 h-3 text-rose-400 animate-pulse" />
              18+ Spicy Escalation
            </span>
          )}
          {layaAnalysis.isSlangOrHyperbole.verdict && (
            <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 font-medium">
              Slang Hyperbole (P={Math.round(layaAnalysis.isSlangOrHyperbole.noul * 100)}%)
            </span>
          )}
        </div>
      </div>

      {/* Primitives Grid: Choice, Score, Noul */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        {/* Intent Choice */}
        <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800/90">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block mb-1">
            Message Intent
          </span>
          <div className="font-bold text-slate-100 flex items-center justify-between">
            <span className="capitalize">{layaAnalysis.intent.choice.replace(/_/g, ' ')}</span>
            <span className="text-[10px] font-mono text-fuchsia-400">
              {Math.round(layaAnalysis.intent.confidence * 100)}%
            </span>
          </div>
        </div>

        {/* Situation Choice */}
        <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800/90">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block mb-1">
            Situation
          </span>
          <div className="font-bold text-slate-100 flex items-center justify-between">
            <span className="capitalize">{layaAnalysis.situation.choice.replace(/_/g, ' ')}</span>
            <span className="text-[10px] font-mono text-cyan-400">
              {Math.round(layaAnalysis.situation.confidence * 100)}%
            </span>
          </div>
        </div>

        {/* Spice & Intimacy Score */}
        <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800/90">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block mb-1">
            Spice & Intimacy
          </span>
          <div className="flex items-center justify-between">
            <span className="font-bold text-pink-300 capitalize truncate">
              {layaAnalysis.intimacyAndSpiceLevel.levelLabel.replace(/_/g, ' ')}
            </span>
            <span className="text-[10px] font-mono text-pink-400 ml-1">
              {Math.round(layaAnalysis.intimacyAndSpiceLevel.score * 100)}%
            </span>
          </div>
          <div className="w-full bg-slate-800 rounded-full h-1 mt-1.5 overflow-hidden">
            <div
              className="bg-gradient-to-r from-pink-500 to-rose-500 h-1 rounded-full transition-all"
              style={{ width: `${Math.round(layaAnalysis.intimacyAndSpiceLevel.score * 100)}%` }}
            />
          </div>
        </div>

        {/* Recommended Strategy Choice */}
        <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800/90">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block mb-1">
            Recommended Strategy
          </span>
          <div className="font-bold text-emerald-300 capitalize truncate">
            {layaAnalysis.recommendedStrategy.choice.replace(/_/g, ' ')}
          </div>
        </div>
      </div>

      {/* Multi-Turn Context & Structured Decision Plan */}
      {layaAnalysis.structuredPlan && (
        <div className="mt-3 pt-3 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1">
                <Activity className="w-3 h-3 text-cyan-400" />
                Multi-Turn Context & 6-Signal Plan
              </span>
              <span className="text-[10px] font-mono text-cyan-300 px-2 py-0.5 rounded-full bg-cyan-950/60 border border-cyan-800/60">
                Weighted Score: {Math.round(layaAnalysis.structuredPlan.delivery.weighted_score * 100)}%
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={onOpenPlayground}
                className="text-[11px] font-bold text-fuchsia-300 hover:text-fuchsia-200 bg-fuchsia-500/10 hover:bg-fuchsia-500/20 px-2.5 py-1 rounded-lg border border-fuchsia-500/30 flex items-center gap-1 transition-all"
              >
                <Wand2 className="w-3 h-3 text-fuchsia-400" />
                Compare in Playground
              </button>
              <button
                onClick={() => setShowPlanJson(!showPlanJson)}
                className="text-[10px] font-mono text-slate-400 hover:text-slate-200 flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 border border-slate-800"
              >
                <Code className="w-3 h-3 text-slate-400" />
                <span>{showPlanJson ? 'Hide JSON' : 'Inspect JSON'}</span>
                {showPlanJson ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            </div>
          </div>

          {/* Context Summary & Active Rule */}
          <div className="text-xs text-slate-300 bg-slate-900/60 rounded-xl p-2.5 border border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
            <div className="flex-1">
              <span className="text-slate-400 text-[11px] font-semibold">Context Flow: </span>
              <span className="text-slate-200 text-xs">
                Stage: {layaAnalysis.structuredPlan.context.conversation_stage} • Trajectory: {layaAnalysis.structuredPlan.context.conversationalTrajectory || 'banter_loop'} • Energy: {layaAnalysis.structuredPlan.context.energyRatio || 1.0}x
                {layaAnalysis.structuredPlan.context.extractedTopic && ` • Topic: ${layaAnalysis.structuredPlan.context.extractedTopic}`}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {layaAnalysis.structuredPlan.response_strategy.pushPullDynamic && (
                <span className="text-[10px] font-mono font-bold text-amber-300 px-2 py-0.5 rounded-md bg-amber-950/40 border border-amber-900/60">
                  {layaAnalysis.structuredPlan.response_strategy.pushPullDynamic.replace(/_/g, ' ')}
                </span>
              )}
              <span className="text-[10px] font-mono font-bold text-pink-300 px-2 py-0.5 rounded-md bg-pink-950/40 border border-pink-900/60 whitespace-nowrap">
                {layaAnalysis.structuredPlan.response_strategy.type.replace(/_/g, ' ')}
              </span>
            </div>
          </div>

          {/* Pragmatic Subtext Coaching Banner */}
          {layaAnalysis.structuredPlan.context.detectedSubtext === 'passive_aggressive_withdrawal' && (
            <div className="mt-2 p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-start gap-2 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-rose-300">Passive-Aggressive Subtext Detected: </span>
                Trailing period on short text signals boundary setting or cold withdrawal. Copilot avoids defensive escalation or submissive apologizing, executing playful disarming banter to restore conversational safety.
              </div>
            </div>
          )}

          {layaAnalysis.structuredPlan.context.detectedSubtext === 'playful_challenge' && (
            <div className="mt-2 p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-start gap-2 text-xs text-amber-200">
              <Zap className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-amber-300">Playful Challenge / Frame Test: </span>
                She is testing your frame ("bet you say that to everyone"). Copilot applies 3-phase push-pull dynamics: Acknowledge & Own it → Cold Read → Disqualify.
              </div>
            </div>
          )}

          {layaAnalysis.structuredPlan.context.detectedSubtext === 'tea_spill' && (
            <div className="mt-2 p-2.5 rounded-xl bg-violet-500/15 border border-violet-500/30 flex items-start gap-2 text-xs text-violet-200">
              <Sparkles className="w-4 h-4 text-violet-400 flex-shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-violet-300">Spilling Tea / Urgent Momentum: </span>
                High enthusiasm or drama burst detected. Copilot matches conversational investment with immediate curiosity hooks and zero friction.
              </div>
            </div>
          )}

          {/* Emotional Override Banner if Triggered */}
          {layaAnalysis.structuredPlan.personality.temporary_override && (
            <div className="mt-2 p-2 rounded-lg bg-rose-500/20 border border-rose-500/40 flex items-center gap-2 text-xs text-rose-200">
              <Flame className="w-4 h-4 text-rose-400 flex-shrink-0 animate-pulse" />
              <div>
                <span className="font-bold">Emotional Override Triggered: </span>
                Temporary strategy set to {layaAnalysis.structuredPlan.personality.temporary_override.replace(/_/g, ' ')} (Critical emotional distress priority).
              </div>
            </div>
          )}

          {/* 6-Signal Score Breakdown Badges */}
          <div className="mt-2 grid grid-cols-3 sm:grid-cols-6 gap-1 text-[10px] text-center font-mono">
            <div className="p-1 rounded bg-slate-900/80 border border-slate-800/80 text-slate-300">
              <span className="text-[9px] text-slate-400 block">Intent (25%)</span>
              <span className="font-bold text-fuchsia-400 capitalize truncate block">{layaAnalysis.structuredPlan.intent.primary.replace(/_/g, ' ')}</span>
            </div>
            <div className="p-1 rounded bg-slate-900/80 border border-slate-800/80 text-slate-300">
              <span className="text-[9px] text-slate-400 block">Context (25%)</span>
              <span className="font-bold text-cyan-400 capitalize truncate block">{layaAnalysis.structuredPlan.context.situation.replace(/_/g, ' ')}</span>
            </div>
            <div className="p-1 rounded bg-slate-900/80 border border-slate-800/80 text-slate-300">
              <span className="text-[9px] text-slate-400 block">Rel (20%)</span>
              <span className="font-bold text-emerald-400 block">Fam {layaAnalysis.structuredPlan.relationship.familiarity}/10</span>
            </div>
            <div className="p-1 rounded bg-slate-900/80 border border-slate-800/80 text-slate-300">
              <span className="text-[9px] text-slate-400 block">Emotion (15%)</span>
              <span className="font-bold text-rose-400 capitalize block">{layaAnalysis.structuredPlan.context.seriousness}</span>
            </div>
            <div className="p-1 rounded bg-slate-900/80 border border-slate-800/80 text-slate-300">
              <span className="text-[9px] text-slate-400 block">Persona (10%)</span>
              <span className="font-bold text-violet-400 capitalize truncate block">{layaAnalysis.structuredPlan.personality.base_mode}</span>
            </div>
            <div className="p-1 rounded bg-slate-900/80 border border-slate-800/80 text-slate-300">
              <span className="text-[9px] text-slate-400 block">History (5%)</span>
              <span className="font-bold text-amber-400 capitalize truncate block">{layaAnalysis.structuredPlan.personality.active_mood}</span>
            </div>
          </div>

          {/* Expandable JSON block */}
          {showPlanJson && (
            <div className="mt-2.5 p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono relative">
              <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-slate-800/80">
                <span className="text-[11px] text-slate-400">structuredPlan: StructuredDecisionPlan</span>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(JSON.stringify(layaAnalysis.structuredPlan, null, 2));
                    setCopiedPlan(true);
                    setTimeout(() => setCopiedPlan(false), 2000);
                  }}
                  className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-[10px] text-slate-300 flex items-center gap-1 border border-slate-700"
                >
                  {copiedPlan ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-slate-400" />}
                  <span>{copiedPlan ? 'Copied' : 'Copy JSON'}</span>
                </button>
              </div>
              <pre className="max-h-48 overflow-y-auto text-[11px] text-slate-300 whitespace-pre-wrap">
                {JSON.stringify(layaAnalysis.structuredPlan, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
