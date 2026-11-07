import React, { useState } from 'react';
import { PersonalityPreset, PersonalityCategory, ResponseStrategy, Contact } from '../types';
import { BUILT_IN_PERSONALITIES, getPersonalityPreset } from '../lib/personalities';
import { getVpsEndpoint, getAuthHeaders } from '../lib/supabase';
import { 
  X, 
  Sparkles, 
  Crown, 
  Plus, 
  Search, 
  Check, 
  Flame, 
  BookOpen, 
  Edit3, 
  Smile, 
  ShieldCheck, 
  Zap,
  Tag,
  Copy
} from 'lucide-react';

interface PersonalityLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeContact?: Contact | null;
  onSelectPersonalityForContact?: (presetId: string, isSecondary?: boolean) => void;
}

export const PersonalityLibraryModal: React.FC<PersonalityLibraryModalProps> = ({
  isOpen,
  onClose,
  activeContact,
  onSelectPersonalityForContact,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [customPresets, setCustomPresets] = useState<PersonalityPreset[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('vibe_custom_personalities') || '[]');
    } catch {
      return [];
    }
  });

  const [expandedPresetId, setExpandedPresetId] = useState<string | null>('blood_god');
  const [appliedToast, setAppliedToast] = useState<string | null>(null);

  // New Custom Preset Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<PersonalityCategory>('custom');
  const [newDescription, setNewDescription] = useState('');
  const [newRules, setNewRules] = useState('');
  const [newExampleIn, setNewExampleIn] = useState('');
  const [newExampleOut, setNewExampleOut] = useState('');

  if (!isOpen) return null;

  const allPresets = [...customPresets, ...BUILT_IN_PERSONALITIES];

  const filteredPresets = allPresets.filter(p => {
    const matchesCat = selectedCategory === 'all' || p.category === selectedCategory;
    const matchesQuery = 
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.id.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesQuery;
  });

  const handleApplyPreset = (presetId: string, isSecondary: boolean = false) => {
    if (onSelectPersonalityForContact) {
      onSelectPersonalityForContact(presetId, isSecondary);
      const name = getPersonalityPreset(presetId).name;
      setAppliedToast(`Applied "${name}" as ${isSecondary ? 'Secondary' : 'Primary'} to ${activeContact?.name || 'Contact'}!`);
      setTimeout(() => setAppliedToast(null), 2500);
    }
  };

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newDescription.trim()) return;

    const newPreset: PersonalityPreset = {
      id: 'custom-' + Date.now(),
      name: newName.trim(),
      category: newCategory,
      description: newDescription.trim(),
      behavioralRules: newRules.split('\n').map(r => r.trim()).filter(r => r.length > 0),
      exampleReplies: [
        {
          incoming: newExampleIn.trim() || 'Hey what are you up to?',
          response: newExampleOut.trim() || 'Just plotting world domination, the usual.',
        }
      ],
      preferredStrategies: ['clever_comeback', 'playful_teasing'],
      isCustom: true,
    };

    const updated = [newPreset, ...customPresets];
    setCustomPresets(updated);
    localStorage.setItem('vibe_custom_personalities', JSON.stringify(updated));

    // Sync to VPS backend if online
    try {
      const vpsUrl = getVpsEndpoint();
      await fetch(`${vpsUrl}/api/personalities`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(newPreset),
      });
    } catch {
      // offline fallback
    }

    setShowCreateModal(false);
    setNewName('');
    setNewDescription('');
    setNewRules('');
    setNewExampleIn('');
    setNewExampleOut('');
  };

  const getCategoryColor = (cat: PersonalityCategory) => {
    switch (cat) {
      case 'special': return 'bg-rose-500/10 text-rose-400 border-rose-500/20';
      case 'relationship': return 'bg-pink-500/10 text-pink-400 border-pink-500/20';
      case 'emotional': return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
      case 'everyday': return 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20';
      case 'custom': return 'bg-violet-500/10 text-violet-400 border-violet-500/20';
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 animate-fade-in">
      <div className="relative w-full max-w-5xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-fuchsia-600 via-pink-500 to-rose-600 flex items-center justify-center text-white shadow-glow-pink">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
                  Personality Library & Studio
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-fuchsia-500/10 text-fuchsia-400 border border-fuchsia-500/20">
                  {BUILT_IN_PERSONALITIES.length} Built-in Presets
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Browse behavioral rules, Technoblade-inspired "The Blood God", relationship modes, and editable presets
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowCreateModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 hover:from-fuchsia-500 hover:to-pink-500 text-white text-xs font-bold shadow-md transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>Create Custom</span>
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-all"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Applied Toast */}
        {appliedToast && (
          <div className="mx-6 mt-3 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2 animate-fade-in">
            <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            <span>{appliedToast}</span>
          </div>
        )}

        {/* Filter Bar & Search */}
        <div className="p-4 border-b border-slate-800/80 bg-slate-950/40 flex flex-col sm:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, category, or behavior description..."
              className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-fuchsia-500"
            />
          </div>

          {/* Category Chips */}
          <div className="flex items-center gap-1 overflow-x-auto w-full sm:w-auto pb-1 scrollbar-none text-xs">
            {[
              { id: 'all', label: `All (${allPresets.length})` },
              { id: 'special', label: 'Special (14)' },
              { id: 'relationship', label: 'Relationship (8)' },
              { id: 'everyday', label: 'Everyday (12)' },
              { id: 'emotional', label: 'Emotional (12)' },
              { id: 'custom', label: `Custom (${customPresets.length})` },
            ].map(cat => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all ${
                  selectedCategory === cat.id
                    ? 'bg-fuchsia-600 text-white shadow'
                    : 'bg-slate-900 text-slate-400 hover:bg-slate-800 border border-slate-800'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* Presets Grid */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredPresets.map((preset) => {
              const isBloodGod = preset.id === 'blood_god';
              const isExpanded = expandedPresetId === preset.id;

              return (
                <div
                  key={preset.id}
                  className={`rounded-2xl border transition-all p-4 relative flex flex-col justify-between ${
                    isBloodGod
                      ? 'bg-gradient-to-br from-rose-950/40 via-slate-900 to-rose-950/20 border-rose-500/70 shadow-glow-pink ring-1 ring-rose-500/30'
                      : 'bg-slate-950/60 border-slate-800/80 hover:border-slate-700'
                  }`}
                >
                  <div>
                    {/* Card Header */}
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2">
                        {isBloodGod && (
                          <div className="p-1.5 rounded-lg bg-rose-500/20 text-rose-400 border border-rose-500/30">
                            <Crown className="w-4 h-4 animate-bounce" />
                          </div>
                        )}
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-base font-extrabold text-white tracking-tight">
                              {preset.name}
                            </h3>
                            {isBloodGod && (
                              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40 tracking-wider uppercase">
                                Technoblade Tribute
                              </span>
                            )}
                          </div>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border uppercase mt-1 inline-block ${getCategoryColor(preset.category)}`}>
                            {preset.category}
                          </span>
                        </div>
                      </div>

                      {/* Apply to contact buttons */}
                      {onSelectPersonalityForContact && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleApplyPreset(preset.id, false)}
                            className="px-2 py-1 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-white text-[10px] font-bold shadow transition-all"
                            title="Set as Primary Personality"
                          >
                            Set Primary
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApplyPreset(preset.id, true)}
                            className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-bold transition-all"
                            title="Set as Secondary Blend"
                          >
                            Set Secondary
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Description */}
                    <p className="text-xs text-slate-300 mb-3 leading-relaxed">
                      {preset.description}
                    </p>

                    {/* Preferred Strategies */}
                    <div className="flex flex-wrap gap-1 mb-3">
                      {preset.preferredStrategies.map(strat => (
                        <span key={strat} className="text-[9px] font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-400">
                          {strat.replace('_', ' ')}
                        </span>
                      ))}
                    </div>

                    {/* Expandable Behavioral Rules & Example Replies */}
                    {isExpanded ? (
                      <div className="space-y-3 pt-2 border-t border-slate-800/80 text-xs animate-fade-in">
                        {/* Rules */}
                        <div>
                          <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block mb-1">
                            Behavioral Directives
                          </span>
                          <ul className="space-y-1 text-slate-300 list-disc list-inside text-[11px]">
                            {preset.behavioralRules.map((r, i) => (
                              <li key={i}>{r}</li>
                            ))}
                          </ul>
                        </div>

                        {/* Example Replies */}
                        {preset.exampleReplies && preset.exampleReplies.length > 0 && (
                          <div className="space-y-1.5">
                            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">
                              Signature Responses
                            </span>
                            {preset.exampleReplies.slice(0, 2).map((ex, i) => (
                              <div key={i} className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1">
                                <div className="text-[10px] text-slate-400">"{ex.incoming}"</div>
                                <div className="text-xs text-fuchsia-300 font-medium">➔ "{ex.response}"</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>

                  {/* Toggle expand button */}
                  <div className="pt-2 mt-2 border-t border-slate-800/40 flex justify-between items-center text-[11px]">
                    <button
                      type="button"
                      onClick={() => setExpandedPresetId(isExpanded ? null : preset.id)}
                      className="text-fuchsia-400 hover:text-fuchsia-300 font-semibold"
                    >
                      {isExpanded ? 'Hide Directives & Examples' : 'View Directives & Examples'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

      </div>

      {/* Create Custom Personality Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative w-full max-w-lg bg-slate-900 rounded-3xl border border-slate-800 p-6 shadow-2xl space-y-4">
            <h3 className="text-lg font-bold text-white">Create Custom Personality Preset</h3>
            
            <form onSubmit={handleCreateCustom} className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">Preset Name</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Sarcastic Gamer, Cozy Baker..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-fuchsia-500"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">Category</label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as any)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-fuchsia-500"
                >
                  <option value="custom">Custom</option>
                  <option value="everyday">Everyday</option>
                  <option value="emotional">Emotional</option>
                  <option value="relationship">Relationship</option>
                  <option value="special">Special</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">Description</label>
                <input
                  type="text"
                  required
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Brief summary of the persona and character vibe..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-fuchsia-500"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">Behavioral Directives (1 per line)</label>
                <textarea
                  rows={3}
                  value={newRules}
                  onChange={(e) => setNewRules(e.target.value)}
                  placeholder="Use playful deadpan sarcasm&#10;Never sound robotic&#10;Incorporate gaming terminology"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-fuchsia-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">Sample Incoming</label>
                  <input
                    type="text"
                    value={newExampleIn}
                    onChange={(e) => setNewExampleIn(e.target.value)}
                    placeholder="e.g. You ready?"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-fuchsia-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">Sample Response</label>
                  <input
                    type="text"
                    value={newExampleOut}
                    onChange={(e) => setNewExampleOut(e.target.value)}
                    placeholder="e.g. Born ready."
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-fuchsia-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white text-xs font-bold"
                >
                  Save Preset
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
