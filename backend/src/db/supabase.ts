import { createClient, SupabaseClient } from '@supabase/supabase-js';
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
import { IDataStore, PurgeableTable } from './storageInterface';
import { encryptSecret, decryptSecret, secretBox } from '../utils/secretBox';
import { redactPii, redactPiiObject } from '../utils/dataRetention';

function safeEncrypt(value: string | undefined): string | undefined {
  if (!value || typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  try {
    return encryptSecret(trimmed);
  } catch (err) {
    if (process.env.NODE_ENV === 'production') {
      throw err;
    }
    return value;
  }
}

function safeDecrypt(value: string | undefined): string | undefined {
  if (!value || typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  try {
    return decryptSecret(trimmed, { allowPlaintextFallback: true });
  } catch (err) {
    if (process.env.NODE_ENV === 'production') {
      throw err;
    }
    return value;
  }
}

export class SupabaseStore implements IDataStore {
  private client: SupabaseClient;
  private ownerId: string | null = null;
  private inMemoryQueue: QueuedAutoReply[] = [];
  private queueSyncInProgress = false;
  private queueSyncRetry: NodeJS.Timeout | null = null;
  private inMemoryWatcherState: Record<string, { lastMessageHash: string; timestamp: string }> = {};

  constructor(url: string, key: string, ownerId?: string) {
    this.client = createClient(url, key, {
      auth: { persistSession: false },
    });
    this.ownerId = ownerId || process.env.SUPABASE_OWNER_ID || null;
  }

  // --- Contacts ---
  async getContacts(): Promise<Contact[]> {
    const { data, error } = await this.client
      .from('contacts')
      .select('*')
      .order('updated_at', { ascending: false });

    if (error) throw error;

    return (data || []).map((row: any) => ({
      id: row.id,
      name: row.name,
      handle: row.handle,
      avatarUrl: row.avatar_url,
      platform: row.platform,
      currentRelationship: row.current_relationship,
      desiredRelationship: row.desired_relationship,
      tone: row.tone,
      personality: row.personality,
      notes: row.notes || '',
      automationMode: row.automation_mode,
      autoReplyTimerSec: row.auto_reply_timer_sec,
      isAutoReplyEnabled: row.is_auto_reply_enabled,
      lastInteractionAt: row.last_interaction_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  async getContactById(id: string): Promise<Contact | null> {
    const { data, error } = await this.client
      .from('contacts')
      .select('*')
      .eq('id', id)
      .single();

    if (error || !data) return null;

    return {
      id: data.id,
      name: data.name,
      handle: data.handle,
      avatarUrl: data.avatar_url,
      platform: data.platform,
      currentRelationship: data.current_relationship,
      desiredRelationship: data.desired_relationship,
      tone: data.tone,
      personality: data.personality,
      notes: data.notes || '',
      automationMode: data.automation_mode,
      autoReplyTimerSec: data.auto_reply_timer_sec,
      isAutoReplyEnabled: data.is_auto_reply_enabled,
      lastInteractionAt: data.last_interaction_at,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  }

  async createContact(contact: Omit<Contact, 'id' | 'createdAt' | 'updatedAt'>): Promise<Contact> {
    const row: any = {
      name: contact.name,
      handle: contact.handle,
      avatar_url: contact.avatarUrl,
      platform: contact.platform,
      current_relationship: contact.currentRelationship,
      desired_relationship: contact.desiredRelationship,
      tone: contact.tone,
      personality: contact.personality,
      notes: contact.notes,
      automation_mode: contact.automationMode,
      auto_reply_timer_sec: contact.autoReplyTimerSec,
      is_auto_reply_enabled: contact.isAutoReplyEnabled,
    };
    if (this.ownerId) row.owner_id = this.ownerId;

    const { data, error } = await this.client
      .from('contacts')
      .insert(row)
      .select('*')
      .single();

    if (error) throw error;

    return {
      id: data.id,
      name: data.name,
      handle: data.handle,
      avatarUrl: data.avatar_url,
      platform: data.platform,
      currentRelationship: data.current_relationship,
      desiredRelationship: data.desired_relationship,
      tone: data.tone,
      personality: data.personality,
      notes: data.notes || '',
      automationMode: data.automation_mode,
      autoReplyTimerSec: data.auto_reply_timer_sec,
      isAutoReplyEnabled: data.is_auto_reply_enabled,
      lastInteractionAt: data.last_interaction_at,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  }

  async updateContact(id: string, updates: Partial<Contact>): Promise<Contact | null> {
    const rowUpdates: any = { updated_at: new Date().toISOString() };
    if (updates.name !== undefined) rowUpdates.name = updates.name;
    if (updates.handle !== undefined) rowUpdates.handle = updates.handle;
    if (updates.avatarUrl !== undefined) rowUpdates.avatar_url = updates.avatarUrl;
    if (updates.platform !== undefined) rowUpdates.platform = updates.platform;
    if (updates.currentRelationship !== undefined) rowUpdates.current_relationship = updates.currentRelationship;
    if (updates.desiredRelationship !== undefined) rowUpdates.desired_relationship = updates.desiredRelationship;
    if (updates.tone !== undefined) rowUpdates.tone = updates.tone;
    if (updates.personality !== undefined) rowUpdates.personality = updates.personality;
    if (updates.notes !== undefined) rowUpdates.notes = updates.notes;
    if (updates.automationMode !== undefined) rowUpdates.automation_mode = updates.automationMode;
    if (updates.autoReplyTimerSec !== undefined) rowUpdates.auto_reply_timer_sec = updates.autoReplyTimerSec;
    if (updates.isAutoReplyEnabled !== undefined) rowUpdates.is_auto_reply_enabled = updates.isAutoReplyEnabled;
    if (updates.lastInteractionAt !== undefined) rowUpdates.last_interaction_at = updates.lastInteractionAt;

    const { data, error } = await this.client
      .from('contacts')
      .update(rowUpdates)
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) return null;

    return {
      id: data.id,
      name: data.name,
      handle: data.handle,
      avatarUrl: data.avatar_url,
      platform: data.platform,
      currentRelationship: data.current_relationship,
      desiredRelationship: data.desired_relationship,
      tone: data.tone,
      personality: data.personality,
      notes: data.notes || '',
      automationMode: data.automation_mode,
      autoReplyTimerSec: data.auto_reply_timer_sec,
      isAutoReplyEnabled: data.is_auto_reply_enabled,
      lastInteractionAt: data.last_interaction_at,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  }

  async deleteContact(id: string): Promise<boolean> {
    // Rely on PostgreSQL ON DELETE CASCADE on contacts -> messages, suggestions, memory_facts,
    // contact_reports, queued_auto_replies, and ON DELETE SET NULL on audit_logs.
    const { error } = await this.client.from('contacts').delete().eq('id', id);
    return !error;
  }

  // --- Messages ---
  async getMessages(contactId: string): Promise<Message[]> {
    const { data, error } = await this.client
      .from('messages')
      .select('*')
      .eq('contact_id', contactId)
      .order('timestamp', { ascending: true });

    if (error) throw error;

    return (data || []).map((row: any) => ({
      id: row.id,
      contactId: row.contact_id,
      platform: row.platform,
      sender: row.sender,
      text: row.text,
      timestamp: row.timestamp,
      status: row.status,
    }));
  }

  async getMessageById(id: string): Promise<Message | null> {
    const { data, error } = await this.client
      .from('messages')
      .select('*')
      .eq('id', id)
      .single();

    if (error || !data) return null;

    return {
      id: data.id,
      contactId: data.contact_id,
      platform: data.platform,
      sender: data.sender,
      text: data.text,
      timestamp: data.timestamp,
      status: data.status,
    };
  }

  async addMessage(msg: Omit<Message, 'id'> & { id?: string }): Promise<Message> {
    const row: any = {
      ...(msg.id ? { id: msg.id } : {}),
      contact_id: msg.contactId,
      platform: msg.platform,
      sender: msg.sender,
      text: msg.text,
      timestamp: msg.timestamp || new Date().toISOString(),
      status: msg.status || 'received',
    };
    if (this.ownerId) row.owner_id = this.ownerId;

    const { data, error } = await this.client
      .from('messages')
      .insert(row)
      .select('*')
      .single();

    if (error) throw error;

    // Update last interaction
    await this.client
      .from('contacts')
      .update({ last_interaction_at: data.timestamp, updated_at: new Date().toISOString() })
      .eq('id', msg.contactId);

    return {
      id: data.id,
      contactId: data.contact_id,
      platform: data.platform,
      sender: data.sender,
      text: data.text,
      timestamp: data.timestamp,
      status: data.status,
    };
  }

  async updateMessageStatus(id: string, status: Message['status']): Promise<Message | null> {
    const { data, error } = await this.client
      .from('messages')
      .update({ status })
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) return null;

    return {
      id: data.id,
      contactId: data.contact_id,
      platform: data.platform,
      sender: data.sender,
      text: data.text,
      timestamp: data.timestamp,
      status: data.status,
    };
  }

  // --- Suggestions ---
  async getSuggestions(contactId: string): Promise<Suggestion[]> {
    const { data, error } = await this.client
      .from('suggestions')
      .select('*')
      .eq('contact_id', contactId)
      .order('created_at', { ascending: false });

    if (error) throw error;

    return (data || []).map((row: any) => ({
      id: row.id,
      contactId: row.contact_id,
      incomingMessageId: row.incoming_message_id,
      options: row.options,
      layaAnalysis: row.laya_analysis,
      chosenOptionIndex: row.chosen_option_index,
      editedFinalText: row.edited_final_text,
      generatedBy: row.generated_by,
      createdAt: row.created_at,
    }));
  }

  async getSuggestionById(id: string): Promise<Suggestion | null> {
    const { data, error } = await this.client
      .from('suggestions')
      .select('*')
      .eq('id', id)
      .single();

    if (error || !data) return null;

    return {
      id: data.id,
      contactId: data.contact_id,
      incomingMessageId: data.incoming_message_id,
      options: data.options,
      layaAnalysis: data.laya_analysis,
      chosenOptionIndex: data.chosen_option_index,
      editedFinalText: data.edited_final_text,
      generatedBy: data.generated_by,
      createdAt: data.created_at,
    };
  }

  async saveSuggestion(suggestion: Omit<Suggestion, 'id' | 'createdAt'> & { id?: string }): Promise<Suggestion> {
    const row: any = {
      ...(suggestion.id ? { id: suggestion.id } : {}),
      contact_id: suggestion.contactId,
      incoming_message_id: suggestion.incomingMessageId,
      options: suggestion.options,
      laya_analysis: suggestion.layaAnalysis,
      chosen_option_index: suggestion.chosenOptionIndex,
      edited_final_text: suggestion.editedFinalText,
      generated_by: suggestion.generatedBy,
    };
    if (this.ownerId) row.owner_id = this.ownerId;

    const { data, error } = await this.client
      .from('suggestions')
      .insert(row)
      .select('*')
      .single();

    if (error) throw error;

    return {
      id: data.id,
      contactId: data.contact_id,
      incomingMessageId: data.incoming_message_id,
      options: data.options,
      layaAnalysis: data.laya_analysis,
      chosenOptionIndex: data.chosen_option_index,
      editedFinalText: data.edited_final_text,
      generatedBy: data.generated_by,
      createdAt: data.created_at,
    };
  }

  async updateSuggestion(id: string, updates: Partial<Suggestion>): Promise<Suggestion | null> {
    const rowUpdates: any = {};
    if (updates.chosenOptionIndex !== undefined) rowUpdates.chosen_option_index = updates.chosenOptionIndex;
    if (updates.editedFinalText !== undefined) rowUpdates.edited_final_text = updates.editedFinalText;
    if (updates.options !== undefined) rowUpdates.options = updates.options;

    const { data, error } = await this.client
      .from('suggestions')
      .update(rowUpdates)
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) return null;

    return {
      id: data.id,
      contactId: data.contact_id,
      incomingMessageId: data.incoming_message_id,
      options: data.options,
      layaAnalysis: data.laya_analysis,
      chosenOptionIndex: data.chosen_option_index,
      editedFinalText: data.edited_final_text,
      generatedBy: data.generated_by,
      createdAt: data.created_at,
    };
  }

  // --- Heuristic Rules ---
  async getRules(): Promise<HeuristicRule[]> {
    const { data, error } = await this.client
      .from('heuristic_rules')
      .select('*')
      .order('priority', { ascending: false });

    if (error) throw error;

    return (data || []).map((row: any) => ({
      id: row.id,
      name: row.name,
      pattern: row.pattern,
      isRegex: row.is_regex,
      triggerContext: row.trigger_context,
      applicableStages: row.applicable_stages,
      responseTemplates: row.response_templates,
      explanation: row.explanation,
      priority: row.priority,
      enabled: row.enabled,
    }));
  }

  async getRuleById(id: string): Promise<HeuristicRule | null> {
    const { data, error } = await this.client
      .from('heuristic_rules')
      .select('*')
      .eq('id', id)
      .single();

    if (error || !data) return null;

    return {
      id: data.id,
      name: data.name,
      pattern: data.pattern,
      isRegex: data.is_regex,
      triggerContext: data.trigger_context,
      applicableStages: data.applicable_stages,
      responseTemplates: data.response_templates,
      explanation: data.explanation,
      priority: data.priority,
      enabled: data.enabled,
    };
  }

  async createRule(rule: Omit<HeuristicRule, 'id'>): Promise<HeuristicRule> {
    const row: any = {
      name: rule.name,
      pattern: rule.pattern,
      is_regex: rule.isRegex,
      trigger_context: rule.triggerContext,
      applicable_stages: rule.applicableStages,
      response_templates: rule.responseTemplates,
      explanation: rule.explanation,
      priority: rule.priority,
      enabled: rule.enabled,
    };
    if (this.ownerId) row.owner_id = this.ownerId;

    const { data, error } = await this.client
      .from('heuristic_rules')
      .insert(row)
      .select('*')
      .single();

    if (error) throw error;

    return {
      id: data.id,
      name: data.name,
      pattern: data.pattern,
      isRegex: data.is_regex,
      triggerContext: data.trigger_context,
      applicableStages: data.applicable_stages,
      responseTemplates: data.response_templates,
      explanation: data.explanation,
      priority: data.priority,
      enabled: data.enabled,
    };
  }

  async updateRule(id: string, updates: Partial<HeuristicRule>): Promise<HeuristicRule | null> {
    const rowUpdates: any = {};
    if (updates.name !== undefined) rowUpdates.name = updates.name;
    if (updates.pattern !== undefined) rowUpdates.pattern = updates.pattern;
    if (updates.isRegex !== undefined) rowUpdates.is_regex = updates.isRegex;
    if (updates.triggerContext !== undefined) rowUpdates.trigger_context = updates.triggerContext;
    if (updates.applicableStages !== undefined) rowUpdates.applicable_stages = updates.applicableStages;
    if (updates.responseTemplates !== undefined) rowUpdates.response_templates = updates.responseTemplates;
    if (updates.explanation !== undefined) rowUpdates.explanation = updates.explanation;
    if (updates.priority !== undefined) rowUpdates.priority = updates.priority;
    if (updates.enabled !== undefined) rowUpdates.enabled = updates.enabled;

    const { data, error } = await this.client
      .from('heuristic_rules')
      .update(rowUpdates)
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) return null;

    return {
      id: data.id,
      name: data.name,
      pattern: data.pattern,
      isRegex: data.is_regex,
      triggerContext: data.trigger_context,
      applicableStages: data.applicable_stages,
      responseTemplates: data.response_templates,
      explanation: data.explanation,
      priority: data.priority,
      enabled: data.enabled,
    };
  }

  async deleteRule(id: string): Promise<boolean> {
    const { error } = await this.client.from('heuristic_rules').delete().eq('id', id);
    return !error;
  }

  // --- Memory Facts ---
  async getFacts(contactId: string): Promise<MemoryFact[]> {
    const { data, error } = await this.client
      .from('memory_facts')
      .select('*')
      .eq('contact_id', contactId)
      .order('detected_at', { ascending: false });

    if (error) throw error;

    return (data || []).map((row: any) => ({
      id: row.id,
      contactId: row.contact_id,
      category: row.category,
      fact: row.fact,
      detectedAt: row.detected_at,
    }));
  }

  async addFact(fact: Omit<MemoryFact, 'id' | 'detectedAt'>): Promise<MemoryFact> {
    const existingFacts = await this.getFacts(fact.contactId);
    const normalized = fact.fact.trim().toLowerCase();
    const duplicate = existingFacts.find(
      (f) => f.category === fact.category && f.fact.trim().toLowerCase() === normalized
    );
    if (duplicate) {
      return duplicate;
    }

    const row: any = {
      contact_id: fact.contactId,
      category: fact.category,
      fact: fact.fact.trim(),
    };
    if (this.ownerId) row.owner_id = this.ownerId;

    const { data, error } = await this.client
      .from('memory_facts')
      .insert(row)
      .select('*')
      .single();

    if (error) throw error;

    return {
      id: data.id,
      contactId: data.contact_id,
      category: data.category,
      fact: data.fact,
      detectedAt: data.detected_at,
    };
  }

  async deleteFact(id: string): Promise<boolean> {
    const { error } = await this.client.from('memory_facts').delete().eq('id', id);
    return !error;
  }

  // --- Reports ---
  async getReports(contactId: string, period?: string): Promise<ContactReport[]> {
    let query = this.client
      .from('contact_reports')
      .select('*')
      .eq('contact_id', contactId)
      .order('created_at', { ascending: false });

    if (period) {
      query = query.eq('period', period);
    }

    const { data, error } = await query;
    if (error) throw error;

    return (data || []).map((row: any) => ({
      id: row.id,
      contactId: row.contact_id,
      period: row.period,
      startDate: row.start_date,
      endDate: row.end_date,
      metrics: row.metrics,
      aiNarrative: row.ai_narrative,
      keyMilestones: row.key_milestones,
      coachingTips: row.coaching_tips,
      createdAt: row.created_at,
    }));
  }

  async saveReport(report: Omit<ContactReport, 'id' | 'createdAt'>): Promise<ContactReport> {
    const row: any = {
      contact_id: report.contactId,
      period: report.period,
      start_date: report.startDate,
      end_date: report.endDate,
      metrics: report.metrics,
      ai_narrative: report.aiNarrative,
      key_milestones: report.keyMilestones,
      coaching_tips: report.coachingTips,
    };
    if (this.ownerId) row.owner_id = this.ownerId;

    const { data, error } = await this.client
      .from('contact_reports')
      .insert(row)
      .select('*')
      .single();

    if (error) throw error;

    return {
      id: data.id,
      contactId: data.contact_id,
      period: data.period,
      startDate: data.start_date,
      endDate: data.end_date,
      metrics: data.metrics,
      aiNarrative: data.ai_narrative,
      keyMilestones: data.key_milestones,
      coachingTips: data.coaching_tips,
      createdAt: data.created_at,
    };
  }

  // --- Settings ---
  async getSettings(): Promise<AISettings> {
    const { data, error } = await this.client
      .from('system_settings')
      .select('*')
      .eq('id', 'global_config')
      .single();

    if (error || !data) {
      return {
        preferredProvider: 'gemini',
        geminiModel: 'gemini-1.5-flash',
        openrouterBaseUrl: 'https://openrouter.ai/api/v1',
        openrouterModel: 'meta-llama/llama-3.3-70b-instruct:free',
        anthropicModel: 'claude-3-5-haiku-latest',
        filterExplicit: true,
        quietHoursStart: '23:30',
        quietHoursEnd: '08:30',
        minDelaySeconds: 120,
        maxDelaySeconds: 420,
      };
    }

    // Read ciphertext columns and decrypt, keeping tolerant reads of legacy plaintext
    const rawGemini = data.gemini_api_key_ciphertext || data.gemini_api_key_deprecated || data.gemini_api_key || '';
    const rawOpenrouter = data.openrouter_api_key_ciphertext || data.openrouter_api_key_deprecated || data.openrouter_api_key || '';
    const rawAnthropic = data.anthropic_api_key_ciphertext || data.anthropic_api_key_deprecated || data.anthropic_api_key || '';

    return {
      preferredProvider: data.preferred_provider,
      geminiApiKey: rawGemini ? safeDecrypt(rawGemini) : '',
      geminiModel: data.gemini_model,
      openrouterApiKey: rawOpenrouter ? safeDecrypt(rawOpenrouter) : '',
      openrouterBaseUrl: data.openrouter_base_url,
      openrouterModel: data.openrouter_model,
      anthropicApiKey: rawAnthropic ? safeDecrypt(rawAnthropic) : '',
      anthropicModel: data.anthropic_model,
      layaEndpointUrl: data.laya_endpoint_url,
      filterExplicit: data.filter_explicit,
      quietHoursStart: data.quiet_hours_start,
      quietHoursEnd: data.quiet_hours_end,
      minDelaySeconds: data.min_delay_seconds,
      maxDelaySeconds: data.max_delay_seconds,
      timezone: data.timezone,
      dailyCapPerContact: data.daily_cap_per_contact,
      dailyCapPerPlatform: data.daily_cap_per_platform,
      requireApprovalForAll: data.require_approval_for_all,
      emergencyStop: data.emergency_stop ?? false,
    };
  }

  async updateSettings(updates: Partial<AISettings>): Promise<AISettings> {
    const row: any = {
      id: 'global_config',
      updated_at: new Date().toISOString(),
      encryption_key_id: secretBox.getActiveKeyId() || 'k1',
    };
    if (this.ownerId) {
      row.owner_id = this.ownerId;
    }
    if (updates.preferredProvider !== undefined) row.preferred_provider = updates.preferredProvider;
    if (updates.geminiApiKey !== undefined) {
      row.gemini_api_key_ciphertext = updates.geminiApiKey ? safeEncrypt(updates.geminiApiKey) : '';
    }
    if (updates.geminiModel !== undefined) row.gemini_model = updates.geminiModel;
    if (updates.openrouterApiKey !== undefined) {
      row.openrouter_api_key_ciphertext = updates.openrouterApiKey ? safeEncrypt(updates.openrouterApiKey) : '';
    }
    if (updates.openrouterBaseUrl !== undefined) row.openrouter_base_url = updates.openrouterBaseUrl;
    if (updates.openrouterModel !== undefined) row.openrouter_model = updates.openrouterModel;
    if (updates.anthropicApiKey !== undefined) {
      row.anthropic_api_key_ciphertext = updates.anthropicApiKey ? safeEncrypt(updates.anthropicApiKey) : '';
    }
    if (updates.anthropicModel !== undefined) row.anthropic_model = updates.anthropicModel;
    if (updates.layaEndpointUrl !== undefined) row.laya_endpoint_url = updates.layaEndpointUrl;
    if (updates.filterExplicit !== undefined) row.filter_explicit = updates.filterExplicit;
    if (updates.quietHoursStart !== undefined) row.quiet_hours_start = updates.quietHoursStart;
    if (updates.quietHoursEnd !== undefined) row.quiet_hours_end = updates.quietHoursEnd;
    if (updates.minDelaySeconds !== undefined) row.min_delay_seconds = updates.minDelaySeconds;
    if (updates.maxDelaySeconds !== undefined) row.max_delay_seconds = updates.maxDelaySeconds;
    if (updates.timezone !== undefined) row.timezone = updates.timezone;
    if (updates.dailyCapPerContact !== undefined) row.daily_cap_per_contact = updates.dailyCapPerContact;
    if (updates.dailyCapPerPlatform !== undefined) row.daily_cap_per_platform = updates.dailyCapPerPlatform;
    if (updates.requireApprovalForAll !== undefined) row.require_approval_for_all = updates.requireApprovalForAll;
    if (updates.emergencyStop !== undefined) row.emergency_stop = updates.emergencyStop;

    const { data, error } = await this.client
      .from('system_settings')
      .upsert(row)
      .select('*')
      .single();

    if (error) throw error;
    return this.getSettings();
  }

  // --- Personality Presets ---
  async getPersonalityPresets(): Promise<PersonalityPreset[]> {
    const { data, error } = await this.client
      .from('personality_presets')
      .select('*')
      .order('name', { ascending: true });

    if (error || !data) return [];

    return data.map((row: any) => ({
      id: row.id,
      name: row.name,
      category: row.category,
      description: row.description,
      behavioralRules: row.behavioral_rules || [],
      exampleReplies: row.example_replies || [],
      preferredStrategies: row.preferred_strategies || [],
      defaultTone: row.default_tone,
      isCustom: true,
    }));
  }

  async savePersonalityPreset(preset: PersonalityPreset): Promise<PersonalityPreset> {
    const row: any = {
      id: preset.id,
      name: preset.name,
      category: preset.category,
      description: preset.description,
      behavioral_rules: preset.behavioralRules,
      example_replies: preset.exampleReplies,
      preferred_strategies: preset.preferredStrategies,
      default_tone: preset.defaultTone,
      is_custom: true,
    };
    if (this.ownerId) row.owner_id = this.ownerId;

    const { data, error } = await this.client
      .from('personality_presets')
      .upsert(row)
      .select('*')
      .single();

    if (error) throw error;

    return {
      id: data.id,
      name: data.name,
      category: data.category,
      description: data.description,
      behavioralRules: data.behavioral_rules,
      exampleReplies: data.example_replies,
      preferredStrategies: data.preferred_strategies,
      defaultTone: data.default_tone,
      isCustom: true,
    };
  }

  async deletePersonalityPreset(id: string): Promise<boolean> {
    const { error } = await this.client.from('personality_presets').delete().eq('id', id);
    return !error;
  }

  // --- Queue, Watcher & Audit ---
  getPendingQueue(): QueuedAutoReply[] {
    return this.inMemoryQueue.map((item) => ({ ...item }));
  }

  savePendingQueue(items: QueuedAutoReply[]): void {
    this.inMemoryQueue = items.map((item) => ({ ...item }));
    this.mirrorPendingQueue();
  }

  private mirrorPendingQueue(): void {
    if (this.queueSyncInProgress || this.queueSyncRetry) return;

    const snapshot = this.inMemoryQueue;
    this.queueSyncInProgress = true;
    void this.syncPendingQueueToSupabase(snapshot).then(
      () => {
        this.queueSyncInProgress = false;
        if (this.inMemoryQueue !== snapshot) this.mirrorPendingQueue();
      },
      (error) => {
        this.queueSyncInProgress = false;
        console.warn('[SupabaseStore] Queue mirror sync failed, retrying in 30 seconds.', error?.code ?? '');
        this.queueSyncRetry = setTimeout(() => {
          this.queueSyncRetry = null;
          this.mirrorPendingQueue();
        }, 30_000);
        this.queueSyncRetry.unref();
      }
    );
  }

  private async syncPendingQueueToSupabase(items: QueuedAutoReply[]): Promise<void> {
    const { error } = await this.client.rpc('sync_queued_auto_replies', {
      queue_owner: this.ownerId,
      queue_items: items.map((item) => ({
        id: item.id,
        contact_id: item.contactId,
        message_id: item.messageId ?? item.incomingMessageId ?? null,
        suggestion_id: item.suggestionId || null,
        selected_text: item.selectedText,
        platform: item.platform ?? null,
        delay_seconds: item.delaySeconds,
        scheduled_time: item.scheduledTime ?? null,
        status: item.status,
        pause_reason: item.pauseReason ?? null,
      })),
    }).abortSignal(AbortSignal.timeout(15_000));
    if (error) throw error;
  }

  getWatcherState(): Record<string, { lastMessageHash: string; timestamp: string }> {
    return { ...this.inMemoryWatcherState };
  }

  saveWatcherState(state: Record<string, { lastMessageHash: string; timestamp: string }>): void {
    this.inMemoryWatcherState = { ...state };
    void this.syncWatcherStateToSupabase(state);
  }

  private async syncWatcherStateToSupabase(
    state: Record<string, { lastMessageHash: string; timestamp: string }>
  ): Promise<void> {
    try {
      const entries = Object.entries(state);
      if (entries.length === 0) return;
      const rows = entries.map(([contactId, val]) => ({
        contact_id: contactId,
        ...(this.ownerId ? { owner_id: this.ownerId } : {}),
        last_message_hash: val.lastMessageHash,
        timestamp: val.timestamp,
        updated_at: new Date().toISOString(),
      }));
      await this.client.from('watcher_state').upsert(rows);
    } catch (err) {
      console.warn('[SupabaseStore] Failed to sync watcher state:', (err as Error).message);
    }
  }

  async getAuditLogs(limit: number = 500): Promise<AuditLogEntry[]> {
    const { data, error } = await this.client
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) throw error;
    return (data || []).map((row: any) => ({
      id: row.id,
      timestamp: row.created_at,
      createdAt: row.created_at,
      action: row.action,
      contactId: row.contact_id ?? undefined,
      platform: row.platform,
      details: row.details,
      metadata: row.metadata,
    }));
  }

  async logAuditEvent(entry: Omit<AuditLogEntry, 'id' | 'createdAt' | 'timestamp'> & { timestamp?: string; createdAt?: string }): Promise<AuditLogEntry> {
    const sanitizedDetails = redactPii(entry.details);
    const sanitizedMetadata = entry.metadata ? redactPiiObject(entry.metadata) : undefined;

    const row: any = {
      action: entry.action,
      contact_id: entry.contactId,
      platform: entry.platform,
      details: sanitizedDetails,
      metadata: sanitizedMetadata,
    };
    if (this.ownerId) {
      row.owner_id = this.ownerId;
    }
    try {
      const { data, error } = await this.client
        .from('audit_logs')
        .insert(row)
        .select('*')
        .single();
      if (!error && data) {
        return {
          id: data.id,
          timestamp: data.created_at || new Date().toISOString(),
          createdAt: data.created_at,
          action: data.action,
          contactId: data.contact_id,
          platform: data.platform,
          details: data.details,
          metadata: data.metadata,
        };
      }
    } catch {
      // Fallback
    }
    return {
      id: String(Date.now()),
      timestamp: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      ...entry,
      details: sanitizedDetails,
      metadata: sanitizedMetadata,
    };
  }

  async purgeOlderThan(table: PurgeableTable, cutoff: Date | string): Promise<number> {
    const cutoffIso = typeof cutoff === 'string' ? cutoff : cutoff.toISOString();
    let tableName: string;
    let timeColumn: string;

    if (table === 'messages') {
      tableName = 'messages';
      timeColumn = 'timestamp';
    } else if (table === 'suggestions') {
      tableName = 'suggestions';
      timeColumn = 'created_at';
    } else if (table === 'audit_logs' || table === 'auditLogs') {
      tableName = 'audit_logs';
      timeColumn = 'created_at';
    } else {
      return 0;
    }

    let query = this.client.from(tableName).delete().lt(timeColumn, cutoffIso);
    if (this.ownerId) {
      query = query.eq('owner_id', this.ownerId);
    }
    const { data, error } = await query.select('id');
    if (error) throw error;
    return data ? data.length : 0;
  }

  async getDailySendCount(contactId?: string, platform?: string): Promise<number> {
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    let query = this.client
      .from('messages')
      .select('id', { count: 'exact', head: true })
      .eq('sender', 'me')
      .eq('status', 'sent')
      .gte('timestamp', oneDayAgo);

    if (contactId) {
      query = query.eq('contact_id', contactId);
    }
    if (platform) {
      query = query.eq('platform', platform);
    }

    const { count, error } = await query;
    if (error || count === null) return 0;
    return count;
  }
}
