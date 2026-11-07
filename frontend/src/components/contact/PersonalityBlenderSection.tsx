import React, { useState } from 'react';
import { 
  Contact, 
  ContactPersonalityConfig, 
  PersonalityTrait, 
  TemporaryMood 
} from '../../types';
import { getPersonalityPreset } from '../../lib/personalities';
import { 
  Sparkles, 
  Crown, 
  Flame, 
  Layers, 
  Activity, 
  Tag, 
  ChevronDown, 
  ChevronUp, 
  X 
} from 'lucide-react';

interface PersonalityBlenderSectionProps {
  contactName: string;
  personality: ContactPersonalityConfig;
  onUpdatePersonality: (updates: Partial<ContactPersonalityConfig>) => void;
}

const ALL_TRAITS: { id: PersonalityTrait; label: string; icon: string }[] = [
  { id: 'dry_humor', label: 'Dry Humor', icon: '🌵' },
  { id: 'depressed_humor', label: 'Depressed Humor', icon: '💀' },
  { id: 'sarcastic', label: 'Sarcastic', icon: '😏' },
  { id: 'competitive', label: 'Competitive', icon: '⚔️' },
  { id: 'witty', label: 'Witty', icon: '⚡' },
  { id: 'nonchalant', label: 'Nonchalant', icon: '🧊' },
  { id: 'affectionate', label: 'Affectionate', icon: '💖' },
  { id: 'mock_grandiose', label: 'Mock Grandiose', icon: '👑' },
  { id: 'deadpan', label: 'Deadpan', icon: '😐' },
  { id: 'chaotic_energy', label: 'Chaotic Energy', icon: '🌪️' },
  { id: 'empathetic', label: 'Empathetic', icon: '🤝' },
  { id: 'flirtatious', label: 'Flirtatious', icon: '🔥' },
];

const ALL_MOODS: { id: TemporaryMood; label: string; icon: string }[] = [
  { id: 'neutral', label: 'Neutral', icon: '😐' },
  { id: 'playful', label: 'Playful', icon: '😏' },
  { id: 'tired', label: 'Tired', icon: '🥱' },
  { id: 'excited', label: 'Excited', icon: '🤩' },
  { id: 'sarcastic', label: 'Sarcastic', icon: '🙃' },
  { id: 'affectionate', label: 'Affectionate', icon: '🥰' },
  { id: 'annoyed', label: 'Annoyed', icon: '😒' },
  { id: 'anxious', label: 'Anxious', icon: '😰' },
  { id: 'happy', label: 'Happy', icon: '😊' },
  { id: 'sad', label: 'Sad', icon: '🥺' },
  { id: 'uninterested', label: 'Uninterested', icon: '😶' },
  { id: 'frustrated', label: 'Frustrated', icon: '😤' },
];

export const PersonalityBlenderSection: React.FC<PersonalityBlenderSectionProps> = ({
  contactName,
  personality,
  onUpdatePersonality,
}) => {
  const [showCustomDetails, setShowCustomDetails] = useState(false);
  const [newNickname, setNewNickname] = useState('');
  const [newJoke, setNewJoke] = useState('');
  const [newBoundary, setNewBoundary] = useState('');

  const primaryPreset = getPersonalityPreset(personality.primaryPersonality);
  const secondaryPreset = personality.secondaryPersonality 
    ? getPersonalityPreset(personality.secondaryPersonality) 
    : null;

  const addTag = (field: 'nicknames' | 'insideJokes' | 'boundaries', value: string, clearFn: () => void) => {
    if (!value.trim()) return;
    const currentList = personality[field] || [];
    if (!currentList.includes(value.trim())) {
      onUpdatePersonality({ [field]: [...currentList, value.trim()] });
    }
    clearFn();
  };

  const removeTag = (field: 'nicknames' | 'insideJokes' | 'boundaries', index: number) => {
    const currentList = personality[field] || [];
    onUpdatePersonality({ [field]: currentList.filter((_, i) => i !== index) });
  };

  const toggleTrait = (trait: PersonalityTrait) => {
    const current = personality.traits || [];
    const updated = current.includes(trait)
      ? current.filter(t => t !== trait)
      : [...current, trait];
    onUpdatePersonality({ traits: updated });
  };

  return (
    <div className="bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 rounded-2xl p-4 sm:p-5 border border-fuchsia-900/40 shadow-xl space-y-4">
      <div className="flex items-center justify-between pb-2 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-fuchsia-600 to-rose-600 flex items-center justify-center text-white shadow-glow-pink">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-white">
              Personality Mode & Blending Studio
            </h3>
            <p className="text-[11px] text-slate-400">
              Active Blend: <span className="text-fuchsia-400 font-bold">
                {secondaryPreset 
                  ? `${personality.blendWeight}% ${primaryPreset.name} + ${100 - personality.blendWeight}% ${secondaryPreset.name}`
                  : primaryPreset.name}
              </span>
            </p>
          </div>
        </div>

        {primaryPreset.id === 'blood_god' && (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500/20 text-rose-300 border border-rose-500/40 uppercase">
            <Crown className="w-3 h-3 text-amber-400" /> The Blood God
          </span>
        )}
      </div>

      {/* Primary & Secondary Selector Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Primary Personality */}
        <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800 space-y-1.5">
          <label className="text-[11px] font-bold uppercase tracking-wider text-fuchsia-300 flex items-center gap-1">
            <span>Primary Personality</span>
          </label>
          <select
            value={personality.primaryPersonality}
            onChange={(e) => onUpdatePersonality({ primaryPersonality: e.target.value })}
            className="w-full bg-slate-900 border border-slate-700/80 rounded-lg px-2.5 py-1.5 text-xs font-bold text-white focus:outline-none focus:border-fuchsia-500"
          >
            <optgroup label="Special Personas">
              <option value="blood_god">👑 The Blood God (Technoblade tribute)</option>
              <option value="spicy_18plus">🌶️ Spicy 18+ / Unfiltered Intimacy</option>
              <option value="late_night_confessions">🌙 2AM Late Night Vibes</option>
              <option value="playful_brat">😈 Playful Brat / Instigator</option>
              <option value="flirt_master">Flirt Master (Magnetic Banter)</option>
              <option value="roaster">Professional Roaster</option>
              <option value="villain">Supervillain Monologue</option>
              <option value="politician">Politician Spin</option>
              <option value="npc">Oblivion NPC</option>
              <option value="philosopher">Philosopher</option>
              <option value="corporate_robot">Corporate Robot</option>
              <option value="shakespeare">Shakespearean</option>
              <option value="conspiracy_comedian">Conspiracy Comedian</option>
              <option value="motivational_speaker">Motivational Speaker</option>
              <option value="debater">Debater</option>
              <option value="doomer">Doomer</option>
              <option value="unhinged_comedian">Unhinged Comedian</option>
            </optgroup>
            <optgroup label="Relationship Modes">
              <option value="crush">Crush Mode</option>
              <option value="girlfriend">Girlfriend Mode</option>
              <option value="boyfriend">Boyfriend Mode</option>
              <option value="bsf">BSF (Best Friend) Mode</option>
              <option value="homies">Homies Mode</option>
              <option value="mom">Mom Mode</option>
              <option value="dad">Dad Mode</option>
              <option value="sibling">Sibling Mode</option>
            </optgroup>
            <optgroup label="Everyday Modes">
              <option value="effortless_cool">😎 Effortless Nonchalant Cool</option>
              <option value="casual">Casual (Natural & Easy)</option>
              <option value="witty">Witty (Sharp banter)</option>
              <option value="humorous">Humorous (Comedy)</option>
              <option value="sarcastic">Sarcastic (Irony)</option>
              <option value="formal">Formal</option>
              <option value="indifferent">Indifferent</option>
              <option value="cold">Cold</option>
              <option value="chaotic">Chaotic</option>
              <option value="intellectual">Intellectual</option>
              <option value="mysterious">Mysterious</option>
              <option value="dry_texter">Dry Texter</option>
              <option value="gen_z">Gen Z (Brainrot & Memes)</option>
            </optgroup>
            <optgroup label="Emotional Modes">
              <option value="happy">Happy (Radiant Optimism)</option>
              <option value="dramatic">Dramatic</option>
              <option value="comforting">Comforting</option>
              <option value="confident">Confident</option>
              <option value="wholesome">Wholesome</option>
              <option value="savage">Savage</option>
              <option value="apologetic">Apologetic</option>
              <option value="jealous">Jealous</option>
              <option value="overthinker">Overthinker</option>
              <option value="passive_aggressive">Passive Aggressive</option>
              <option value="angry">Angry</option>
              <option value="sad">Sad</option>
            </optgroup>
          </select>
          <p className="text-[10px] text-slate-400 italic line-clamp-1">
            "{primaryPreset.description}"
          </p>
        </div>

        {/* Secondary Personality Blend */}
        <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800 space-y-1.5">
          <div className="flex justify-between items-center">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
              Secondary Personality (Blend)
            </label>
            {personality.secondaryPersonality && (
              <button
                type="button"
                onClick={() => onUpdatePersonality({ secondaryPersonality: undefined })}
                className="text-[10px] text-slate-400 hover:text-rose-400"
              >
                Clear
              </button>
            )}
          </div>
          <select
            value={personality.secondaryPersonality || ''}
            onChange={(e) => onUpdatePersonality({ secondaryPersonality: e.target.value || undefined })}
            className="w-full bg-slate-900 border border-slate-700/80 rounded-lg px-2.5 py-1.5 text-xs font-bold text-white focus:outline-none focus:border-fuchsia-500"
          >
            <option value="">None (Pure 100% Primary)</option>
            <option value="blood_god">👑 The Blood God</option>
            <option value="spicy_18plus">🌶️ Spicy 18+ / Unfiltered Intimacy</option>
            <option value="late_night_confessions">🌙 2AM Late Night Vibes</option>
            <option value="playful_brat">😈 Playful Brat / Instigator</option>
            <option value="effortless_cool">😎 Effortless Nonchalant Cool</option>
            <option value="homies">Homies Mode</option>
            <option value="bsf">BSF Mode</option>
            <option value="crush">Crush Mode</option>
            <option value="flirt_master">Flirt Master</option>
            <option value="witty">Witty</option>
            <option value="sarcastic">Sarcastic</option>
            <option value="chaotic">Chaotic</option>
            <option value="wholesome">Wholesome</option>
            <option value="gen_z">Gen Z</option>
            <option value="doomer">Doomer</option>
            <option value="corporate_robot">Corporate Robot</option>
          </select>
          <p className="text-[10px] text-slate-400 italic line-clamp-1">
            {secondaryPreset ? `"${secondaryPreset.description}"` : 'Select a second persona to blend attributes'}
          </p>
        </div>
      </div>

      {/* Blend Weight Slider */}
      {personality.secondaryPersonality && (
        <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800 space-y-2">
          <div className="flex justify-between items-center text-xs">
            <span className="font-semibold text-slate-200">
              Blend Ratio: <span className="text-fuchsia-400 font-bold">{personality.blendWeight}% {primaryPreset.name}</span> / <span className="text-cyan-400 font-bold">{100 - personality.blendWeight}% {secondaryPreset?.name}</span>
            </span>
          </div>
          <input
            type="range"
            min="50"
            max="95"
            step="5"
            value={personality.blendWeight}
            onChange={(e) => onUpdatePersonality({ blendWeight: parseInt(e.target.value) })}
            className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-fuchsia-500"
          />
        </div>
      )}

      {/* Intensity Slider */}
      <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800 space-y-2">
        <div className="flex justify-between items-center text-xs">
          <span className="font-semibold text-slate-200">Personality Intensity & Exaggeration</span>
          <span className="font-mono text-fuchsia-400 font-bold">{personality.intensity}%</span>
        </div>
        <input
          type="range"
          min="10"
          max="100"
          step="5"
          value={personality.intensity}
          onChange={(e) => onUpdatePersonality({ intensity: parseInt(e.target.value) })}
          className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-pink-500"
        />
      </div>

      {/* Allow 18+ / Explicit Spicy Mode Toggle */}
      <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800 flex items-center justify-between">
        <div className="space-y-0.5 pr-2">
          <div className="flex items-center gap-2">
            <Flame className={`w-4 h-4 ${personality.allowExplicit18Plus ? 'text-rose-400 animate-pulse' : 'text-slate-500'}`} />
            <span className="text-xs font-bold text-slate-200">Allow 18+ / Explicit Spicy Mode</span>
            {personality.allowExplicit18Plus && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40 animate-pulse">
                18+ Active
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Enables unfiltered adult tension, physical attraction, and consensual spicy banter for {contactName}.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onUpdatePersonality({ allowExplicit18Plus: !personality.allowExplicit18Plus })}
          className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
            personality.allowExplicit18Plus ? 'bg-rose-600' : 'bg-slate-800'
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
              personality.allowExplicit18Plus ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {/* Stacked Personality Traits */}
      <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-fuchsia-400" />
            <label className="text-xs font-bold text-slate-200">
              Stacked Personality Traits ({personality.traits?.length || 0})
            </label>
          </div>
          <span className="text-[10px] text-slate-400 font-mono">
            Layer traits on top of base persona
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {ALL_TRAITS.map((trait) => {
            const isSelected = personality.traits?.includes(trait.id);
            return (
              <button
                key={trait.id}
                type="button"
                onClick={() => toggleTrait(trait.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  isSelected
                    ? 'bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white shadow-md ring-1 ring-fuchsia-400'
                    : 'bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                <span>{trait.icon}</span>
                <span>{trait.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Temporary Mood Engine */}
      <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-cyan-400" />
            <label className="text-xs font-bold text-slate-200">
              Current Temporary Mood
            </label>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 capitalize">
              {personality.currentMood || 'Neutral'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onUpdatePersonality({
              contextualOverrides: {
                ...personality.contextualOverrides,
                seriousConversations: personality.contextualOverrides?.seriousConversations || 'supportive',
                arguments: personality.contextualOverrides?.arguments || 'calm_direct',
                gamingConversations: personality.contextualOverrides?.gamingConversations || 'competitive',
                casualConversations: personality.contextualOverrides?.casualConversations || 'default_personality',
                autoMoodDetection: personality.contextualOverrides?.autoMoodDetection === false ? true : false,
              }
            })}
            className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border transition-all ${
              personality.contextualOverrides?.autoMoodDetection !== false
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                : 'bg-slate-900 text-slate-400 border-slate-800'
            }`}
          >
            {personality.contextualOverrides?.autoMoodDetection !== false ? 'Auto-Detection Active' : 'Manual Mood'}
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
          {ALL_MOODS.map((m) => {
            const isSelected = (personality.currentMood || 'neutral') === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onUpdatePersonality({ currentMood: m.id })}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap flex items-center gap-1 transition-all ${
                  isSelected
                    ? 'bg-cyan-600 text-white shadow-md'
                    : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-slate-800'
                }`}
              >
                <span>{m.icon}</span>
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Collapsible Contact Customizations (Nicknames, Jokes, Boundaries) */}
      <div className="border border-slate-800/80 rounded-xl overflow-hidden bg-slate-950/40">
        <button
          type="button"
          onClick={() => setShowCustomDetails(!showCustomDetails)}
          className="w-full p-3 flex items-center justify-between text-xs font-bold text-slate-300 hover:text-white transition-all"
        >
          <div className="flex items-center gap-2">
            <Tag className="w-3.5 h-3.5 text-violet-400" />
            <span>Contact-Specific Personas (Nicknames, Inside Jokes & Boundaries)</span>
          </div>
          {showCustomDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showCustomDetails && (
          <div className="p-4 border-t border-slate-800 space-y-3 text-xs animate-fade-in">
            {/* Custom Instructions */}
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                Custom Behavioral Directives for {contactName}
              </label>
              <textarea
                rows={2}
                value={personality.customInstructions}
                onChange={(e) => onUpdatePersonality({ customInstructions: e.target.value })}
                placeholder="e.g. Always teasingly complain about her music taste, never mention crypto..."
                className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-fuchsia-500 resize-none"
              />
            </div>

            {/* Allowed Nicknames */}
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                Allowed Nicknames
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {personality.nicknames?.map((nick, i) => (
                  <span key={i} className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md bg-fuchsia-500/10 text-fuchsia-300 border border-fuchsia-500/20">
                    {nick}
                    <button type="button" onClick={() => removeTag('nicknames', i)} className="hover:text-rose-400">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newNickname}
                  onChange={(e) => setNewNickname(e.target.value)}
                  placeholder="Add nickname e.g. Sof, Trouble..."
                  className="flex-1 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => addTag('nicknames', newNickname, () => setNewNickname(''))}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold"
                >
                  Add
                </button>
              </div>
            </div>

            {/* Inside Jokes */}
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                Inside Jokes & Callbacks
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {personality.insideJokes?.map((joke, i) => (
                  <span key={i} className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md bg-violet-500/10 text-violet-300 border border-violet-500/20">
                    {joke}
                    <button type="button" onClick={() => removeTag('insideJokes', i)} className="hover:text-rose-400">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newJoke}
                  onChange={(e) => setNewJoke(e.target.value)}
                  placeholder="Add joke e.g. croissant spreadsheet, potato farm..."
                  className="flex-1 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => addTag('insideJokes', newJoke, () => setNewJoke(''))}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold"
                >
                  Add
                </button>
              </div>
            </div>

            {/* Boundaries */}
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-rose-400 block mb-1">
                Strict Boundaries (Never Mention)
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {personality.boundaries?.map((b, i) => (
                  <span key={i} className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-300 border border-rose-500/20">
                    {b}
                    <button type="button" onClick={() => removeTag('boundaries', i)} className="hover:text-rose-400">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newBoundary}
                  onChange={(e) => setNewBoundary(e.target.value)}
                  placeholder="Add boundary e.g. ex-partners, politics..."
                  className="flex-1 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => addTag('boundaries', newBoundary, () => setNewBoundary(''))}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold"
                >
                  Add
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
