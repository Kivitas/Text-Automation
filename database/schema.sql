-- ============================================================================
-- Supabase Schema for Vibe (Social Communication Copilot)
-- Hardened Single-Owner Architecture with AES-256-GCM Envelope Encryption,
-- Strict Row-Level Security (RLS), and Append-Only Audit Logging.
-- Compatible with PostgreSQL 15+ / Supabase
-- ============================================================================

-- ----------------------------------------------------------------------------
-- CRITICAL SECURITY SETUP INSTRUCTIONS FOR OPERATORS:
-- 1. Authentication Settings (Supabase Dashboard -> Authentication -> Settings):
--    - DISABLE "Allow new users to sign up" immediately after registering the
--      single owner account. This blocks unauthorized accounts from querying the API.
--    - ENFORCE Multi-Factor Authentication (MFA / TOTP) on the owner account.
--    - Set OTP expiry to 300 seconds.
-- 2. Storage Buckets:
--    - Vibe stores all contact avatars and media as external URLs or local files.
--    - DO NOT create any public storage buckets in Supabase Storage.
-- 3. Service Role Key Hygiene:
--    - The Supabase service_role key must ONLY reside in backend environment
--      variables on the secure Oracle Cloud VPS. NEVER expose it to client code.
-- 4. Application-Layer Envelope Encryption:
--    - All third-party LLM API keys in system_settings are encrypted using
--      AES-256-GCM by the backend (secretBox.ts) using VIBE_DATA_KEY. Plaintext
--      API keys are never written to PostgreSQL.
-- ----------------------------------------------------------------------------

-- Enable cryptographic UUID and hashing extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- Stored Helper Functions (Hardened search_path to prevent CWE-426 attacks)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    NEW.updated_at = pg_catalog.now();
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_audit_log_updates()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    RAISE EXCEPTION 'Audit log entries are immutable and cannot be updated.';
END;
$$;

-- ============================================================================
-- 1. Contacts Table
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID DEFAULT auth.uid(),
    name TEXT NOT NULL,
    handle TEXT,
    avatar_url TEXT,
    platform TEXT NOT NULL DEFAULT 'instagram',
    current_relationship TEXT NOT NULL DEFAULT 'talking_stage',
    desired_relationship TEXT NOT NULL DEFAULT 'dating',
    tone JSONB NOT NULL DEFAULT '{
        "flirtiness": 65,
        "friendliness": 80,
        "humor": 75,
        "formality": 20,
        "messageLength": "short",
        "emojiUsage": "moderate"
    }'::jsonb,
    personality JSONB NOT NULL DEFAULT '{
        "primaryPersonality": "crush",
        "secondaryPersonality": "witty",
        "blendWeight": 70,
        "intensity": 80,
        "customInstructions": "",
        "nicknames": [],
        "insideJokes": [],
        "boundaries": []
    }'::jsonb,
    notes TEXT DEFAULT '',
    automation_mode TEXT NOT NULL DEFAULT 'manual_review',
    auto_reply_timer_sec INTEGER NOT NULL DEFAULT 240,
    is_auto_reply_enabled BOOLEAN NOT NULL DEFAULT false,
    last_interaction_at TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),

    CONSTRAINT chk_contacts_name_length CHECK (char_length(name) > 0 AND char_length(name) <= 255),
    CONSTRAINT chk_contacts_platform CHECK (platform IN ('instagram', 'whatsapp', 'telegram', 'discord', 'custom')),
    CONSTRAINT chk_contacts_relationship_stage CHECK (
        current_relationship IN ('stranger', 'acquaintance', 'talking_stage', 'close_friend', 'crush', 'dating', 'partner', 'networking')
    ),
    CONSTRAINT chk_contacts_desired_relationship CHECK (
        desired_relationship IN ('stranger', 'acquaintance', 'talking_stage', 'close_friend', 'crush', 'dating', 'partner', 'networking')
    ),
    CONSTRAINT chk_contacts_automation_mode CHECK (
        automation_mode IN ('manual_review', 'delayed_auto', 'strictly_manual')
    )
);

CREATE INDEX IF NOT EXISTS idx_contacts_owner_updated ON public.contacts(owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_contacts_updated_at ON public.contacts(updated_at DESC);

-- ============================================================================
-- 2. Messages Table
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID DEFAULT auth.uid(),
    contact_id UUID REFERENCES public.contacts(id) ON DELETE CASCADE,
    platform TEXT NOT NULL DEFAULT 'instagram',
    sender TEXT NOT NULL,
    text TEXT NOT NULL,
    timestamp TIMESTAMPTZ DEFAULT now(),
    status TEXT NOT NULL DEFAULT 'received',
    created_at TIMESTAMPTZ DEFAULT now(),

    CONSTRAINT chk_messages_sender CHECK (sender IN ('them', 'me')),
    CONSTRAINT chk_messages_status CHECK (status IN ('received', 'draft', 'pending_approval', 'sent', 'failed', 'delivery_uncertain')),
    CONSTRAINT chk_messages_platform CHECK (platform IN ('instagram', 'whatsapp', 'telegram', 'discord', 'custom')),
    CONSTRAINT chk_messages_text_length CHECK (char_length(text) > 0 AND char_length(text) <= 10000)
);

CREATE INDEX IF NOT EXISTS idx_messages_contact_id ON public.messages(contact_id);
CREATE INDEX IF NOT EXISTS idx_messages_timestamp ON public.messages(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_messages_contact_timestamp ON public.messages(contact_id, timestamp ASC);
CREATE INDEX IF NOT EXISTS idx_messages_retention_timestamp ON public.messages(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_messages_owner_retention ON public.messages(owner_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_messages_sender_status ON public.messages(sender, status, timestamp DESC);

-- ============================================================================
-- 3. Suggestions Table (Ephemeral AI Option Drafts)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.suggestions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID DEFAULT auth.uid(),
    contact_id UUID REFERENCES public.contacts(id) ON DELETE CASCADE,
    incoming_message_id UUID REFERENCES public.messages(id) ON DELETE CASCADE,
    options JSONB NOT NULL,
    chosen_option_index INTEGER,
    edited_final_text TEXT,
    laya_analysis JSONB DEFAULT NULL,
    generated_by TEXT NOT NULL DEFAULT 'heuristics',
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_suggestions_contact_created ON public.suggestions(contact_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_suggestions_retention_created ON public.suggestions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_suggestions_owner_retention ON public.suggestions(owner_id, created_at DESC);

-- ============================================================================
-- 4. Heuristic Rules Table (Instant anti-dry triggers)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.heuristic_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID DEFAULT auth.uid(),
    name TEXT NOT NULL UNIQUE,
    pattern TEXT NOT NULL,
    is_regex BOOLEAN NOT NULL DEFAULT false,
    trigger_context TEXT NOT NULL DEFAULT 'general',
    applicable_stages JSONB NOT NULL DEFAULT '["talking_stage", "crush", "dating"]'::jsonb,
    response_templates JSONB NOT NULL,
    explanation TEXT NOT NULL,
    priority INTEGER NOT NULL DEFAULT 10,
    enabled BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),

    CONSTRAINT chk_heuristic_rules_priority CHECK (priority >= 0 AND priority <= 1000)
);

CREATE INDEX IF NOT EXISTS idx_heuristic_rules_priority ON public.heuristic_rules(priority DESC);
CREATE INDEX IF NOT EXISTS idx_heuristic_rules_owner ON public.heuristic_rules(owner_id);

-- ============================================================================
-- 5. Memory Facts Table (What she mentioned)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.memory_facts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID DEFAULT auth.uid(),
    contact_id UUID REFERENCES public.contacts(id) ON DELETE CASCADE,
    category TEXT NOT NULL DEFAULT 'preference',
    fact TEXT NOT NULL,
    detected_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_memory_facts_contact ON public.memory_facts(contact_id);
CREATE INDEX IF NOT EXISTS idx_memory_facts_owner ON public.memory_facts(owner_id);

-- ============================================================================
-- 6. Reports Table (Daily, Weekly, Monthly, Yearly)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.contact_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID DEFAULT auth.uid(),
    contact_id UUID REFERENCES public.contacts(id) ON DELETE CASCADE,
    period TEXT NOT NULL,
    start_date TIMESTAMPTZ NOT NULL,
    end_date TIMESTAMPTZ NOT NULL,
    metrics JSONB NOT NULL,
    ai_narrative TEXT NOT NULL,
    key_milestones JSONB NOT NULL DEFAULT '[]'::jsonb,
    coaching_tips JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT now(),

    CONSTRAINT chk_contact_reports_period CHECK (period IN ('daily', 'weekly', 'monthly', 'yearly'))
);

CREATE INDEX IF NOT EXISTS idx_reports_contact_period ON public.contact_reports(contact_id, period);
CREATE INDEX IF NOT EXISTS idx_reports_owner ON public.contact_reports(owner_id);

-- ============================================================================
-- 7. System Settings Table (Zero-Plaintext Third-Party API Keys)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.system_settings (
    id TEXT PRIMARY KEY DEFAULT 'global_config',
    owner_id UUID DEFAULT auth.uid(),
    preferred_provider TEXT NOT NULL DEFAULT 'gemini',
    gemini_api_key_ciphertext TEXT DEFAULT '',
    gemini_model TEXT DEFAULT '',
    openrouter_api_key_ciphertext TEXT DEFAULT '',
    openrouter_base_url TEXT DEFAULT 'https://openrouter.ai/api/v1',
    openrouter_model TEXT DEFAULT '',
    anthropic_api_key_ciphertext TEXT DEFAULT '',
    anthropic_model TEXT DEFAULT '',
    mistral_api_key_ciphertext TEXT DEFAULT '',
    mistral_model TEXT DEFAULT '',
    qwen_api_key_ciphertext TEXT DEFAULT '',
    qwen_model TEXT DEFAULT '',
    deepseek_api_key_ciphertext TEXT DEFAULT '',
    deepseek_model TEXT DEFAULT '',
    openai_api_key_ciphertext TEXT DEFAULT '',
    openai_model TEXT DEFAULT '',
    custom_instructions TEXT NOT NULL DEFAULT '',
    encryption_key_id VARCHAR(64) DEFAULT 'k1',
    timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
    daily_cap_per_contact INTEGER NOT NULL DEFAULT 25,
    daily_cap_per_platform INTEGER NOT NULL DEFAULT 100,
    require_approval_for_all BOOLEAN NOT NULL DEFAULT FALSE,
    filter_explicit BOOLEAN NOT NULL DEFAULT true,
    quiet_hours_start TEXT NOT NULL DEFAULT '23:30',
    quiet_hours_end TEXT NOT NULL DEFAULT '08:30',
    min_delay_seconds INTEGER NOT NULL DEFAULT 120,
    max_delay_seconds INTEGER NOT NULL DEFAULT 480,
    laya_endpoint_url TEXT DEFAULT '',
    emergency_stop BOOLEAN NOT NULL DEFAULT false,
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Seed Initial System Settings
INSERT INTO public.system_settings (id) VALUES ('global_config') ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 8. Custom / Editable Personality Presets Table
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.personality_presets (
    id TEXT PRIMARY KEY,
    owner_id UUID DEFAULT auth.uid(),
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    behavioral_rules JSONB NOT NULL DEFAULT '[]'::jsonb,
    example_replies JSONB NOT NULL DEFAULT '[]'::jsonb,
    preferred_strategies JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_custom BOOLEAN NOT NULL DEFAULT false,
    updated_at TIMESTAMPTZ DEFAULT now(),

    CONSTRAINT chk_personality_presets_category CHECK (category IN ('everyday', 'emotional', 'relationship', 'special', 'custom'))
);

CREATE INDEX IF NOT EXISTS idx_personality_presets_owner ON public.personality_presets(owner_id);

-- ============================================================================
-- 9. Audit Logs Table (Append-Only Ledger)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID DEFAULT auth.uid(),
    contact_id UUID REFERENCES public.contacts(id) ON DELETE SET NULL,
    platform VARCHAR(50) NOT NULL,
    action VARCHAR(50) NOT NULL,
    details TEXT,
    message_preview TEXT,
    approved_by VARCHAR(50) DEFAULT 'human',
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_audit_logs_action CHECK (
        action IN (
            'message_sent', 'message_queued', 'message_blocked', 'emergency_stop',
            'approval_granted', 'approval_rejected', 'selector_warning', 'cap_exceeded',
            'auto_reply_enqueued', 'send_failed', 'retention_purge', 'contact_deleted',
            'keys_rotated', 'settings_updated'
        )
    )
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_contact_date ON public.audit_logs(contact_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_retention_created ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_owner_retention ON public.audit_logs(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON public.audit_logs(action, created_at DESC);

-- ============================================================================
-- TRIGGERS: updated_at & Audit Log Immutability
-- ============================================================================
DROP TRIGGER IF EXISTS trg_contacts_updated_at ON public.contacts;
CREATE TRIGGER trg_contacts_updated_at
    BEFORE UPDATE ON public.contacts
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_heuristic_rules_updated_at ON public.heuristic_rules;
CREATE TRIGGER trg_heuristic_rules_updated_at
    BEFORE UPDATE ON public.heuristic_rules
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_system_settings_updated_at ON public.system_settings;
CREATE TRIGGER trg_system_settings_updated_at
    BEFORE UPDATE ON public.system_settings
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_personality_presets_updated_at ON public.personality_presets;
CREATE TRIGGER trg_personality_presets_updated_at
    BEFORE UPDATE ON public.personality_presets
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
    BEFORE UPDATE ON public.audit_logs
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_audit_log_updates();

-- ============================================================================
-- PERMISSIONS HARDENING: REVOKE ALL FROM ANON AND PUBLIC
-- ============================================================================
REVOKE ALL ON SCHEMA public FROM anon, public;
GRANT USAGE ON SCHEMA public TO authenticated, service_role;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, public;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated, service_role;

REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, public;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;

REVOKE ALL ON ALL ROUTINES IN SCHEMA public FROM anon, public;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, public;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON ROUTINES FROM anon, public;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON ROUTINES TO authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, public;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated, service_role;

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- Strict Single-Owner Scoping & Explicit service_role Full Access
-- ============================================================================

ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contacts FORCE ROW LEVEL SECURITY;

ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages FORCE ROW LEVEL SECURITY;

ALTER TABLE public.suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suggestions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.heuristic_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.heuristic_rules FORCE ROW LEVEL SECURITY;

ALTER TABLE public.memory_facts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memory_facts FORCE ROW LEVEL SECURITY;

ALTER TABLE public.contact_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_reports FORCE ROW LEVEL SECURITY;

ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings FORCE ROW LEVEL SECURITY;

ALTER TABLE public.personality_presets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.personality_presets FORCE ROW LEVEL SECURITY;

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;

-- Contacts Policies
CREATE POLICY "owner_manage_contacts" ON public.contacts
    FOR ALL TO authenticated
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "service_role_manage_contacts" ON public.contacts
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

-- Messages Policies
CREATE POLICY "owner_manage_messages" ON public.messages
    FOR ALL TO authenticated
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "service_role_manage_messages" ON public.messages
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

-- Suggestions Policies
CREATE POLICY "owner_manage_suggestions" ON public.suggestions
    FOR ALL TO authenticated
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "service_role_manage_suggestions" ON public.suggestions
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

-- Heuristic Rules Policies
CREATE POLICY "owner_select_heuristic_rules" ON public.heuristic_rules
    FOR SELECT TO authenticated
    USING (auth.uid() = owner_id OR owner_id IS NULL);

CREATE POLICY "owner_modify_heuristic_rules" ON public.heuristic_rules
    FOR ALL TO authenticated
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "service_role_manage_heuristic_rules" ON public.heuristic_rules
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

-- Memory Facts Policies
CREATE POLICY "owner_manage_memory_facts" ON public.memory_facts
    FOR ALL TO authenticated
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "service_role_manage_memory_facts" ON public.memory_facts
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

-- Contact Reports Policies
CREATE POLICY "owner_manage_contact_reports" ON public.contact_reports
    FOR ALL TO authenticated
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "service_role_manage_contact_reports" ON public.contact_reports
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

-- System Settings Policies
CREATE POLICY "owner_manage_system_settings" ON public.system_settings
    FOR ALL TO authenticated
    USING (auth.uid() = owner_id OR owner_id IS NULL)
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "service_role_manage_system_settings" ON public.system_settings
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

-- Personality Presets Policies
CREATE POLICY "owner_select_personality_presets" ON public.personality_presets
    FOR SELECT TO authenticated
    USING (auth.uid() = owner_id OR owner_id IS NULL);

CREATE POLICY "owner_modify_personality_presets" ON public.personality_presets
    FOR ALL TO authenticated
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "service_role_manage_personality_presets" ON public.personality_presets
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

-- Audit Logs Policies (Append-Only)
CREATE POLICY "owner_select_audit_logs" ON public.audit_logs
    FOR SELECT TO authenticated
    USING (auth.uid() = owner_id);

CREATE POLICY "owner_insert_audit_logs" ON public.audit_logs
    FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "service_role_select_audit_logs" ON public.audit_logs
    FOR SELECT TO service_role
    USING (true);

CREATE POLICY "service_role_insert_audit_logs" ON public.audit_logs
    FOR INSERT TO service_role
    WITH CHECK (true);

CREATE POLICY "service_role_delete_audit_logs" ON public.audit_logs
    FOR DELETE TO service_role
    USING (true);

-- ============================================================================
-- INITIAL SEED DATA
-- ============================================================================

-- Essential Anti-Dry Heuristics (Zero-Cost Instant Rules)
INSERT INTO public.heuristic_rules (name, pattern, is_regex, trigger_context, applicable_stages, response_templates, explanation, priority, enabled)
VALUES
(
    'Dry Revival for One-Word Texts',
    '^(k|kk|hmm|hmmm|ok|okay|cool|nice|lol|lmao)$',
    true,
    'dry_recovery',
    '["talking_stage", "crush", "dating"]'::jsonb,
    '[
        "Careful now, don''t hit me with an entire novel all at once 💀",
        "Wait, are you always this talkative or is today a special occasion? 😂",
        "Suspiciously short reply... what trouble are you causing right now?"
    ]'::jsonb,
    'Pokes gentle fun at low-effort texts without being defensive, immediately injecting playful tension.',
    100,
    true
),
(
    'Morning Greeting with Flirty Banter',
    '^(good morning|morning|gm|mornin)$',
    true,
    'greeting',
    '["talking_stage", "crush", "dating"]'::jsonb,
    '[
        "Look who finally woke up! Surviving the day so far?",
        "Morning! Tell me coffee happened already or should everyone avoid eye contact? ☕",
        "Good morning sunshine. Don''t work too hard today ✨"
    ]'::jsonb,
    'Transfers high energy with warm playful teasing instead of dry, generic "good morning hru".',
    90,
    true
),
(
    'Night Closer with Charm',
    '^(good night|goodnight|gn|sleep well)$',
    true,
    'closer',
    '["talking_stage", "crush", "dating"]'::jsonb,
    '[
        "Goodnight! Don''t stay up doom-scrolling reels for two hours 😴",
        "Sleep well! Try to dream of something fun for once ✨",
        "Night! Chat tomorrow when we''re both functioning humans again."
    ]'::jsonb,
    'Ends the conversation on a high note while setting an easy expectation for tomorrow.',
    85,
    true
),
(
    'Tease on "I am bored"',
    '^(i am bored|im bored|so bored)$',
    true,
    'dry_recovery',
    '["talking_stage", "crush", "dating"]'::jsonb,
    '[
        "Being bored is a choice, what thrilling mischief are we getting into?",
        "If you''re that bored, tell me your most controversial hot take. I will judge you accordingly.",
        "That sounds like an invitation to entertain you, but what''s in it for me? 😏"
    ]'::jsonb,
    'Flips boredom into a challenge and a ping-pong debate topic.',
    95,
    true
)
ON CONFLICT (name) DO NOTHING;
