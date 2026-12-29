-- Persist PDF validation reports and detected page counts on the existing papers table.
-- Both columns are nullable so existing paper records remain completely unaffected.
ALTER TABLE papers ADD COLUMN IF NOT EXISTS validation_report JSONB;
ALTER TABLE papers ADD COLUMN IF NOT EXISTS page_count INTEGER CHECK (page_count >= 0);
