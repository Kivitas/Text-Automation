import React from 'react';
import { SuggestionOption } from '../../types';
import { Crown, Flame, Smile, Compass, Check, Copy, Zap } from 'lucide-react';

interface SuggestionCardItemProps {
  opt: SuggestionOption;
  idx: number;
  isSelected: boolean;
  isCopied: boolean;
  onSelect: () => void;
  onCopy: (e: React.MouseEvent) => void;
}

export const SuggestionCardItem: React.FC<SuggestionCardItemProps> = ({
  opt,
  idx,
  isSelected,
  isCopied,
  onSelect,
  onCopy,
}) => {
  const getOptionBadgeStyle = (toneLabel: SuggestionOption['toneLabel']) => {
    if (toneLabel.includes('Blood God') || toneLabel.includes('Tactical')) {
      return {
        icon: <Crown className="w-4 h-4 text-rose-400" />,
        cardBorder: 'hover:border-rose-500/60 focus:border-rose-500',
        selectedBorder: 'border-rose-500 bg-rose-950/30 shadow-glow-pink ring-1 ring-rose-500/40',
        badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/40 font-extrabold',
      };
    }

    switch (toneLabel) {
      case 'Playful & Teasing':
        return {
          icon: <Flame className="w-4 h-4 text-pink-400" />,
          cardBorder: 'hover:border-pink-500/60 focus:border-pink-500',
          selectedBorder: 'border-pink-500 bg-pink-950/20 shadow-glow-pink',
          badgeClass: 'bg-pink-500/10 text-pink-300 border-pink-500/30',
        };
      case 'Smooth & Chill':
        return {
          icon: <Smile className="w-4 h-4 text-cyan-400" />,
          cardBorder: 'hover:border-cyan-500/60 focus:border-cyan-500',
          selectedBorder: 'border-cyan-500 bg-cyan-950/20 shadow-glow-cyan',
          badgeClass: 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30',
        };
      case 'Deep & Connecting':
      default:
        return {
          icon: <Compass className="w-4 h-4 text-violet-400" />,
          cardBorder: 'hover:border-violet-500/60 focus:border-violet-500',
          selectedBorder: 'border-violet-500 bg-violet-950/20 shadow-glow-amber',
          badgeClass: 'bg-violet-500/10 text-violet-300 border-violet-500/30',
        };
    }
  };

  const style = getOptionBadgeStyle(opt.toneLabel);

  return (
    <div
      onClick={onSelect}
      className={`p-4 rounded-2xl border transition-all cursor-pointer relative ${
        isSelected 
          ? style.selectedBorder 
          : 'bg-slate-900/70 border-slate-800/80 hover:bg-slate-900 ' + style.cardBorder
      }`}
    >
      {/* Option Header & Tone Label */}
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="p-1 rounded-lg bg-slate-800/80">
            {style.icon}
          </div>
          <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${style.badgeClass}`}>
            {opt.toneLabel}
          </span>
          {opt.strategyUsed && (
            <span className="hidden sm:inline-block text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md bg-slate-950 text-slate-300 border border-slate-700/60">
              Strategy: {opt.strategyUsed.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')}
            </span>
          )}
          {isSelected && (
            <span className="text-[10px] font-bold text-fuchsia-400 bg-fuchsia-500/10 px-2 py-0.5 rounded-full border border-fuchsia-500/20">
              Active Draft
            </span>
          )}
        </div>

        {/* Quick Copy Button */}
        <button
          type="button"
          onClick={onCopy}
          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-300 hover:text-white text-xs transition-all"
          title="Copy to clipboard"
        >
          {isCopied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-emerald-400 text-[11px] font-semibold">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-[11px]">Copy</span>
            </>
          )}
        </button>
      </div>

      {/* Reply Text Preview */}
      <p className="text-sm sm:text-base font-medium text-slate-100 mb-3 pl-1 leading-snug">
        "{opt.text}"
      </p>

      {/* Why It Works & Tactics */}
      <div className="bg-slate-950/70 rounded-xl p-3 border border-slate-800/60 space-y-2">
        <div className="text-xs text-slate-300">
          <span className="font-semibold text-slate-200">Why this works: </span>
          {opt.whyItWorks}
        </div>

        {/* Tactics Chips */}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {opt.antiDryTactics.map((tactic, tIdx) => (
            <span 
              key={tIdx} 
              className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700/80 text-slate-300"
            >
              <Zap className="w-2.5 h-2.5 text-amber-400" />
              {tactic}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};
