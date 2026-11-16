-- ============================================================================
-- Migration 5: Persist Queue, Watcher State & Emergency Stop in Supabase
-- ============================================================================

ALTER TABLE public.system_settings
    ADD COLUMN IF NOT EXISTS emergency_stop BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.queued_auto_replies (
    id TEXT PRIMARY KEY,
    owner_id UUID DEFAULT auth.uid(),
    contact_id UUID REFERENCES public.contacts(id) ON DELETE CASCADE,
    message_id TEXT,
    suggestion_id TEXT,
    selected_text TEXT NOT NULL,
    platform TEXT DEFAULT 'instagram',
    delay_seconds INTEGER NOT NULL DEFAULT 120,
    scheduled_time BIGINT,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_queued_auto_replies_owner ON public.queued_auto_replies(owner_id);
CREATE INDEX IF NOT EXISTS idx_queued_auto_replies_contact ON public.queued_auto_replies(contact_id);

CREATE TABLE IF NOT EXISTS public.watcher_state (
    contact_id TEXT PRIMARY KEY,
    owner_id UUID DEFAULT auth.uid(),
    last_message_hash TEXT NOT NULL,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_watcher_state_owner ON public.watcher_state(owner_id);

ALTER TABLE public.queued_auto_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.queued_auto_replies FORCE ROW LEVEL SECURITY;

ALTER TABLE public.watcher_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.watcher_state FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "owner_manage_queued_auto_replies" ON public.queued_auto_replies;
CREATE POLICY "owner_manage_queued_auto_replies" ON public.queued_auto_replies
    FOR ALL TO authenticated
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "service_role_manage_queued_auto_replies" ON public.queued_auto_replies;
CREATE POLICY "service_role_manage_queued_auto_replies" ON public.queued_auto_replies
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "owner_manage_watcher_state" ON public.watcher_state;
CREATE POLICY "owner_manage_watcher_state" ON public.watcher_state
    FOR ALL TO authenticated
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "service_role_manage_watcher_state" ON public.watcher_state;
CREATE POLICY "service_role_manage_watcher_state" ON public.watcher_state
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

GRANT ALL ON public.queued_auto_replies TO authenticated, service_role;
GRANT ALL ON public.watcher_state TO authenticated, service_role;
