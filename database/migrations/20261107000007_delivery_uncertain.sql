BEGIN;

ALTER TABLE public.messages
  DROP CONSTRAINT IF EXISTS chk_messages_status,
  ADD CONSTRAINT chk_messages_status
    CHECK (status IN ('received', 'draft', 'pending_approval', 'sent', 'failed', 'delivery_uncertain'));

COMMIT;
