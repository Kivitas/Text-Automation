import React from 'react';
import { Contact, AutomationMode } from '../../types';
import { Sliders, Sparkles, Clock, ShieldCheck } from 'lucide-react';

interface SlidersAndTogglesSectionProps {
  contact: Contact;
  onSliderChange: (field: keyof Contact['tone'], value: number) => void;
  onToneSelect: (field: 'messageLength' | 'emojiUsage', value: string) => void;
  onToggleAutoReply: () => void;
  onAutomationChange: (mode: AutomationMode) => void;
  onTimerPreset: (seconds: number) => void;
}

export const SlidersAndTogglesSection: React.FC<SlidersAndTogglesSectionProps> = ({
  contact,
  onSliderChange,
  onToneSelect,
  onToggleAutoReply,
  onAutomationChange,
  onTimerPreset,
}) => {
  const getFlirtinessDescriptor = (val: number) => {
    if (val < 25) return 'Subtle & Polite Warmth';
    if (val < 50) return 'Playful Teasing & Light Wit';
    if (val < 75) return 'Magnetic Banter & Romantic Tension';
    return 'Bold, Irresistible Flirting (Safe Non-Explicit)';
  };

  return (
    <div className="space-y-4">
      {/* Tone & Flirtiness Sliders */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-fuchsia-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Tone & Banter Tuning
            </h3>
          </div>
          <span className="text-[11px] text-slate-400">
            Adjusts AI tone & suggestions
          </span>
        </div>

        {/* Flirtiness Slider */}
        <div className="bg-slate-950/40 p-3.5 rounded-xl border border-slate-800/80 space-y-2">
          <div className="flex justify-between items-center">
            <label className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-pink-400" />
              <span>Flirtiness & Chemistry</span>
            </label>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-pink-400 font-mono">{contact.tone.flirtiness}%</span>
            </div>
          </div>
          <input
            type="range"
            min="0"
            max="100"
            value={contact.tone.flirtiness}
            onChange={(e) => onSliderChange('flirtiness', parseInt(e.target.value))}
            className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-pink-500"
          />
          <p className="text-[11px] text-slate-400 italic">
            Current style: <span className="text-slate-300 font-medium">{getFlirtinessDescriptor(contact.tone.flirtiness)}</span>
          </p>
        </div>

        {/* Grid for Friendliness, Humor, Formality */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Friendliness */}
          <div className="bg-slate-950/40 p-3 rounded-xl border border-slate-800/80 space-y-1.5">
            <div className="flex justify-between items-center">
              <span className="text-xs font-semibold text-slate-300">Friendliness</span>
              <span className="text-xs font-bold text-violet-400 font-mono">{contact.tone.friendliness}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={contact.tone.friendliness}
              onChange={(e) => onSliderChange('friendliness', parseInt(e.target.value))}
              className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-violet-500"
            />
          </div>

          {/* Humor */}
          <div className="bg-slate-950/40 p-3 rounded-xl border border-slate-800/80 space-y-1.5">
            <div className="flex justify-between items-center">
              <span className="text-xs font-semibold text-slate-300">Humor & Banter</span>
              <span className="text-xs font-bold text-amber-400 font-mono">{contact.tone.humor}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={contact.tone.humor}
              onChange={(e) => onSliderChange('humor', parseInt(e.target.value))}
              className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-amber-500"
            />
          </div>

          {/* Formality */}
          <div className="bg-slate-950/40 p-3 rounded-xl border border-slate-800/80 space-y-1.5">
            <div className="flex justify-between items-center">
              <span className="text-xs font-semibold text-slate-300">Formality</span>
              <span className="text-xs font-bold text-cyan-400 font-mono">{contact.tone.formality}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={contact.tone.formality}
              onChange={(e) => onSliderChange('formality', parseInt(e.target.value))}
              className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
            />
          </div>
        </div>

        {/* Message Length & Emoji Usage */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {/* Message Length */}
          <div className="bg-slate-950/40 p-3 rounded-xl border border-slate-800/80">
            <span className="text-xs font-semibold text-slate-300 block mb-2">Message Length</span>
            <div className="grid grid-cols-3 gap-1 bg-slate-900 p-1 rounded-lg">
              {(['short', 'medium', 'detailed'] as const).map(len => (
                <button
                  key={len}
                  onClick={() => onToneSelect('messageLength', len)}
                  className={`py-1 text-xs rounded font-medium capitalize transition-all ${
                    contact.tone.messageLength === len
                      ? 'bg-fuchsia-600 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {len}
                </button>
              ))}
            </div>
          </div>

          {/* Emoji Usage */}
          <div className="bg-slate-950/40 p-3 rounded-xl border border-slate-800/80">
            <span className="text-xs font-semibold text-slate-300 block mb-2">Emoji Intensity</span>
            <div className="grid grid-cols-4 gap-1 bg-slate-900 p-1 rounded-lg">
              {(['none', 'low', 'moderate', 'expressive'] as const).map(em => (
                <button
                  key={em}
                  onClick={() => onToneSelect('emojiUsage', em)}
                  className={`py-1 text-xs rounded font-medium capitalize transition-all ${
                    contact.tone.emojiUsage === em
                      ? 'bg-fuchsia-600 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {em === 'expressive' ? 'High' : em}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Anti-Ban Automation Controls */}
      <div className="bg-slate-950/80 p-4 rounded-xl border border-slate-800/80 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-emerald-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Anti-Ban Automation Guardrails
            </h3>
          </div>
          
          {/* Auto-reply toggle */}
          <label className="relative inline-flex items-center cursor-pointer">
            <input 
              type="checkbox" 
              checked={contact.isAutoReplyEnabled} 
              onChange={onToggleAutoReply}
              className="sr-only peer" 
            />
            <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500"></div>
            <span className="ml-2 text-xs font-semibold text-slate-300">
              {contact.isAutoReplyEnabled ? 'Auto-Reply On' : 'Paused'}
            </span>
          </label>
        </div>

        {/* Mode selector & Delay Presets */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div>
            <label className="text-[11px] font-semibold text-slate-400 block mb-1">Dispatch Mode</label>
            <select
              value={contact.automationMode}
              onChange={(e) => onAutomationChange(e.target.value as AutomationMode)}
              className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-fuchsia-500"
            >
              <option value="manual_review">Manual Review (You approve every draft)</option>
              <option value="delayed_auto">Delayed Auto (Natural randomized delay)</option>
              <option value="strictly_manual">Strictly Manual (Suggestions only)</option>
            </select>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-400 block mb-1">
              Natural Delay Timer: <span className="text-emerald-400 font-mono font-bold">~{Math.round(contact.autoReplyTimerSec / 60)} mins</span>
            </label>
            <div className="flex gap-2">
              {[
                { label: '3m', sec: 180 },
                { label: '5m', sec: 300 },
                { label: '8m', sec: 480 },
                { label: '12m', sec: 720 },
              ].map(preset => (
                <button
                  key={preset.label}
                  onClick={() => onTimerPreset(preset.sec)}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                    contact.autoReplyTimerSec === preset.sec
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-glow-cyan'
                      : 'bg-slate-900 text-slate-400 border-slate-800 hover:bg-slate-800'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <p className="text-[10px] text-slate-400 flex items-center gap-1.5 pt-1">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span>Anti-Ban: Injects +/- 45s human jitter, mouse curves, and pauses during Quiet Hours (23:30 - 08:30).</span>
        </p>
      </div>
    </div>
  );
};
