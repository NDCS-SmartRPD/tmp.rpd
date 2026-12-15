-- Run in the same schema where the WhatsApp migrations were applied.
-- First stop the WhatsApp worker, set WHATSAPP_ENABLED=false and
-- WHATSAPP_SEND_ENABLED=false, and restart the API.
-- This removes automatic capture and rejection guards; it preserves all data.
DROP TRIGGER IF EXISTS whatsapp_member_added;
DROP TRIGGER IF EXISTS whatsapp_member_changed;
DROP TRIGGER IF EXISTS whatsapp_status_inserted;
DROP TRIGGER IF EXISTS whatsapp_status_updated;
DROP TRIGGER IF EXISTS whatsapp_member_guard;
DROP TRIGGER IF EXISTS whatsapp_member_update_guard;
-- Redeploy the previous API/web revision if needed.
-- IMPORTANT: this does not undo case access removals, status changes,
-- handover decisions, or messages already sent. Restore those selectively
-- from the backup/audit records after review. Do not replay queued sends blindly.
