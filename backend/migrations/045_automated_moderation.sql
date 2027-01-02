CREATE TABLE IF NOT EXISTS moderation_flags (
  id              BIGSERIAL PRIMARY KEY,
  target_type     VARCHAR(20) NOT NULL CHECK (target_type IN ('post', 'comment', 'paper_comment', 'reel_comment', 'paper', 'reel')),
  target_id       BIGINT NOT NULL,
  author_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  category        VARCHAR(30) NOT NULL CHECK (category IN ('spam', 'abusive', 'suspicious_submission', 'inappropriate_comment', 'mixed')),
  severity        VARCHAR(12) NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  score           SMALLINT NOT NULL CHECK (score >= 0 AND score <= 100),
  reasons         JSONB NOT NULL DEFAULT '[]'::jsonb,
  content_excerpt TEXT NOT NULL DEFAULT '',
  ai_summary      TEXT,
  source          VARCHAR(12) NOT NULL DEFAULT 'auto' CHECK (source IN ('auto', 'ai', 'manual')),
  status          VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'actioned', 'dismissed')),
  resolution      VARCHAR(30),
  decision_note   VARCHAR(1000),
  reviewed_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (target_type, target_id)
);

ALTER TABLE moderation_flags
  ADD COLUMN IF NOT EXISTS target_type VARCHAR(20),
  ADD COLUMN IF NOT EXISTS target_id BIGINT,
  ADD COLUMN IF NOT EXISTS author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS category VARCHAR(30),
  ADD COLUMN IF NOT EXISTS severity VARCHAR(12),
  ADD COLUMN IF NOT EXISTS score SMALLINT,
  ADD COLUMN IF NOT EXISTS reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS content_excerpt TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS ai_summary TEXT,
  ADD COLUMN IF NOT EXISTS source VARCHAR(12) NOT NULL DEFAULT 'auto',
  ADD COLUMN IF NOT EXISTS status VARCHAR(16) NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS resolution VARCHAR(30),
  ADD COLUMN IF NOT EXISTS decision_note VARCHAR(1000),
  ADD COLUMN IF NOT EXISTS reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS moderation_flags_target_idx
  ON moderation_flags (target_type, target_id);
CREATE INDEX IF NOT EXISTS moderation_flags_queue_idx
  ON moderation_flags (status, score DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS moderation_flags_category_idx
  ON moderation_flags (category, status, created_at DESC);
CREATE INDEX IF NOT EXISTS moderation_flags_severity_idx
  ON moderation_flags (severity, status, created_at DESC);
CREATE INDEX IF NOT EXISTS moderation_flags_author_idx
  ON moderation_flags (author_id, created_at DESC);
