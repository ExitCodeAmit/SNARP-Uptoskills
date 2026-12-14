ALTER TABLE reel_comments
  ADD COLUMN IF NOT EXISTS parent_id BIGINT REFERENCES reel_comments(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS reel_comments_parent_idx ON reel_comments (parent_id) WHERE parent_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS reel_comment_likes (
  comment_id BIGINT NOT NULL REFERENCES reel_comments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (comment_id, user_id)
);

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
  CHECK (kind IN ('like', 'comment', 'paper_review', 'message', 'follow', 'paper_like', 'paper_comment', 'review_request', 'coauthor', 'story_mention', 'reel_like', 'reel_comment', 'reel_tag', 'doc_invite', 'doc_joined', 'story_poll_vote', 'story_question_response', 'story_question_answered', 'story_quiz_answer', 'story_reshare', 'story_reaction', 'story_reply', 'reel_comment_like', 'reel_comment_reply'));
