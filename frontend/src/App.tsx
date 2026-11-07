import React, { useState, useEffect } from 'react';
import { 
  ActiveNavTab, 
  Contact, 
  Message, 
  Suggestion, 
  HeuristicRule, 
  RemoteSessionState 
} from './types';
import { 
  apiFetchContacts, 
  apiSaveContact, 
  apiFetchMessages, 
  apiSendMessage, 
  apiReceiveIncomingMessage,
  apiGenerateCopilotSuggestions,
  apiFetchHeuristics,
  apiSaveHeuristic,
  apiUpdateHeuristic,
  apiDeleteHeuristic,
  localStore,
  getSupabaseCredentials 
} from './lib/supabase';
import { INITIAL_REMOTE_SESSION } from './lib/constants';
import { Header } from './components/Header';
import { MobileBottomNav } from './components/MobileBottomNav';
import { Dashboard } from './components/Dashboard';
import { Reports } from './components/Reports';
import { HeuristicsManager } from './components/HeuristicsManager';
import { SettingsView } from './components/SettingsView';
import { RemoteBrowserDrawer } from './components/RemoteBrowserDrawer';
import { PersonalityLibraryModal } from './components/PersonalityLibraryModal';
import { PersonalityPlaygroundModal } from './components/PersonalityPlaygroundModal';

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveNavTab>('dashboard');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [activeContact, setActiveContact] = useState<Contact | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [heuristics, setHeuristics] = useState<HeuristicRule[]>([]);
  const [remoteSession, setRemoteSession] = useState<RemoteSessionState>(INITIAL_REMOTE_SESSION);
  const [isRemoteDrawerOpen, setIsRemoteDrawerOpen] = useState(false);
  const [isPersonalityModalOpen, setIsPersonalityModalOpen] = useState(false);
  const [isPlaygroundOpen, setIsPlaygroundOpen] = useState(false);
  const [isSupabaseConnected, setIsSupabaseConnected] = useState(false);

  // Initialize data on mount
  useEffect(() => {
    loadInitialData();
  }, []);

  const loadInitialData = async () => {
    const creds = getSupabaseCredentials();
    setIsSupabaseConnected(creds.isConfigured);

    const fetchedContacts = await apiFetchContacts();
    setContacts(fetchedContacts);

    const initialContact = fetchedContacts[0] || null;
    setActiveContact(initialContact);

    if (initialContact) {
      const msgs = await apiFetchMessages(initialContact.id);
      setMessages(msgs);

      const sug = localStore.getSuggestion(initialContact.id);
      setSuggestion(sug);
    }

    const fetchedHeuristics = await apiFetchHeuristics();
    setHeuristics(fetchedHeuristics);
  };

  // Switch active contact
  const handleSelectContact = async (contact: Contact) => {
    setActiveContact(contact);
    const msgs = await apiFetchMessages(contact.id);
    setMessages(msgs);

    let sug = localStore.getSuggestion(contact.id);
    if (!sug) {
      // Auto generate suggestion for new contact
      const lastThem = msgs.filter(m => m.sender === 'them').pop();
      sug = await apiGenerateCopilotSuggestions(contact, lastThem?.text || 'Hey!');
    }
    setSuggestion(sug);
  };

  // Update contact settings (tone sliders, relationship, anti-ban)
  const handleUpdateContact = async (updated: Contact) => {
    const saved = await apiSaveContact(updated);
    setContacts(prev => prev.map(c => (c.id === saved.id ? saved : c)));
    if (activeContact?.id === saved.id) {
      setActiveContact(saved);
    }
  };

  // Add new contact
  const handleAddContact = async (newContact: Contact) => {
    const saved = await apiSaveContact(newContact);
    setContacts(prev => [saved, ...prev]);
    handleSelectContact(saved);
  };

  // Send message via Remote VPS Chromium or Copilot
  const handleSendMessage = async (text: string) => {
    if (!activeContact) return;
    const sent = await apiSendMessage(activeContact.id, text, activeContact.platform);
    setMessages(prev => [...prev, sent]);

    // Update session telemetry animation
    setRemoteSession(prev => ({
      ...prev,
      antiBanStatus: 'human_typing',
      currentAction: `Dispatched message to ${activeContact.platform} thread via Chromium...`,
    }));
  };

  // Refresh Copilot Suggestions
  const handleRefreshSuggestions = async () => {
    if (!activeContact) return;
    const incoming = messages.filter(m => m.sender === 'them').pop()?.text || 'Hey there';
    const newSug = await apiGenerateCopilotSuggestions(activeContact, incoming);
    setSuggestion(newSug);
  };

  // Receive / Paste a new incoming message from her
  const handleIncomingMessage = async (text: string) => {
    if (!activeContact) return;
    const { message, suggestion: newSug } = await apiReceiveIncomingMessage(activeContact, text);
    setMessages(prev => [...prev, message]);
    setSuggestion(newSug);
  };

  // Heuristics Toggle
  const handleToggleHeuristic = async (id: string) => {
    const target = heuristics.find(h => h.id === id);
    if (!target) return;
    const newEnabled = !target.enabled;
    const updated = heuristics.map(h => h.id === id ? { ...h, enabled: newEnabled } : h);
    setHeuristics(updated);
    try {
      await apiUpdateHeuristic(id, { enabled: newEnabled });
    } catch (e) {
      console.warn('Failed to update heuristic on backend:', e);
    }
  };

  // Add Custom Heuristic Rule
  const handleAddHeuristic = async (rule: HeuristicRule) => {
    try {
      const saved = await apiSaveHeuristic(rule);
      setHeuristics(prev => [saved, ...prev.filter(r => r.id !== saved.id)]);
    } catch (e) {
      console.warn('Failed to save heuristic on backend:', e);
    }
  };

  // Delete Heuristic Rule
  const handleDeleteHeuristic = async (id: string) => {
    setHeuristics(prev => prev.filter(r => r.id !== id));
    try {
      await apiDeleteHeuristic(id);
    } catch (e) {
      console.warn('Failed to delete heuristic on backend:', e);
    }
  };

  // Apply Personality Preset to Active Contact
  const handleApplyPersonality = async (presetId: string, isSecondary: boolean = false) => {
    if (!activeContact) return;
    const currentCfg = activeContact.personality || {
      primaryPersonality: 'casual',
      blendWeight: 100,
      intensity: 80,
      customInstructions: '',
      nicknames: [],
      insideJokes: [],
      boundaries: [],
    };

    const updatedCfg = isSecondary
      ? { ...currentCfg, secondaryPersonality: presetId, blendWeight: currentCfg.blendWeight === 100 ? 70 : currentCfg.blendWeight }
      : { ...currentCfg, primaryPersonality: presetId };

    const updatedContact = {
      ...activeContact,
      personality: updatedCfg,
    };

    await handleUpdateContact(updatedContact);

    // Re-synthesize suggestions with the newly applied persona
    const incoming = messages.filter(m => m.sender === 'them').pop()?.text || 'Hey there';
    const newSug = await apiGenerateCopilotSuggestions(updatedContact, incoming);
    setSuggestion(newSug);
  };

  // Refresh credentials
  const handleRefreshCredentials = () => {
    const creds = getSupabaseCredentials();
    setIsSupabaseConnected(creds.isConfigured);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      
      {/* Top Navigation Bar */}
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenRemoteDrawer={() => setIsRemoteDrawerOpen(true)}
        onOpenPlayground={() => setIsPlaygroundOpen(true)}
        remoteSession={remoteSession}
        isSupabaseConnected={isSupabaseConnected}
      />

      {/* Main App Content View */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {activeTab === 'dashboard' && activeContact && (
          <Dashboard
            contacts={contacts}
            activeContact={activeContact}
            onSelectContact={handleSelectContact}
            onUpdateContact={handleUpdateContact}
            onAddContact={handleAddContact}
            messages={messages}
            suggestion={suggestion}
            onSendMessage={handleSendMessage}
            onIncomingMessage={handleIncomingMessage}
            onRefreshSuggestions={handleRefreshSuggestions}
            onOpenRemoteBrowser={() => setIsRemoteDrawerOpen(true)}
            onOpenPersonalityLibrary={() => setIsPersonalityModalOpen(true)}
          />
        )}

        {activeTab === 'reports' && activeContact && (
          <Reports
            contacts={contacts}
            activeContact={activeContact}
            onSelectContact={handleSelectContact}
          />
        )}

        {activeTab === 'heuristics' && (
          <HeuristicsManager
            heuristics={heuristics}
            onToggleRule={handleToggleHeuristic}
            onAddRule={handleAddHeuristic}
            onDeleteRule={handleDeleteHeuristic}
          />
        )}

        {activeTab === 'personalities' && (
          <div className="space-y-4">
            <PersonalityLibraryModal
              isOpen={true}
              onClose={() => setActiveTab('dashboard')}
              activeContact={activeContact}
              onSelectPersonalityForContact={handleApplyPersonality}
            />
          </div>
        )}

        {activeTab === 'settings' && (
          <SettingsView
            onRefreshCredentials={handleRefreshCredentials}
          />
        )}
      </main>

      {/* Personality Library Modal triggered from Contact Card */}
      {isPersonalityModalOpen && (
        <PersonalityLibraryModal
          isOpen={isPersonalityModalOpen}
          onClose={() => setIsPersonalityModalOpen(false)}
          activeContact={activeContact}
          onSelectPersonalityForContact={handleApplyPersonality}
        />
      )}

      {/* Interactive Laya & Persona Playground Modal */}
      {isPlaygroundOpen && (
        <PersonalityPlaygroundModal
          isOpen={isPlaygroundOpen}
          onClose={() => setIsPlaygroundOpen(false)}
          activeContact={activeContact}
          onApplyPreset={(id) => { handleApplyPersonality(id); }}
        />
      )}

      {/* Persistent Chromium Remote Browser Drawer */}
      <RemoteBrowserDrawer
        isOpen={isRemoteDrawerOpen}
        onClose={() => setIsRemoteDrawerOpen(false)}
        sessionState={remoteSession}
        activeContact={activeContact}
        onScrapedMessage={handleIncomingMessage}
      />

      {/* Mobile Phone Bottom Navigation */}
      <MobileBottomNav
        activeTab={activeTab}
        setActiveTab={setActiveTab}
      />

    </div>
  );
}

export default App;
