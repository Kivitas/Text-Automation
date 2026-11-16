import dotenv from 'dotenv';
import { LocalStore } from './localStore';
import { SupabaseStore } from './supabase';
import { IDataStore, PurgeableTable } from './storageInterface';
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

dotenv.config();

export interface DatabaseClient extends IDataStore {
  isSupabase: boolean;
}

class ResilientDatabaseClient implements DatabaseClient {
  private localStore: LocalStore;
  private supabaseStore: SupabaseStore | null = null;
  public isSupabase = false;

  constructor() {
    this.localStore = new LocalStore();
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const supabaseOwnerId = process.env.SUPABASE_OWNER_ID;

    if (supabaseUrl && supabaseKey && supabaseUrl.startsWith('http')) {
      try {
        this.supabaseStore = new SupabaseStore(supabaseUrl, supabaseKey, supabaseOwnerId);
        this.isSupabase = true;
        console.log('[Database] Connected with Supabase backend:', supabaseUrl);
      } catch (err) {
        console.warn('[Database] Failed to initialize Supabase, using Local JSON store fallback:', err);
        this.supabaseStore = null;
        this.isSupabase = false;
      }
    } else {
      console.log('[Database] No Supabase credentials provided, running in Local JSON store fallback mode.');
    }
  }

  /**
   * For read operations: when connected to Supabase, queries execute strictly against Supabase
   * (no silent fallback to an unsynchronized LocalStore, preventing split-brain stale reads).
   */
  private async executeRead<T>(
    supabaseFn: (store: SupabaseStore) => Promise<T>,
    localFn: (store: LocalStore) => Promise<T>
  ): Promise<T> {
    if (this.supabaseStore) {
      try {
        return await supabaseFn(this.supabaseStore);
      } catch (err) {
        console.error('[Database] Supabase read error encountered:', (err as Error).message);
        throw err;
      }
    }
    return await localFn(this.localStore);
  }

  /**
   * For write operations: when connected to Supabase, writes are sent directly to Supabase.
   * If a Supabase write fails, we log the error and rethrow rather than silently falling
   * back to LocalStore. Falling back to LocalStore on write would cause silent divergence
   * between Supabase and local storage without reconciliation.
   * When no Supabase credentials are configured, writes run on LocalStore.
   */
  private async executeWrite<T>(
    supabaseFn: (store: SupabaseStore) => Promise<T>,
    localFn: (store: LocalStore) => Promise<T>
  ): Promise<T> {
    if (this.supabaseStore) {
      try {
        return await supabaseFn(this.supabaseStore);
      } catch (err) {
        console.error('[Database] Supabase write error encountered, rethrowing to prevent silent divergence:', (err as Error).message);
        throw err;
      }
    }
    return await localFn(this.localStore);
  }

  // --- Contacts ---
  getContacts(): Promise<Contact[]> {
    return this.executeRead((s) => s.getContacts(), (l) => l.getContacts());
  }

  getContactById(id: string): Promise<Contact | null> {
    return this.executeRead((s) => s.getContactById(id), (l) => l.getContactById(id));
  }

  createContact(contact: Omit<Contact, 'id' | 'createdAt' | 'updatedAt'>): Promise<Contact> {
    return this.executeWrite((s) => s.createContact(contact), (l) => l.createContact(contact));
  }

  updateContact(id: string, updates: Partial<Contact>): Promise<Contact | null> {
    return this.executeWrite((s) => s.updateContact(id, updates), (l) => l.updateContact(id, updates));
  }

  deleteContact(id: string): Promise<boolean> {
    return this.executeWrite((s) => s.deleteContact(id), (l) => l.deleteContact(id));
  }

  // --- Messages ---
  getMessages(contactId: string): Promise<Message[]> {
    return this.executeRead((s) => s.getMessages(contactId), (l) => l.getMessages(contactId));
  }

  getMessageById(id: string): Promise<Message | null> {
    return this.executeRead((s) => s.getMessageById(id), (l) => l.getMessageById(id));
  }

  addMessage(msg: Omit<Message, 'id'> & { id?: string }): Promise<Message> {
    return this.executeWrite((s) => s.addMessage(msg), (l) => l.addMessage(msg));
  }

  updateMessageStatus(id: string, status: Message['status']): Promise<Message | null> {
    return this.executeWrite((s) => s.updateMessageStatus(id, status), (l) => l.updateMessageStatus(id, status));
  }

  // --- Suggestions ---
  getSuggestions(contactId: string): Promise<Suggestion[]> {
    return this.executeRead((s) => s.getSuggestions(contactId), (l) => l.getSuggestions(contactId));
  }

  getSuggestionById(id: string): Promise<Suggestion | null> {
    return this.executeRead((s) => s.getSuggestionById(id), (l) => l.getSuggestionById(id));
  }

  saveSuggestion(suggestion: Omit<Suggestion, 'id' | 'createdAt'> & { id?: string }): Promise<Suggestion> {
    return this.executeWrite((s) => s.saveSuggestion(suggestion), (l) => l.saveSuggestion(suggestion));
  }

  updateSuggestion(id: string, updates: Partial<Suggestion>): Promise<Suggestion | null> {
    return this.executeWrite((s) => s.updateSuggestion(id, updates), (l) => l.updateSuggestion(id, updates));
  }

  // --- Heuristic Rules ---
  getRules(): Promise<HeuristicRule[]> {
    return this.executeRead((s) => s.getRules(), (l) => l.getRules());
  }

  getRuleById(id: string): Promise<HeuristicRule | null> {
    return this.executeRead((s) => s.getRuleById(id), (l) => l.getRuleById(id));
  }

  createRule(rule: Omit<HeuristicRule, 'id'>): Promise<HeuristicRule> {
    return this.executeWrite((s) => s.createRule(rule), (l) => l.createRule(rule));
  }

  updateRule(id: string, updates: Partial<HeuristicRule>): Promise<HeuristicRule | null> {
    return this.executeWrite((s) => s.updateRule(id, updates), (l) => l.updateRule(id, updates));
  }

  deleteRule(id: string): Promise<boolean> {
    return this.executeWrite((s) => s.deleteRule(id), (l) => l.deleteRule(id));
  }

  // --- Memory Facts ---
  getFacts(contactId: string): Promise<MemoryFact[]> {
    return this.executeRead((s) => s.getFacts(contactId), (l) => l.getFacts(contactId));
  }

  addFact(fact: Omit<MemoryFact, 'id' | 'detectedAt'>): Promise<MemoryFact> {
    return this.executeWrite((s) => s.addFact(fact), (l) => l.addFact(fact));
  }

  deleteFact(id: string): Promise<boolean> {
    return this.executeWrite((s) => s.deleteFact(id), (l) => l.deleteFact(id));
  }

  // --- Reports ---
  getReports(contactId: string, period?: string): Promise<ContactReport[]> {
    return this.executeRead((s) => s.getReports(contactId, period), (l) => l.getReports(contactId, period));
  }

  saveReport(report: Omit<ContactReport, 'id' | 'createdAt'>): Promise<ContactReport> {
    return this.executeWrite((s) => s.saveReport(report), (l) => l.saveReport(report));
  }

  // --- Settings ---
  getSettings(): Promise<AISettings> {
    return this.executeRead((s) => s.getSettings(), (l) => l.getSettings());
  }

  updateSettings(updates: Partial<AISettings>): Promise<AISettings> {
    return this.executeWrite((s) => s.updateSettings(updates), (l) => l.updateSettings(updates));
  }

  // --- Personality Presets ---
  getPersonalityPresets(): Promise<PersonalityPreset[]> {
    return this.executeRead((s) => s.getPersonalityPresets(), (l) => l.getPersonalityPresets());
  }

  savePersonalityPreset(preset: PersonalityPreset): Promise<PersonalityPreset> {
    return this.executeWrite((s) => s.savePersonalityPreset(preset), (l) => l.savePersonalityPreset(preset));
  }

  deletePersonalityPreset(id: string): Promise<boolean> {
    return this.executeWrite((s) => s.deletePersonalityPreset(id), (l) => l.deletePersonalityPreset(id));
  }

  // --- Queue, Watcher & Audit ---
  getPendingQueue(): QueuedAutoReply[] {
    return this.localStore.getPendingQueue();
  }

  savePendingQueue(items: QueuedAutoReply[]): void {
    this.localStore.savePendingQueue(items);
    if (this.supabaseStore) {
      this.supabaseStore.savePendingQueue(items);
    }
  }

  getWatcherState(): Record<string, { lastMessageHash: string; timestamp: string }> {
    return this.localStore.getWatcherState();
  }

  saveWatcherState(state: Record<string, { lastMessageHash: string; timestamp: string }>): void {
    this.localStore.saveWatcherState(state);
    if (this.supabaseStore) {
      this.supabaseStore.saveWatcherState(state);
    }
  }

  getAuditLogs(limit: number = 500): Promise<AuditLogEntry[]> {
    return this.executeRead((s) => s.getAuditLogs(limit), (l) => l.getAuditLogs(limit));
  }

  logAuditEvent(entry: Omit<AuditLogEntry, 'id' | 'createdAt' | 'timestamp'> & { timestamp?: string; createdAt?: string }): Promise<AuditLogEntry> {
    return this.executeWrite((s) => s.logAuditEvent(entry), (l) => l.logAuditEvent(entry));
  }

  getDailySendCount(contactId?: string, platform?: string): Promise<number> {
    return this.executeRead((s) => s.getDailySendCount(contactId, platform), (l) => l.getDailySendCount(contactId, platform));
  }

  purgeOlderThan(table: PurgeableTable, cutoff: Date | string): Promise<number> {
    return this.executeWrite((s) => s.purgeOlderThan(table, cutoff), (l) => l.purgeOlderThan(table, cutoff));
  }
}

export const db: DatabaseClient = new ResilientDatabaseClient();
