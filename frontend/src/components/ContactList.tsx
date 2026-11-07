import React, { useState } from 'react';
import { Contact, Platform, RelationshipStage } from '../types';
import { Search, UserPlus, Flame } from 'lucide-react';

interface ContactListProps {
  contacts: Contact[];
  activeContactId: string;
  onSelectContact: (contact: Contact) => void;
  onOpenAddModal: () => void;
}

export const ContactList: React.FC<ContactListProps> = ({
  contacts,
  activeContactId,
  onSelectContact,
  onOpenAddModal,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPlatform, setSelectedPlatform] = useState<Platform | 'all'>('all');

  const filteredContacts = contacts.filter((c) => {
    const matchesSearch = 
      c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (c.handle && c.handle.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesPlatform = selectedPlatform === 'all' || c.platform === selectedPlatform;
    return matchesSearch && matchesPlatform;
  });

  const getPlatformBadge = (platform: Platform) => {
    switch (platform) {
      case 'instagram':
        return <span className="text-[10px] px-1.5 py-0.5 rounded bg-pink-500/10 text-pink-400 border border-pink-500/20 font-bold uppercase">IG</span>;
      case 'whatsapp':
        return <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold uppercase">WA</span>;
      case 'telegram':
        return <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 font-bold uppercase">TG</span>;
      default:
        return <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-bold uppercase">{platform}</span>;
    }
  };

  const formatStage = (stage: RelationshipStage) => {
    switch (stage) {
      case 'talking_stage': return 'Talking Stage';
      case 'close_friend': return 'Close Friend';
      default: return stage.charAt(0).toUpperCase() + stage.slice(1);
    }
  };

  return (
    <div className="glass-card p-4 border-slate-800 flex flex-col h-full space-y-4">
      {/* Top Header & Add Contact Button */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-200">
            Contacts & Targets
          </h3>
          <p className="text-[11px] text-slate-400">{contacts.length} conversations managed</p>
        </div>
        <button
          onClick={onOpenAddModal}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 hover:from-fuchsia-500 hover:to-pink-500 text-white text-xs font-bold shadow-md transition-all"
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>Add Contact</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search name or handle..."
          className="w-full bg-slate-950 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100 placeholder-slate-500 border border-slate-800 focus:outline-none focus:border-fuchsia-500 focus:ring-1 focus:ring-fuchsia-500 transition-all"
        />
      </div>

      {/* Platform Filter Chips */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1 scrollbar-none">
        {(['all', 'instagram', 'whatsapp', 'telegram'] as const).map((plt) => (
          <button
            key={plt}
            onClick={() => setSelectedPlatform(plt)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize whitespace-nowrap transition-all ${
              selectedPlatform === plt
                ? 'bg-fuchsia-600 text-white shadow-sm'
                : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-slate-800/80'
            }`}
          >
            {plt}
          </button>
        ))}
      </div>

      {/* Contact List */}
      <div className="flex-1 overflow-y-auto space-y-2 pr-1 max-h-[calc(100vh-320px)]">
        {filteredContacts.length === 0 ? (
          <div className="text-center py-8 text-slate-500 text-xs">
            No contacts match your search.
          </div>
        ) : (
          filteredContacts.map((contact) => {
            const isActive = contact.id === activeContactId;

            return (
              <div
                key={contact.id}
                onClick={() => onSelectContact(contact)}
                className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center gap-3 relative ${
                  isActive
                    ? 'bg-gradient-to-r from-fuchsia-950/40 to-slate-900 border-fuchsia-500/80 shadow-glow-pink'
                    : 'bg-slate-900/60 hover:bg-slate-900 border-slate-800/80'
                }`}
              >
                {/* Active Indicator Bar */}
                {isActive && (
                  <div className="absolute left-0 top-2 bottom-2 w-1 bg-fuchsia-500 rounded-r" />
                )}

                {/* Avatar */}
                <div className="relative flex-shrink-0">
                  <img
                    src={contact.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'}
                    alt={contact.name}
                    className="w-11 h-11 rounded-xl object-cover border border-slate-700/80"
                  />
                  {contact.isAutoReplyEnabled && (
                    <span 
                      title="Auto-reply active"
                      className="absolute -top-1 -right-1 w-3 h-3 bg-emerald-500 rounded-full border-2 border-slate-900 animate-pulse" 
                    />
                  )}
                </div>

                {/* Details */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <h4 className="text-sm font-bold text-slate-100 truncate">
                      {contact.name}
                    </h4>
                    {getPlatformBadge(contact.platform)}
                  </div>

                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-950 text-slate-300 border border-slate-800 truncate">
                      {formatStage(contact.currentRelationship)}
                    </span>

                    <span className="text-[10px] text-fuchsia-400 font-mono font-medium flex items-center gap-0.5">
                      <Flame className="w-2.5 h-2.5" />
                      {contact.tone.flirtiness}%
                    </span>
                  </div>

                  {contact.handle && (
                    <p className="text-[10px] text-slate-500 truncate mt-0.5">
                      {contact.handle}
                    </p>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
