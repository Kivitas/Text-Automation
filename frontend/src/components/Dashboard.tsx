import React, { useState } from 'react';
import { Contact, Message, Suggestion } from '../types';
import { ContactList } from './ContactList';
import { ActiveContactCard } from './ActiveContactCard';
import { AntiDryCopilot } from './AntiDryCopilot';
import { AddContactModal } from './AddContactModal';
import { MemoryFactsDrawer } from './MemoryFactsDrawer';

interface DashboardProps {
  contacts: Contact[];
  activeContact: Contact;
  onSelectContact: (contact: Contact) => void;
  onUpdateContact: (contact: Contact) => void;
  onAddContact: (contact: Contact) => void;
  messages: Message[];
  suggestion: Suggestion | null;
  onSendMessage: (text: string, deliveryId: string) => Promise<Message['status']>;
  onIncomingMessage: (text: string) => Promise<void>;
  onRefreshSuggestions: () => Promise<void>;
  onOpenRemoteBrowser: () => void;
  onOpenPersonalityLibrary?: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  contacts,
  activeContact,
  onSelectContact,
  onUpdateContact,
  onAddContact,
  messages,
  suggestion,
  onSendMessage,
  onIncomingMessage,
  onRefreshSuggestions,
  onOpenRemoteBrowser,
  onOpenPersonalityLibrary,
}) => {
  const [showAddModal, setShowAddModal] = useState(false);
  const [showMemoryDrawer, setShowMemoryDrawer] = useState(false);

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20">
      
      {/* Responsive Dashboard Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* Left Column: Contact List (4 Cols on LG) */}
        <div className="lg:col-span-4 space-y-4">
          <ContactList
            contacts={contacts}
            activeContactId={activeContact.id}
            onSelectContact={onSelectContact}
            onOpenAddModal={() => setShowAddModal(true)}
          />
        </div>

        {/* Right Column: Active Contact Card & Anti-Dry Copilot (8 Cols on LG) */}
        <div className="lg:col-span-8 space-y-6">
          {/* Active Contact Overview & Tuning */}
          <ActiveContactCard
            contact={activeContact}
            onUpdateContact={onUpdateContact}
            onOpenMemoryFacts={() => setShowMemoryDrawer(true)}
            onOpenPersonalityLibrary={onOpenPersonalityLibrary}
          />

          {/* Anti-Dry Copilot Flagship Engine */}
          <AntiDryCopilot
            contact={activeContact}
            messages={messages}
            suggestion={suggestion}
            onSendMessage={onSendMessage}
            onIncomingMessage={onIncomingMessage}
            onRefreshSuggestions={onRefreshSuggestions}
            onUpdateContact={onUpdateContact}
            onOpenRemoteBrowser={onOpenRemoteBrowser}
          />
        </div>

      </div>

      {/* Modals & Drawers */}
      <AddContactModal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        onAddContact={onAddContact}
      />

      <MemoryFactsDrawer
        isOpen={showMemoryDrawer}
        onClose={() => setShowMemoryDrawer(false)}
        contact={activeContact}
      />

    </div>
  );
};
