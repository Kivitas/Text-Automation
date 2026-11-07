import React, { useState, useEffect } from 'react';
import { Contact, MemoryFact } from '../types';
import { 
  X, 
  BookOpen, 
  Plus, 
  Trash2, 
  Check, 
  RefreshCw,
  Sparkles,
  Calendar
} from 'lucide-react';
import { 
  apiFetchMemoryFacts, 
  apiAddMemoryFact, 
  apiDeleteMemoryFact, 
  localStore 
} from '../lib/supabase';

interface MemoryFactsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  contact: Contact;
}

export const MemoryFactsDrawer: React.FC<MemoryFactsDrawerProps> = ({
  isOpen,
  onClose,
  contact,
}) => {
  const [facts, setFacts] = useState<MemoryFact[]>([]);
  const [newFact, setNewFact] = useState('');
  const [category, setCategory] = useState<MemoryFact['category']>('preference');
  const [isLoading, setIsLoading] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    loadFacts();
  }, [contact.id, isOpen]);

  const loadFacts = async () => {
    setIsLoading(true);
    try {
      const fetched = await apiFetchMemoryFacts(contact.id);
      setFacts(fetched);
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen) return null;

  const handleAddFact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFact.trim()) return;

    setIsAdding(true);
    try {
      const created = await apiAddMemoryFact(contact.id, category, newFact.trim());
      setFacts(prev => [created, ...prev.filter(f => f.id !== created.id)]);
      setNewFact('');
    } catch (err) {
      console.warn('Failed to add memory fact on backend:', err);
    } finally {
      setIsAdding(false);
    }
  };

  const handleDeleteFact = async (factId: string) => {
    setDeletingId(factId);
    try {
      await apiDeleteMemoryFact(contact.id, factId);
      setFacts(prev => prev.filter(f => f.id !== factId));
    } catch (err) {
      console.warn('Failed to delete memory fact on backend:', err);
    } finally {
      setDeletingId(null);
    }
  };

  const getCategoryBadge = (cat: MemoryFact['category']) => {
    switch (cat) {
      case 'inside_joke':
        return <span className="px-2 py-0.5 rounded bg-fuchsia-500/10 text-fuchsia-400 border border-fuchsia-500/20 text-[10px] font-bold uppercase">Inside Joke</span>;
      case 'preference':
        return <span className="px-2 py-0.5 rounded bg-pink-500/10 text-pink-400 border border-pink-500/20 text-[10px] font-bold uppercase">Preference</span>;
      case 'pet':
        return <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[10px] font-bold uppercase">Pet / Animal</span>;
      case 'story':
        return <span className="px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 text-[10px] font-bold uppercase">Life Story</span>;
      case 'boundary':
        return <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 text-[10px] font-bold uppercase">Boundary</span>;
      default:
        return <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px] font-bold uppercase">{cat}</span>;
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-slate-950/70 backdrop-blur-sm flex justify-end animate-fade-in">
      <div className="absolute inset-0" onClick={onClose} />

      <div className="relative w-full max-w-md bg-slate-950 border-l border-slate-800 h-full flex flex-col shadow-2xl z-10 overflow-hidden">
        
        {/* Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/80">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-violet-500/10 text-violet-400 border border-violet-500/20">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white tracking-tight">Memory Facts & Callbacks</h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                  {facts.length}
                </span>
              </div>
              <p className="text-xs text-slate-400">{contact.name} ({contact.handle || '@contact'})</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-all">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Notes & Overview */}
        <div className="p-4 bg-slate-900/40 border-b border-slate-800 text-xs text-slate-300">
          <span className="font-semibold text-slate-200 block mb-1">Context Summary:</span>
          <p className="italic text-slate-400">{contact.notes || 'No general notes recorded yet.'}</p>
        </div>

        {/* Add Fact Form */}
        <form onSubmit={handleAddFact} className="p-4 border-b border-slate-800 space-y-2 bg-slate-900/20">
          <div className="flex gap-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as any)}
              className="bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-fuchsia-500"
            >
              <option value="preference">Preference</option>
              <option value="inside_joke">Inside Joke</option>
              <option value="pet">Pet / Animal</option>
              <option value="story">Life Story</option>
              <option value="boundary">Boundary</option>
            </select>

            <input
              type="text"
              value={newFact}
              onChange={(e) => setNewFact(e.target.value)}
              placeholder="e.g. Loves oat milk cortados, has golden retriever Ziggy..."
              className="flex-1 bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-fuchsia-500"
            />

            <button
              type="submit"
              disabled={isAdding || !newFact.trim()}
              className="p-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white shadow transition-all disabled:opacity-50"
              title="Add Memory Fact"
            >
              <Plus className={`w-4 h-4 ${isAdding ? 'animate-spin' : ''}`} />
            </button>
          </div>
          <p className="text-[10px] text-slate-500">
            Copilot automatically leverages these memory facts for witty callbacks, teasing questions, and deep rapport.
          </p>
        </form>

        {/* Facts List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {isLoading ? (
            <div className="flex items-center justify-center py-12 text-slate-500 text-xs gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-fuchsia-400" />
              <span>Syncing memory facts...</span>
            </div>
          ) : facts.length === 0 ? (
            <div className="text-center py-12 text-slate-500 text-xs">
              No memory facts logged for this contact yet. Add the first one above!
            </div>
          ) : (
            facts.map((fact) => (
              <div
                key={fact.id}
                className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800/80 space-y-1.5 hover:border-slate-700 transition-all group relative"
              >
                <div className="flex items-center justify-between">
                  {getCategoryBadge(fact.category)}
                  
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-slate-400 font-mono">
                      {new Date(fact.detectedAt).toLocaleDateString()}
                    </span>

                    <button
                      type="button"
                      onClick={() => handleDeleteFact(fact.id)}
                      disabled={deletingId === fact.id}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-rose-950/40 text-slate-400 hover:text-rose-400 transition-all"
                      title="Delete Memory Fact"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <p className="text-xs text-slate-200 font-medium leading-relaxed pr-6">
                  {fact.fact}
                </p>
              </div>
            ))
          )}
        </div>

      </div>
    </div>
  );
};
