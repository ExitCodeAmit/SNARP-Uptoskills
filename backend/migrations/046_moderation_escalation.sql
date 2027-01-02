ALTER TABLE moderation_flags DROP CONSTRAINT IF EXISTS moderation_flags_status_check;
ALTER TABLE moderation_flags ADD CONSTRAINT moderation_flags_status_check
  CHECK (status IN ('clear', 'pending', 'reviewed', 'escalated', 'actioned', 'dismissed'));

ALTER TABLE moderation_flags
  ADD COLUMN IF NOT EXISTS recommendation VARCHAR(20),
  ADD COLUMN IF NOT EXISTS escalated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS escalated_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS moderation_flags_escalated_idx
  ON moderation_flags (status, escalated_at DESC)
  WHERE status = 'escalated';
