-- Extend moderation_flags to store full scan telemetry (including clean scans)
-- and granular scoring metadata without duplicating the existing table.

ALTER TABLE moderation_flags
  ALTER COLUMN category DROP NOT NULL;

ALTER TABLE moderation_flags DROP CONSTRAINT IF EXISTS moderation_flags_status_check;
ALTER TABLE moderation_flags ADD CONSTRAINT moderation_flags_status_check
  CHECK (status IN ('clear', 'pending', 'reviewed', 'escalated', 'actioned', 'dismissed'));

ALTER TABLE moderation_flags
  ADD COLUMN IF NOT EXISTS spam_score SMALLINT NOT NULL DEFAULT 0 CHECK (spam_score >= 0 AND spam_score <= 100),
  ADD COLUMN IF NOT EXISTS abuse_score SMALLINT NOT NULL DEFAULT 0 CHECK (abuse_score >= 0 AND abuse_score <= 100),
  ADD COLUMN IF NOT EXISTS confidence_score NUMERIC(4,3) CHECK (confidence_score IS NULL OR (confidence_score >= 0 AND confidence_score <= 1)),
  ADD COLUMN IF NOT EXISTS model_version VARCHAR(64) NOT NULL DEFAULT 'snarp-heuristic-v2';

CREATE INDEX IF NOT EXISTS moderation_flags_scanned_stats_idx
  ON moderation_flags (status, severity, resolution, created_at DESC);
