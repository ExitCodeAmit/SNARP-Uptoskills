ALTER TABLE users ADD COLUMN email_sign_in_alerts BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE email_suppressions (
  email       TEXT PRIMARY KEY,
  reason      TEXT NOT NULL CHECK (reason IN ('hard_bounce', 'invalid_email', 'blocked', 'soft_bounce', 'spam')),
  detail      TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE email_events (
  id          BIGSERIAL PRIMARY KEY,
  email       TEXT NOT NULL,
  event       TEXT NOT NULL,
  detail      TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX email_events_email_idx ON email_events (email, created_at DESC);
