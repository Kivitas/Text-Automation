ALTER TABLE public.queued_auto_replies ADD COLUMN IF NOT EXISTS pause_reason TEXT;

-- Reconcile the owner-scoped mirror as a single transaction.
CREATE OR REPLACE FUNCTION public.sync_queued_auto_replies(queue_owner UUID, queue_items JSONB)
RETURNS VOID
LANGUAGE sql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
    INSERT INTO public.queued_auto_replies AS queued (
        id, owner_id, contact_id, message_id, suggestion_id, selected_text, platform,
        delay_seconds, scheduled_time, status, pause_reason
    )
    SELECT item.id, queue_owner, item.contact_id, item.message_id, item.suggestion_id,
           item.selected_text, COALESCE(item.platform, contact.platform),
           item.delay_seconds, item.scheduled_time, item.status, item.pause_reason
    FROM jsonb_to_recordset(queue_items) AS item (
        id TEXT, contact_id UUID, message_id TEXT, suggestion_id TEXT, selected_text TEXT,
        platform TEXT, delay_seconds INTEGER, scheduled_time BIGINT, status TEXT, pause_reason TEXT
    )
    JOIN public.contacts AS contact ON contact.id = item.contact_id
    WHERE contact.owner_id IS NOT DISTINCT FROM queue_owner
    ON CONFLICT (id) DO UPDATE SET
        contact_id = EXCLUDED.contact_id,
        message_id = EXCLUDED.message_id,
        suggestion_id = EXCLUDED.suggestion_id,
        selected_text = EXCLUDED.selected_text,
        platform = EXCLUDED.platform,
        delay_seconds = EXCLUDED.delay_seconds,
        scheduled_time = EXCLUDED.scheduled_time,
        status = EXCLUDED.status,
        pause_reason = EXCLUDED.pause_reason,
        updated_at = now()
    WHERE queued.owner_id IS NOT DISTINCT FROM queue_owner;

    DELETE FROM public.queued_auto_replies AS queued
    WHERE queued.owner_id IS NOT DISTINCT FROM queue_owner
      AND NOT EXISTS (
          SELECT 1
          FROM jsonb_array_elements(queue_items) AS item
          WHERE item->>'id' = queued.id
      );
$$;

REVOKE EXECUTE ON FUNCTION public.sync_queued_auto_replies(UUID, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_queued_auto_replies(UUID, JSONB) TO service_role;
