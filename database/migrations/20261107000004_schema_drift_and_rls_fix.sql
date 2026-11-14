-- ============================================================================
-- Migration 4: Schema Drift Remediation & RLS Single-Owner Policy Fixes
-- ============================================================================
-- 1. Adds missing laya_endpoint_url column on public.system_settings
-- 2. Adds missing laya_analysis JSONB column on public.suggestions
-- 3. Updates owner_manage_system_settings RLS policy to allow reading/claiming
--    the initial seeded global_config row (where owner_id IS NULL)
-- 4. Enforces security_invoker = true on system_settings_safe view if present
-- ============================================================================

ALTER TABLE public.system_settings
    ADD COLUMN IF NOT EXISTS laya_endpoint_url TEXT DEFAULT '';

ALTER TABLE public.suggestions
    ADD COLUMN IF NOT EXISTS laya_analysis JSONB DEFAULT NULL;

DROP POLICY IF EXISTS "owner_manage_system_settings" ON public.system_settings;
CREATE POLICY "owner_manage_system_settings" ON public.system_settings
    FOR ALL TO authenticated
    USING (auth.uid() = owner_id OR owner_id IS NULL)
    WITH CHECK (auth.uid() = owner_id);

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM pg_views
        WHERE schemaname = 'public' AND viewname = 'system_settings_safe'
    ) THEN
        EXECUTE 'ALTER VIEW public.system_settings_safe SET (security_invoker = true)';
    END IF;
END $$;
