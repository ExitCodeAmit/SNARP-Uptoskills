ALTER TABLE reports ADD COLUMN content_type VARCHAR(10) NOT NULL DEFAULT 'post';
ALTER TABLE reports ADD CONSTRAINT reports_content_type_check CHECK (content_type IN ('post', 'reel'));
ALTER TABLE reports ADD COLUMN reel_id BIGINT REFERENCES reels(id) ON DELETE SET NULL;
ALTER TABLE reports ADD COLUMN category VARCHAR(30) NOT NULL DEFAULT 'other';
ALTER TABLE reports ADD CONSTRAINT reports_category_check
  CHECK (category IN ('copyright', 'pdf_copied', 'post_copied', 'unauthorized_use', 'impersonation', 'other'));
ALTER TABLE reports ADD COLUMN original_url VARCHAR(500);
ALTER TABLE reports ADD COLUMN content_preview_url TEXT;
ALTER TABLE reports ADD COLUMN reviewer_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE reports ADD COLUMN review_started_at TIMESTAMPTZ;
ALTER TABLE reports ADD COLUMN verified_at TIMESTAMPTZ;
ALTER TABLE reports ADD COLUMN decision_note VARCHAR(1000);
ALTER TABLE reports ADD COLUMN content_removed_at TIMESTAMPTZ;
ALTER TABLE reports ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE reports DROP CONSTRAINT IF EXISTS reports_status_check;
UPDATE reports SET status = 'rejected' WHERE status = 'dismissed';
UPDATE reports SET status = 'resolved', verified_at = coalesce(decided_at, created_at), content_removed_at = coalesce(decided_at, created_at)
  WHERE status = 'reviewed' AND post_removed;
UPDATE reports SET status = 'resolved' WHERE status = 'reviewed';
ALTER TABLE reports ADD CONSTRAINT reports_status_check
  CHECK (status IN ('pending', 'under_review', 'verified', 'rejected', 'resolved'));
ALTER TABLE reports ADD CONSTRAINT reports_target_check
  CHECK ((content_type = 'post' AND reel_id IS NULL) OR (content_type = 'reel' AND post_id IS NULL));

CREATE UNIQUE INDEX IF NOT EXISTS reports_reel_reporter_key ON reports (reel_id, reported_by) WHERE reel_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS reports_status_created_idx ON reports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS reports_reported_user_idx ON reports (post_author_id, status);
CREATE INDEX IF NOT EXISTS reports_reporter_idx ON reports (reported_by, created_at DESC);

CREATE TABLE report_evidence (
  id BIGSERIAL PRIMARY KEY,
  report_id BIGINT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  kind VARCHAR(10) NOT NULL CHECK (kind IN ('file', 'link')),
  url VARCHAR(500),
  file_name VARCHAR(200),
  mime VARCHAR(80),
  size INTEGER,
  data BYTEA,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((kind = 'link' AND url IS NOT NULL AND data IS NULL) OR (kind = 'file' AND data IS NOT NULL AND mime IS NOT NULL))
);
CREATE INDEX report_evidence_report_idx ON report_evidence (report_id);

CREATE TABLE user_warnings (
  id BIGSERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  report_id BIGINT REFERENCES reports(id) ON DELETE SET NULL,
  issued_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  content_type VARCHAR(10) CHECK (content_type IN ('post', 'reel')),
  content_id BIGINT,
  content_removed BOOLEAN NOT NULL DEFAULT false,
  message VARCHAR(1500) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX user_warnings_user_idx ON user_warnings (user_id, created_at DESC);

CREATE TABLE account_suspensions (
  id BIGSERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind VARCHAR(20) NOT NULL CHECK (kind IN ('copyright_auto', 'manual')),
  reason TEXT NOT NULL,
  verified_reports INTEGER,
  suspended_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  suspended_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  restored_at TIMESTAMPTZ,
  restored_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  restore_reason VARCHAR(500)
);
CREATE INDEX account_suspensions_user_idx ON account_suspensions (user_id, suspended_at DESC);
CREATE UNIQUE INDEX account_suspensions_open_key ON account_suspensions (user_id) WHERE restored_at IS NULL;

INSERT INTO account_suspensions (user_id, kind, reason, suspended_by, suspended_at)
SELECT id, 'manual', coalesce(blocked_reason, 'Suspended by an administrator'), blocked_by, blocked_at FROM users WHERE blocked_at IS NOT NULL;

ALTER TABLE users ADD COLUMN IF NOT EXISTS blocked_kind VARCHAR(20);

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
  CHECK (kind IN ('like', 'comment', 'paper_review', 'message', 'follow', 'paper_like', 'paper_comment', 'review_request', 'coauthor', 'story_mention', 'reel_like', 'reel_comment', 'reel_tag', 'doc_invite', 'doc_joined', 'story_poll_vote', 'story_question_response', 'story_question_answered', 'story_quiz_answer', 'story_reshare', 'story_reaction', 'story_reply', 'reel_comment_like', 'reel_comment_reply', 'post_removed', 'report_update', 'comment_like', 'comment_reply', 'content_warning', 'account_suspended', 'account_restored', 'moderation_alert'));
