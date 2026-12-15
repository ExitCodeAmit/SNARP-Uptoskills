CREATE TABLE paper_fingerprints (
  paper_id      BIGINT PRIMARY KEY REFERENCES papers(id) ON DELETE CASCADE,
  signature     BIGINT[],
  shingle_count INTEGER NOT NULL DEFAULT 0,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE paper_lsh (
  paper_id BIGINT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
  band     SMALLINT NOT NULL,
  hash     INTEGER NOT NULL,
  PRIMARY KEY (paper_id, band)
);
CREATE INDEX paper_lsh_band_hash_idx ON paper_lsh (band, hash);

CREATE TABLE paper_similarities (
  paper_id BIGINT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
  other_id BIGINT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
  score    REAL NOT NULL CHECK (score >= 0 AND score <= 1),
  found_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (paper_id, other_id),
  CHECK (paper_id <> other_id)
);
CREATE INDEX paper_similarities_other_idx ON paper_similarities (other_id);

CREATE TABLE paper_reports (
  id                BIGSERIAL PRIMARY KEY,
  paper_id          BIGINT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
  reported_by       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason            VARCHAR(20) NOT NULL CHECK (reason IN ('duplicate', 'plagiarism', 'other')),
  original_paper_id BIGINT REFERENCES papers(id) ON DELETE SET NULL,
  original_url      VARCHAR(500),
  details           VARCHAR(1000) NOT NULL DEFAULT '',
  status            VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'dismissed')),
  decided_by        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  decided_at        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (paper_id, reported_by),
  CHECK (original_paper_id IS NULL OR original_paper_id <> paper_id)
);
CREATE INDEX paper_reports_status_created_idx ON paper_reports (status, created_at DESC);
