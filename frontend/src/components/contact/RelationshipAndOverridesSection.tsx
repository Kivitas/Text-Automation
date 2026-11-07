import React from 'react';
import { 
  RelationshipStage, 
  RelationshipIntelligence, 
  ContactPersonalityConfig 
} from '../../types';
import { Heart, ChevronRight, Brain } from 'lucide-react';

interface RelationshipAndOverridesSectionProps {
  currentRelationship: RelationshipStage;
  desiredRelationship: RelationshipStage;
  onRelationshipChange: (field: 'currentRelationship' | 'desiredRelationship', val: RelationshipStage) => void;
  personality: ContactPersonalityConfig;
  onUpdatePersonality: (updates: Partial<ContactPersonalityConfig>) => void;
}

const RELATIONSHIP_STAGES: { id: RelationshipStage; label: string; icon: string }[] = [
  { id: 'stranger', label: 'Stranger', icon: '👤' },
  { id: 'acquaintance', label: 'Acquaintance', icon: '👋' },
  { id: 'talking_stage', label: 'Talking Stage', icon: '💬' },
  { id: 'crush', label: 'Crush / Interest', icon: '✨' },
  { id: 'dating', label: 'Dating', icon: '🥂' },
  { id: 'close_friend', label: 'Close Friend', icon: '🤝' },
  { id: 'partner', label: 'Partner', icon: '❤️' },
];

export const RelationshipAndOverridesSection: React.FC<RelationshipAndOverridesSectionProps> = ({
  currentRelationship,
  desiredRelationship,
  onRelationshipChange,
  personality,
  onUpdatePersonality,
}) => {
  const currentStageIndex = RELATIONSHIP_STAGES.findIndex(s => s.id === currentRelationship);
  const desiredStageIndex = RELATIONSHIP_STAGES.findIndex(s => s.id === desiredRelationship);

  const handleRelIntelChange = (field: keyof RelationshipIntelligence, val: any) => {
    const current = personality.relationshipIntel || {
      familiarity: 6,
      humorCompatibility: 7,
      formalityPreference: 3,
      flirtingPermission: true,
      sarcasmTolerance: 8,
      preferredEnergy: 'matched',
    };
    onUpdatePersonality({
      relationshipIntel: {
        ...current,
        [field]: val,
      },
    });
  };

  return (
    <div className="space-y-4">
      {/* Relationship Stage Progression */}
      <div className="bg-slate-950/60 rounded-xl p-4 border border-slate-800/80 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Heart className="w-4 h-4 text-pink-500" />
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">Relationship Trajectory</span>
          </div>
          <span className="text-xs text-fuchsia-400 font-medium">
            Goal: {RELATIONSHIP_STAGES.find(s => s.id === desiredRelationship)?.label}
          </span>
        </div>

        {/* Current vs Desired Badge */}
        <div className="flex items-center gap-3 text-sm">
          <div className="flex-1 bg-slate-900/90 rounded-lg p-2.5 border border-slate-800">
            <span className="block text-[10px] text-slate-400 uppercase font-semibold">Current Stage</span>
            <select
              value={currentRelationship}
              onChange={(e) => onRelationshipChange('currentRelationship', e.target.value as RelationshipStage)}
              className="mt-1 w-full bg-transparent text-sm font-bold text-white focus:outline-none cursor-pointer"
            >
              {RELATIONSHIP_STAGES.map(stage => (
                <option key={stage.id} value={stage.id} className="bg-slate-900 text-slate-100">
                  {stage.icon} {stage.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-center w-8 h-8 rounded-full bg-fuchsia-500/10 text-fuchsia-400">
            <ChevronRight className="w-5 h-5" />
          </div>

          <div className="flex-1 bg-slate-900/90 rounded-lg p-2.5 border border-fuchsia-900/40">
            <span className="block text-[10px] text-fuchsia-400 uppercase font-semibold">Target / Desired</span>
            <select
              value={desiredRelationship}
              onChange={(e) => onRelationshipChange('desiredRelationship', e.target.value as RelationshipStage)}
              className="mt-1 w-full bg-transparent text-sm font-bold text-pink-300 focus:outline-none cursor-pointer"
            >
              {RELATIONSHIP_STAGES.map(stage => (
                <option key={stage.id} value={stage.id} className="bg-slate-900 text-slate-100">
                  {stage.icon} {stage.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Progression Progress Bar */}
        <div className="pt-2">
          <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
            <div 
              className="h-full bg-gradient-to-r from-violet-600 via-fuchsia-500 to-pink-500 transition-all duration-500 rounded-full"
              style={{ width: `${Math.min(100, Math.max(15, ((currentStageIndex + 1) / Math.max(1, desiredStageIndex + 1)) * 100))}%` }}
            />
          </div>
          <div className="flex justify-between items-center text-[10px] text-slate-400 mt-1 font-mono">
            <span>Stranger</span>
            <span>Talking Stage</span>
            <span>Crush</span>
            <span>Dating</span>
          </div>
        </div>
      </div>

      {/* Relationship Intelligence & Contextual Overrides */}
      <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800 space-y-3">
        <div className="flex items-center gap-2 pb-1 border-b border-slate-800">
          <Brain className="w-4 h-4 text-violet-400" />
          <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
            Relationship Intelligence & Auto-Overrides
          </h4>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          {/* Familiarity Slider */}
          <div>
            <div className="flex justify-between items-center mb-1">
              <span className="text-slate-300 font-semibold">Familiarity Level</span>
              <span className="font-mono text-fuchsia-400 font-bold">
                {personality.relationshipIntel?.familiarity || 6}/10
              </span>
            </div>
            <input
              type="range"
              min="1"
              max="10"
              step="1"
              value={personality.relationshipIntel?.familiarity || 6}
              onChange={(e) => handleRelIntelChange('familiarity', parseInt(e.target.value))}
              className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-fuchsia-500"
            />
          </div>

          {/* Sarcasm Tolerance Slider */}
          <div>
            <div className="flex justify-between items-center mb-1">
              <span className="text-slate-300 font-semibold">Sarcasm Tolerance</span>
              <span className="font-mono text-cyan-400 font-bold">
                {personality.relationshipIntel?.sarcasmTolerance || 8}/10
              </span>
            </div>
            <input
              type="range"
              min="1"
              max="10"
              step="1"
              value={personality.relationshipIntel?.sarcasmTolerance || 8}
              onChange={(e) => handleRelIntelChange('sarcasmTolerance', parseInt(e.target.value))}
              className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
            />
          </div>
        </div>

        {/* Contextual Override Badges */}
        <div className="pt-2 border-t border-slate-800/80">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
            Automated Safety & Context Overrides:
          </span>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            <span className="px-2.5 py-0.5 rounded-md bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 font-medium">
              🛡️ Serious → Sincere Supportive
            </span>
            <span className="px-2.5 py-0.5 rounded-md bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 font-medium">
              ⚖️ Arguments → Calm & Direct
            </span>
            <span className="px-2.5 py-0.5 rounded-md bg-fuchsia-500/10 text-fuchsia-300 border border-fuchsia-500/20 font-medium">
              👑 Gaming → Competitive / Blood God
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
