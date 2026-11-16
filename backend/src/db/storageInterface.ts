import {
  Contact,
  Message,
  Suggestion,
  HeuristicRule,
  MemoryFact,
  ContactReport,
  AISettings,
  PersonalityPreset,
  AuditLogEntry,
  QueuedAutoReply,
} from '../types';

export type PurgeableTable = 'messages' | 'suggestions' | 'audit_logs' | 'auditLogs';

export interface IDataStore {
  // Contacts
  getContacts(): Promise<Contact[]>;
  getContactById(id: string): Promise<Contact | null>;
  createContact(contact: Omit<Contact, 'id' | 'createdAt' | 'updatedAt'>): Promise<Contact>;
  updateContact(id: string, updates: Partial<Contact>): Promise<Contact | null>;
  deleteContact(id: string): Promise<boolean>;

  // Messages
  getMessages(contactId: string): Promise<Message[]>;
  getMessageById(id: string): Promise<Message | null>;
  addMessage(msg: Omit<Message, 'id'> & { id?: string }): Promise<Message>;
  updateMessageStatus(id: string, status: Message['status']): Promise<Message | null>;

  // Suggestions
  getSuggestions(contactId: string): Promise<Suggestion[]>;
  getSuggestionById(id: string): Promise<Suggestion | null>;
  saveSuggestion(suggestion: Omit<Suggestion, 'id' | 'createdAt'> & { id?: string }): Promise<Suggestion>;
  updateSuggestion(id: string, updates: Partial<Suggestion>): Promise<Suggestion | null>;

  // Heuristic Rules
  getRules(): Promise<HeuristicRule[]>;
  getRuleById(id: string): Promise<HeuristicRule | null>;
  createRule(rule: Omit<HeuristicRule, 'id'>): Promise<HeuristicRule>;
  updateRule(id: string, updates: Partial<HeuristicRule>): Promise<HeuristicRule | null>;
  deleteRule(id: string): Promise<boolean>;

  // Memory Facts
  getFacts(contactId: string): Promise<MemoryFact[]>;
  addFact(fact: Omit<MemoryFact, 'id' | 'detectedAt'>): Promise<MemoryFact>;
  deleteFact(id: string): Promise<boolean>;

  // Reports
  getReports(contactId: string, period?: string): Promise<ContactReport[]>;
  saveReport(report: Omit<ContactReport, 'id' | 'createdAt'>): Promise<ContactReport>;

  // Settings
  getSettings(): Promise<AISettings>;
  updateSettings(updates: Partial<AISettings>): Promise<AISettings>;

  // Personality Presets
  getPersonalityPresets(): Promise<PersonalityPreset[]>;
  savePersonalityPreset(preset: PersonalityPreset): Promise<PersonalityPreset>;
  deletePersonalityPreset(id: string): Promise<boolean>;

  // Persistent Queue & Compliance
  getPendingQueue(): QueuedAutoReply[];
  savePendingQueue(items: QueuedAutoReply[]): void;
  getWatcherState(): Record<string, { lastMessageHash: string; timestamp: string }>;
  saveWatcherState(state: Record<string, { lastMessageHash: string; timestamp: string }>): void;
  getAuditLogs(limit?: number): Promise<AuditLogEntry[]>;
  logAuditEvent(entry: Omit<AuditLogEntry, 'id' | 'createdAt' | 'timestamp'> & { timestamp?: string; createdAt?: string }): Promise<AuditLogEntry>;
  getDailySendCount(contactId?: string, platform?: string): Promise<number>;

  // Data Retention Purge
  purgeOlderThan(table: PurgeableTable, cutoff: Date | string): Promise<number>;
}
