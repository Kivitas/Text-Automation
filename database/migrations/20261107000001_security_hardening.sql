-- ============================================================================
-- Migration: 20261107000001_security_hardening.sql
-- Description: Security Hardening: Adds owner_id columns, data retention indexes,
--              CHECK constraints, search_path-hardened updated_at trigger, and
--              audit log immutability protections.
-- ============================================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. Helper Function: Safe updated_at trigger with hardened search_path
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

-- ----------------------------------------------------------------------------
-- 2. Add owner_id to all user tables (Defaulting to auth.uid())
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    -- contacts
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'contacts' AND column_name = 'owner_id') THEN
        ALTER TABLE public.contacts ADD COLUMN owner_id UUID DEFAULT auth.uid();
    END IF;

    -- messages
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'owner_id') THEN
        ALTER TABLE public.messages ADD COLUMN owner_id UUID DEFAULT auth.uid();
    END IF;

    -- suggestions
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'suggestions' AND column_name = 'owner_id') THEN
        ALTER TABLE public.suggestions ADD COLUMN owner_id UUID DEFAULT auth.uid();
    END IF;

    -- heuristic_rules
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'heuristic_rules' AND column_name = 'owner_id') THEN
        ALTER TABLE public.heuristic_rules ADD COLUMN owner_id UUID DEFAULT auth.uid();
    END IF;

    -- memory_facts
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'memory_facts' AND column_name = 'owner_id') THEN
        ALTER TABLE public.memory_facts ADD COLUMN owner_id UUID DEFAULT auth.uid();
    END IF;

    -- contact_reports
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'contact_reports' AND column_name = 'owner_id') THEN
        ALTER TABLE public.contact_reports ADD COLUMN owner_id UUID DEFAULT auth.uid();
    END IF;

    -- system_settings
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'system_settings' AND column_name = 'owner_id') THEN
        ALTER TABLE public.system_settings ADD COLUMN owner_id UUID DEFAULT auth.uid();
    END IF;

    -- personality_presets
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'personality_presets' AND column_name = 'owner_id') THEN
        ALTER TABLE public.personality_presets ADD COLUMN owner_id UUID DEFAULT auth.uid();
    END IF;

    -- audit_logs
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'audit_logs' AND column_name = 'owner_id') THEN
        ALTER TABLE public.audit_logs ADD COLUMN owner_id UUID DEFAULT auth.uid();
    END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3. Data Retention and Query Performance Indexes
-- ----------------------------------------------------------------------------
-- Messages: retention purge queries scan timestamp DESC and (owner_id, timestamp)
CREATE INDEX IF NOT EXISTS idx_messages_retention_timestamp ON public.messages(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_messages_owner_retention ON public.messages(owner_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_messages_sender_status ON public.messages(sender, status, timestamp DESC);

-- Audit logs: retention queries and forensic searches
CREATE INDEX IF NOT EXISTS idx_audit_logs_retention_created ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_owner_retention ON public.audit_logs(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON public.audit_logs(action, created_at DESC);

-- Suggestions: ephemeral suggestion retention
CREATE INDEX IF NOT EXISTS idx_suggestions_retention_created ON public.suggestions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_suggestions_owner_retention ON public.suggestions(owner_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 4. CHECK Constraints: Enforce Platform, Relationship Stages, and Statuses
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    -- Contacts CHECK constraints
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_contacts_name_length') THEN
        ALTER TABLE public.contacts ADD CONSTRAINT chk_contacts_name_length CHECK (char_length(name) > 0 AND char_length(name) <= 255);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_contacts_platform') THEN
        ALTER TABLE public.contacts ADD CONSTRAINT chk_contacts_platform CHECK (platform IN ('instagram', 'whatsapp', 'telegram', 'discord', 'custom'));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_contacts_relationship_stage') THEN
        ALTER TABLE public.contacts ADD CONSTRAINT chk_contacts_relationship_stage CHECK (
            current_relationship IN ('stranger', 'acquaintance', 'talking_stage', 'close_friend', 'crush', 'dating', 'partner', 'networking')
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_contacts_desired_relationship') THEN
        ALTER TABLE public.contacts ADD CONSTRAINT chk_contacts_desired_relationship CHECK (
            desired_relationship IN ('stranger', 'acquaintance', 'talking_stage', 'close_friend', 'crush', 'dating', 'partner', 'networking')
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_contacts_automation_mode') THEN
        ALTER TABLE public.contacts ADD CONSTRAINT chk_contacts_automation_mode CHECK (
            automation_mode IN ('manual_review', 'delayed_auto', 'strictly_manual')
        );
    END IF;

    -- Messages CHECK constraints
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_messages_text_length') THEN
        ALTER TABLE public.messages ADD CONSTRAINT chk_messages_text_length CHECK (char_length(text) > 0 AND char_length(text) <= 10000);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_messages_platform') THEN
        ALTER TABLE public.messages ADD CONSTRAINT chk_messages_platform CHECK (platform IN ('instagram', 'whatsapp', 'telegram', 'discord', 'custom'));
    END IF;

    -- Audit logs CHECK constraints
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_audit_logs_action') THEN
        ALTER TABLE public.audit_logs ADD CONSTRAINT chk_audit_logs_action CHECK (
            action IN (
                'message_sent', 'message_queued', 'message_blocked', 'emergency_stop',
                'approval_granted', 'approval_rejected', 'selector_warning', 'cap_exceeded',
                'auto_reply_enqueued', 'send_failed', 'retention_purge', 'contact_deleted',
                'keys_rotated', 'settings_updated'
            )
        );
    END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 5. Attach updated_at Triggers
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_contacts_updated_at ON public.contacts;
CREATE TRIGGER trg_contacts_updated_at
    BEFORE UPDATE ON public.contacts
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

-- ----------------------------------------------------------------------------
-- 6. Audit Log Immutability Protection
-- Prevent any row updates on audit_logs (append-only ledger).
-- ----------------------------------------------------------------------------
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

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
    BEFORE UPDATE ON public.audit_logs
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_audit_log_updates();

-- ============================================================================
-- Rollback Notes:
-- To revert this migration:
--   DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs;
--   DROP FUNCTION IF EXISTS public.prevent_audit_log_updates();
--   DROP TRIGGER IF EXISTS trg_contacts_updated_at ON public.contacts;
--   DROP TRIGGER IF EXISTS trg_system_settings_updated_at ON public.system_settings;
--   DROP TRIGGER IF EXISTS trg_personality_presets_updated_at ON public.personality_presets;
--   DROP FUNCTION IF EXISTS public.handle_updated_at();
--   ALTER TABLE public.contacts DROP CONSTRAINT IF EXISTS chk_contacts_name_length;
--   ALTER TABLE public.contacts DROP CONSTRAINT IF EXISTS chk_contacts_platform;
--   ALTER TABLE public.contacts DROP CONSTRAINT IF EXISTS chk_contacts_relationship_stage;
--   ALTER TABLE public.contacts DROP CONSTRAINT IF EXISTS chk_contacts_desired_relationship;
--   ALTER TABLE public.contacts DROP CONSTRAINT IF EXISTS chk_contacts_automation_mode;
--   ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS chk_messages_text_length;
--   ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS chk_messages_platform;
--   ALTER TABLE public.audit_logs DROP CONSTRAINT IF EXISTS chk_audit_logs_action;
--   DROP INDEX IF EXISTS public.idx_messages_retention_timestamp;
--   DROP INDEX IF EXISTS public.idx_messages_owner_retention;
--   DROP INDEX IF EXISTS public.idx_messages_sender_status;
--   DROP INDEX IF EXISTS public.idx_audit_logs_retention_created;
--   DROP INDEX IF EXISTS public.idx_audit_logs_owner_retention;
--   DROP INDEX IF EXISTS public.idx_audit_logs_action;
--   DROP INDEX IF EXISTS public.idx_suggestions_retention_created;
--   DROP INDEX IF EXISTS public.idx_suggestions_owner_retention;
--   ALTER TABLE public.contacts DROP COLUMN IF EXISTS owner_id;
--   ALTER TABLE public.messages DROP COLUMN IF EXISTS owner_id;
--   ALTER TABLE public.suggestions DROP COLUMN IF EXISTS owner_id;
--   ALTER TABLE public.heuristic_rules DROP COLUMN IF EXISTS owner_id;
--   ALTER TABLE public.memory_facts DROP COLUMN IF EXISTS owner_id;
--   ALTER TABLE public.contact_reports DROP COLUMN IF EXISTS owner_id;
--   ALTER TABLE public.system_settings DROP COLUMN IF EXISTS owner_id;
--   ALTER TABLE public.personality_presets DROP COLUMN IF EXISTS owner_id;
--   ALTER TABLE public.audit_logs DROP COLUMN IF EXISTS owner_id;
-- ============================================================================
