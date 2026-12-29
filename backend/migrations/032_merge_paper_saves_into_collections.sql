INSERT INTO save_folders (user_id, name, is_default)
SELECT DISTINCT ps.user_id, 'Unsorted', true
FROM paper_saves ps
WHERE NOT EXISTS (SELECT 1 FROM save_folders f WHERE f.user_id = ps.user_id AND f.is_default)
ON CONFLICT DO NOTHING;

INSERT INTO saved_items (user_id, folder_id, paper_id, created_at)
SELECT ps.user_id, f.id, ps.paper_id, ps.created_at
FROM paper_saves ps
JOIN save_folders f ON f.user_id = ps.user_id AND f.is_default
WHERE NOT EXISTS (SELECT 1 FROM saved_items si WHERE si.user_id = ps.user_id AND si.paper_id = ps.paper_id)
ON CONFLICT DO NOTHING;

ALTER TABLE paper_saves RENAME TO paper_saves_legacy;
ALTER INDEX paper_saves_user_idx RENAME TO paper_saves_legacy_user_idx;

CREATE INDEX IF NOT EXISTS saved_items_paper_user_idx ON saved_items (paper_id, user_id) WHERE paper_id IS NOT NULL;

CREATE VIEW paper_saves AS
SELECT user_id, paper_id, min(created_at) AS created_at
FROM saved_items
WHERE paper_id IS NOT NULL
GROUP BY user_id, paper_id;
