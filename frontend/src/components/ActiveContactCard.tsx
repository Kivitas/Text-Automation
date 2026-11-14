import React, { useState } from 'react';
import { 
  Contact, 
  RelationshipStage, 
  AutomationMode, 
  ContactPersonalityConfig 
} from '../types';
import { PersonalityBlenderSection } from './contact/PersonalityBlenderSection';
import { RelationshipAndOverridesSection } from './contact/RelationshipAndOverridesSection';
import { SlidersAndTogglesSection } from './contact/SlidersAndTogglesSection';
import { 
  BookOpen, 
  Check, 
  Library 
} from 'lucide-react';

interface ActiveContactCardProps {
  contact: Contact;
  onUpdateContact: (updated: Contact) => void;
  onOpenMemoryFacts: () => void;
  onOpenPersonalityLibrary?: () => void;
}

export const ActiveContactCard: React.FC<ActiveContactCardProps> = ({
  contact,
  onUpdateContact,
  onOpenMemoryFacts,
  onOpenPersonalityLibrary,
}) => {
  const [savedRecently, setSavedRecently] = useState(false);
  const [formData, setFormData] = useState<Contact>(contact);
  const persistTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync only when switching contacts or when no local debounced edit is in flight
  React.useEffect(() => {
    if (!persistTimerRef.current) {
      setFormData(contact);
    }
  }, [contact]);

  React.useEffect(() => {
    return () => {
      if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const personality: ContactPersonalityConfig = formData.personality || {
    primaryPersonality: 'casual',
    blendWeight: 100,
    intensity: 80,
    customInstructions: '',
    nicknames: [],
    insideJokes: [],
    boundaries: [],
  };

  const triggerSaveToast = () => {
    setSavedRecently(true);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setSavedRecently(false), 2000);
  };

  const scheduleDebouncedPersist = (updated: Contact) => {
    if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    persistTimerRef.current = setTimeout(() => {
      persistTimerRef.current = null;
      onUpdateContact(updated);
      triggerSaveToast();
    }, 350);
  };

  const handleUpdatePersonality = (updates: Partial<ContactPersonalityConfig>) => {
    const updatedPersonality: ContactPersonalityConfig = {
      ...personality,
      ...updates,
    };
    const updated = {
      ...formData,
      personality: updatedPersonality,
    };
    setFormData(updated);
    onUpdateContact(updated);
    triggerSaveToast();
  };

  const handleSliderChange = (field: keyof Contact['tone'], value: number) => {
    const updated = {
      ...formData,
      tone: {
        ...formData.tone,
        [field]: value,
      },
    };
    setFormData(updated);
    scheduleDebouncedPersist(updated);
  };

  const handleToneSelect = (field: 'messageLength' | 'emojiUsage', value: string) => {
    const updated = {
      ...formData,
      tone: {
        ...formData.tone,
        [field]: value,
      },
    };
    setFormData(updated);
    onUpdateContact(updated);
    triggerSaveToast();
  };

  const handleRelationshipChange = (field: 'currentRelationship' | 'desiredRelationship', value: RelationshipStage) => {
    const updated = {
      ...formData,
      [field]: value,
    };
    setFormData(updated);
    onUpdateContact(updated);
    triggerSaveToast();
  };

  const handleAutomationChange = (mode: AutomationMode) => {
    const updated = {
      ...formData,
      automationMode: mode,
    };
    setFormData(updated);
    onUpdateContact(updated);
    triggerSaveToast();
  };

  const handleToggleAutoReply = () => {
    const updated = {
      ...formData,
      isAutoReplyEnabled: !formData.isAutoReplyEnabled,
    };
    setFormData(updated);
    onUpdateContact(updated);
    triggerSaveToast();
  };

  const handleTimerPreset = (seconds: number) => {
    const updated = {
      ...formData,
      autoReplyTimerSec: seconds,
    };
    setFormData(updated);
    onUpdateContact(updated);
    triggerSaveToast();
  };

  return (
    <div className="glass-card p-5 border-slate-800 space-y-6">
      
      {/* Contact Profile Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
        <div className="flex items-center gap-4">
          <div className="relative">
            <img 
              src={formData.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'} 
              alt={formData.name}
              className="w-14 h-14 rounded-2xl object-cover ring-2 ring-fuchsia-500/40 shadow-glow-pink"
            />
            <span className="absolute -bottom-1 -right-1 px-1.5 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-[10px] font-bold uppercase tracking-wider text-slate-300">
              {formData.platform}
            </span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-white tracking-tight">{formData.name}</h2>
              {savedRecently && (
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-medium animate-fade-in">
                  <Check className="w-3 h-3" /> Auto-saved
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">{formData.handle || '@contact'}</p>
          </div>
        </div>

        {/* Quick Action Badges */}
        <div className="flex items-center gap-2">
          {onOpenPersonalityLibrary && (
            <button
              onClick={onOpenPersonalityLibrary}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-fuchsia-500/10 hover:bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-500/30 text-xs font-semibold transition-all"
            >
              <Library className="w-3.5 h-3.5" />
              <span>Library (55)</span>
            </button>
          )}

          <button
            onClick={onOpenMemoryFacts}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-500/10 hover:bg-violet-500/20 text-violet-300 border border-violet-500/30 text-xs font-medium transition-all"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Memory & Inside Jokes</span>
          </button>
        </div>
      </div>

      {/* 1. Personality Studio & Blending Panel */}
      <PersonalityBlenderSection
        contactName={formData.name}
        personality={personality}
        onUpdatePersonality={handleUpdatePersonality}
      />

      {/* 2. Relationship Trajectory & Contextual Overrides */}
      <RelationshipAndOverridesSection
        currentRelationship={formData.currentRelationship}
        desiredRelationship={formData.desiredRelationship}
        onRelationshipChange={handleRelationshipChange}
        personality={personality}
        onUpdatePersonality={handleUpdatePersonality}
      />

      {/* 3. Tone Sliders, Anti-Dry & Anti-Ban Controls */}
      <SlidersAndTogglesSection
        contact={formData}
        onSliderChange={handleSliderChange}
        onToneSelect={handleToneSelect}
        onToggleAutoReply={handleToggleAutoReply}
        onAutomationChange={handleAutomationChange}
        onTimerPreset={handleTimerPreset}
      />

    </div>
  );
};
