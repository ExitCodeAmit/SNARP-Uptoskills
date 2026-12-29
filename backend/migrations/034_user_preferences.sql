ALTER TABLE users
  ADD COLUMN IF NOT EXISTS muted_notification_groups TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS allow_messages_from VARCHAR(12) NOT NULL DEFAULT 'everyone',
  ADD COLUMN IF NOT EXISTS hide_from_leaderboard BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_allow_messages_from_check;
ALTER TABLE users ADD CONSTRAINT users_allow_messages_from_check CHECK (allow_messages_from IN ('everyone', 'following'));
