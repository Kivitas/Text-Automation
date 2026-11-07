-- ============================================================================
-- Migration: 20261107000003_rls_single_owner_policies.sql
-- Description: Enforces strict Single-Owner Row-Level Security (RLS), forces RLS
--              across all tables, revokes all privileges from anon/public, creates
--              explicit service_role policies, and makes audit_logs append-only.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Revoke Permissions from anon and public
-- Guarantees that unauthenticated/anonymous access cannot read or write any table.
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 2. Drop Legacy Insecure Policies (USING (true) for authenticated)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Allow authenticated access on contacts" ON public.contacts;
DROP POLICY IF EXISTS "Allow authenticated access on messages" ON public.messages;
DROP POLICY IF EXISTS "Allow authenticated access on suggestions" ON public.suggestions;
DROP POLICY IF EXISTS "Allow authenticated access on heuristic_rules" ON public.heuristic_rules;
DROP POLICY IF EXISTS "Allow authenticated access on memory_facts" ON public.memory_facts;
DROP POLICY IF EXISTS "Allow authenticated access on contact_reports" ON public.contact_reports;
DROP POLICY IF EXISTS "Allow authenticated access on system_settings" ON public.system_settings;
DROP POLICY IF EXISTS "Allow authenticated access on personality_presets" ON public.personality_presets;
DROP POLICY IF EXISTS "Allow authenticated access on audit_logs" ON public.audit_logs;

-- Clean up any prior attempts
DROP POLICY IF EXISTS "owner_manage_contacts" ON public.contacts;
DROP POLICY IF EXISTS "service_role_manage_contacts" ON public.contacts;
DROP POLICY IF EXISTS "owner_manage_messages" ON public.messages;
DROP POLICY IF EXISTS "service_role_manage_messages" ON public.messages;
DROP POLICY IF EXISTS "owner_manage_suggestions" ON public.suggestions;
DROP POLICY IF EXISTS "service_role_manage_suggestions" ON public.suggestions;
DROP POLICY IF EXISTS "owner_select_heuristic_rules" ON public.heuristic_rules;
DROP POLICY IF EXISTS "owner_modify_heuristic_rules" ON public.heuristic_rules;
DROP POLICY IF EXISTS "service_role_manage_heuristic_rules" ON public.heuristic_rules;
DROP POLICY IF EXISTS "owner_manage_memory_facts" ON public.memory_facts;
DROP POLICY IF EXISTS "service_role_manage_memory_facts" ON public.memory_facts;
DROP POLICY IF EXISTS "owner_manage_contact_reports" ON public.contact_reports;
DROP POLICY IF EXISTS "service_role_manage_contact_reports" ON public.contact_reports;
DROP POLICY IF EXISTS "owner_manage_system_settings" ON public.system_settings;
DROP POLICY IF EXISTS "service_role_manage_system_settings" ON public.system_settings;
DROP POLICY IF EXISTS "owner_select_personality_presets" ON public.personality_presets;
DROP POLICY IF EXISTS "owner_modify_personality_presets" ON public.personality_presets;
DROP POLICY IF EXISTS "service_role_manage_personality_presets" ON public.personality_presets;
DROP POLICY IF EXISTS "owner_select_audit_logs" ON public.audit_logs;
DROP POLICY IF EXISTS "owner_insert_audit_logs" ON public.audit_logs;
DROP POLICY IF EXISTS "service_role_select_audit_logs" ON public.audit_logs;
DROP POLICY IF EXISTS "service_role_insert_audit_logs" ON public.audit_logs;
DROP POLICY IF EXISTS "service_role_delete_audit_logs" ON public.audit_logs;

-- ----------------------------------------------------------------------------
-- 3. Enable and Force Row Level Security (RLS)
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 4. Single-Owner RLS Policies & Explicit service_role Policies
-- ----------------------------------------------------------------------------

-- Contacts
CREATE POLICY "owner_manage_contacts" ON public.contacts
    FOR ALL TO authenticated
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "service_role_manage_contacts" ON public.contacts
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

-- Messages
CREATE POLICY "owner_manage_messages" ON public.messages
    FOR ALL TO authenticated
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "service_role_manage_messages" ON public.messages
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

-- Suggestions
CREATE POLICY "owner_manage_suggestions" ON public.suggestions
    FOR ALL TO authenticated
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "service_role_manage_suggestions" ON public.suggestions
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

-- Heuristic Rules (Owner can view global seeded rules where owner_id is NULL or their own)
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

-- Memory Facts
CREATE POLICY "owner_manage_memory_facts" ON public.memory_facts
    FOR ALL TO authenticated
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "service_role_manage_memory_facts" ON public.memory_facts
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

-- Contact Reports
CREATE POLICY "owner_manage_contact_reports" ON public.contact_reports
    FOR ALL TO authenticated
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "service_role_manage_contact_reports" ON public.contact_reports
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

-- System Settings
CREATE POLICY "owner_manage_system_settings" ON public.system_settings
    FOR ALL TO authenticated
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "service_role_manage_system_settings" ON public.system_settings
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

-- Personality Presets (Global default presets have owner_id IS NULL)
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

-- ----------------------------------------------------------------------------
-- 5. Append-Only Audit Logs Policies
-- Authenticated users may ONLY view and insert their own audit entries.
-- NO UPDATE or DELETE policies are granted to authenticated users.
-- Only service_role may purge records exceeding data retention windows.
-- ----------------------------------------------------------------------------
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
-- Rollback Notes:
-- To revert this migration:
--   ALTER TABLE public.contacts NO FORCE ROW LEVEL SECURITY;
--   ALTER TABLE public.messages NO FORCE ROW LEVEL SECURITY;
--   ALTER TABLE public.suggestions NO FORCE ROW LEVEL SECURITY;
--   ALTER TABLE public.heuristic_rules NO FORCE ROW LEVEL SECURITY;
--   ALTER TABLE public.memory_facts NO FORCE ROW LEVEL SECURITY;
--   ALTER TABLE public.contact_reports NO FORCE ROW LEVEL SECURITY;
--   ALTER TABLE public.system_settings NO FORCE ROW LEVEL SECURITY;
--   ALTER TABLE public.personality_presets NO FORCE ROW LEVEL SECURITY;
--   ALTER TABLE public.audit_logs NO FORCE ROW LEVEL SECURITY;
--   DROP POLICY IF EXISTS "owner_manage_contacts" ON public.contacts;
--   DROP POLICY IF EXISTS "service_role_manage_contacts" ON public.contacts;
--   ... (and restore legacy policies if needed)
-- ============================================================================
