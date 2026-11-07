import React, { useState } from 'react';
import { HeuristicRule } from '../types';
import { HeuristicsSandboxPanel } from './heuristics/HeuristicsSandboxPanel';
import { RuleListCard } from './heuristics/RuleListCard';
import { 
  Brain, 
  Plus, 
  Search 
} from 'lucide-react';

interface HeuristicsManagerProps {
  heuristics: HeuristicRule[];
  onToggleRule: (id: string) => void;
  onAddRule: (rule: HeuristicRule) => void;
  onDeleteRule?: (id: string) => void;
}

export const HeuristicsManager: React.FC<HeuristicsManagerProps> = ({
  heuristics,
  onToggleRule,
  onAddRule,
  onDeleteRule,
}) => {
  const [filterContext, setFilterContext] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // New Rule Form State
  const [name, setName] = useState('');
  const [pattern, setPattern] = useState('');
  const [isRegex, setIsRegex] = useState(true);
  const [triggerContext, setTriggerContext] = useState<HeuristicRule['triggerContext']>('dry_recovery');
  const [explanation, setExplanation] = useState('');
  const [templates, setTemplates] = useState('');
  const [priority, setPriority] = useState(80);

  const filteredRules = heuristics.filter(rule => {
    const matchesContext = filterContext === 'all' || rule.triggerContext === filterContext;
    const matchesSearch = 
      rule.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      rule.pattern.toLowerCase().includes(searchQuery.toLowerCase()) ||
      rule.explanation.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesContext && matchesSearch;
  });

  const handleCreateRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !pattern.trim() || !templates.trim()) return;

    const newRule: HeuristicRule = {
      id: 'h-' + Date.now(),
      name: name.trim(),
      pattern: pattern.trim(),
      isRegex,
      triggerContext,
      applicableStages: ['talking_stage', 'crush', 'dating'],
      explanation: explanation.trim() || 'Custom anti-dry trigger response.',
      responseTemplates: templates.split('\n').map(t => t.trim()).filter(t => t.length > 0),
      priority,
      enabled: true,
    };

    onAddRule(newRule);
    setShowAddModal(false);
    // Reset form
    setName('');
    setPattern('');
    setExplanation('');
    setTemplates('');
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-20">
      
      {/* Top Header Card */}
      <div className="glass-card p-5 border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Brain className="w-5 h-5 text-fuchsia-400" />
            <h2 className="text-xl font-extrabold text-white tracking-tight">
              Anti-Dry Rules & Heuristics Engine
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Deterministic zero-latency conversational hooks that trigger before LLM calls to defuse dry replies
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 hover:from-fuchsia-500 hover:to-pink-500 text-white text-xs font-bold shadow-md transition-all self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>Add Custom Heuristic</span>
          </button>
        </div>
      </div>

      {/* 1. Laya Intent × Situation × Personality Sandbox Panel */}
      <HeuristicsSandboxPanel heuristics={heuristics} />

      {/* 2. Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search triggers, regex patterns, or explanations..."
            className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-fuchsia-500"
          />
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1 overflow-x-auto w-full sm:w-auto pb-1">
          {[
            { id: 'all', label: `All (${heuristics.length})` },
            { id: 'dry_recovery', label: 'Dry Recovery' },
            { id: 'question_returned', label: 'Ping-Pong Flip' },
            { id: 'closer', label: 'Graceful Closer' },
            { id: 'general', label: 'Banter / Tease' },
          ].map(f => (
            <button
              key={f.id}
              onClick={() => setFilterContext(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                filterContext === f.id
                  ? 'bg-fuchsia-600 text-white shadow'
                  : 'bg-slate-900 text-slate-400 hover:bg-slate-800 border border-slate-800'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3. Rules Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredRules.map((rule) => (
          <RuleListCard
            key={rule.id}
            rule={rule}
            deleteConfirmId={deleteConfirmId}
            setDeleteConfirmId={setDeleteConfirmId}
            onToggleRule={onToggleRule}
            onDeleteRule={onDeleteRule}
          />
        ))}
      </div>

      {/* Add Custom Heuristic Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative w-full max-w-lg bg-slate-900 rounded-2xl border border-slate-800 p-6 shadow-2xl space-y-4">
            <h3 className="text-lg font-bold text-white">Create Custom Anti-Dry Heuristic</h3>
            
            <form onSubmit={handleCreateRule} className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">Rule Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Dry Laugh Defuser"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-fuchsia-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">Trigger Context</label>
                  <select
                    value={triggerContext}
                    onChange={(e) => setTriggerContext(e.target.value as any)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-fuchsia-500"
                  >
                    <option value="dry_recovery">Dry Recovery</option>
                    <option value="question_returned">Question Returned</option>
                    <option value="closer">Late Night Closer</option>
                    <option value="compliment">Compliment Re-direct</option>
                    <option value="general">General Banter</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">Priority (1-100)</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={priority}
                    onChange={(e) => setPriority(parseInt(e.target.value) || 50)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-fuchsia-500"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-300">Matching Pattern</label>
                  <label className="flex items-center gap-1.5 text-xs text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isRegex}
                      onChange={(e) => setIsRegex(e.target.checked)}
                      className="rounded accent-fuchsia-500"
                    />
                    <span>Is Regular Expression</span>
                  </label>
                </div>
                <input
                  type="text"
                  required
                  value={pattern}
                  onChange={(e) => setPattern(e.target.value)}
                  placeholder="e.g. ^(k|lol|haha)$"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-pink-300 font-mono focus:outline-none focus:border-fuchsia-500"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">Tactical Explanation</label>
                <input
                  type="text"
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                  placeholder="Why does this reply work and keep high chemistry?"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-fuchsia-500"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">Response Templates (1 per line)</label>
                <textarea
                  required
                  rows={3}
                  value={templates}
                  onChange={(e) => setTemplates(e.target.value)}
                  placeholder="Template option 1&#10;Template option 2"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-slate-100 focus:outline-none focus:border-fuchsia-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 text-xs font-bold text-white shadow-md transition-all"
                >
                  Save Heuristic Rule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
