import React from 'react';
import { HeuristicRule } from '../../types';
import { Trash2 } from 'lucide-react';

interface RuleListCardProps {
  rule: HeuristicRule;
  deleteConfirmId: string | null;
  setDeleteConfirmId: (id: string | null) => void;
  onToggleRule: (id: string) => void;
  onDeleteRule?: (id: string) => void;
}

export const RuleListCard: React.FC<RuleListCardProps> = ({
  rule,
  deleteConfirmId,
  setDeleteConfirmId,
  onToggleRule,
  onDeleteRule,
}) => {
  return (
    <div
      className={`glass-card p-5 border transition-all flex flex-col justify-between ${
        rule.enabled 
          ? 'border-slate-800 hover:border-slate-700' 
          : 'border-slate-900 opacity-60 bg-slate-950/40'
      }`}
    >
      <div>
        {/* Rule Header */}
        <div className="flex items-start justify-between gap-3 mb-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white tracking-tight">{rule.name}</h3>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-slate-950 text-fuchsia-400 border border-fuchsia-900/40">
                P{rule.priority}
              </span>
            </div>
            <span className="text-[11px] text-slate-400 font-medium capitalize">
              Context: {rule.triggerContext.replace('_', ' ')}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Delete Button */}
            {onDeleteRule && (
              <>
                {deleteConfirmId === rule.id ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteRule(rule.id);
                        setDeleteConfirmId(null);
                      }}
                      className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmId(null)}
                      className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px]"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmId(rule.id)}
                    className="p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition-all"
                    title="Delete Rule"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}

            {/* Enable / Disable Toggle */}
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={rule.enabled}
                onChange={() => onToggleRule(rule.id)}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-fuchsia-600"></div>
            </label>
          </div>
        </div>

        {/* Pattern Box */}
        <div className="bg-slate-950/80 rounded-xl p-2.5 border border-slate-800/80 font-mono text-xs text-pink-300 my-2 flex items-center justify-between">
          <span className="truncate">Pattern: <code className="text-slate-100">{rule.pattern}</code></span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-800 uppercase font-bold">
            {rule.isRegex ? 'Regex' : 'Exact'}
          </span>
        </div>

        {/* Explanation */}
        <p className="text-xs text-slate-300 mb-3 leading-relaxed">
          {rule.explanation}
        </p>

        {/* Response Templates Preview */}
        <div className="space-y-1.5">
          <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
            Sample Responses ({rule.responseTemplates.length})
          </span>
          <div className="space-y-1">
            {rule.responseTemplates.slice(0, 2).map((tpl, tIdx) => (
              <div key={tIdx} className="text-xs text-slate-200 bg-slate-900/60 p-2 rounded-lg border border-slate-800/60 italic">
                "{tpl}"
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Applicable Stages */}
      <div className="flex flex-wrap gap-1 mt-3 pt-3 border-t border-slate-800/60">
        {rule.applicableStages.map(st => (
          <span key={st} className="text-[10px] px-2 py-0.5 rounded-md bg-slate-950 text-slate-400 border border-slate-800 capitalize">
            {st.replace('_', ' ')}
          </span>
        ))}
      </div>
    </div>
  );
};
