ALTER TABLE research_documents
  ADD COLUMN IF NOT EXISTS preview_text VARCHAR(600) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS word_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS summarized_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS research_document_stars (
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_id UUID NOT NULL REFERENCES research_documents(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, document_id)
);
