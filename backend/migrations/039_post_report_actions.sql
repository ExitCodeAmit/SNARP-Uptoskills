ALTER TABLE reports ADD COLUMN post_author_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE reports ADD COLUMN post_excerpt VARCHAR(500);
ALTER TABLE reports ADD COLUMN decided_by INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE reports ADD COLUMN decided_at TIMESTAMPTZ;
ALTER TABLE reports ADD COLUMN post_removed BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE reports ADD COLUMN author_message VARCHAR(1000);

UPDATE reports r SET post_author_id = p.user_id, post_excerpt = left(p.body, 500)
FROM posts p WHERE p.id = r.post_id;

ALTER TABLE reports ALTER COLUMN post_id DROP NOT NULL;
ALTER TABLE reports DROP CONSTRAINT IF EXISTS reports_post_id_fkey;
ALTER TABLE reports ADD CONSTRAINT reports_post_id_fkey FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE SET NULL;

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
  CHECK (kind IN ('like', 'comment', 'paper_review', 'message', 'follow', 'paper_like', 'paper_comment', 'review_request', 'coauthor', 'story_mention', 'reel_like', 'reel_comment', 'reel_tag', 'doc_invite', 'doc_joined', 'story_poll_vote', 'story_question_response', 'story_question_answered', 'story_quiz_answer', 'story_reshare', 'story_reaction', 'story_reply', 'reel_comment_like', 'reel_comment_reply', 'post_removed', 'report_update'));
