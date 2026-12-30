ALTER TABLE user_profiles
  ADD COLUMN ui_colors JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN profile_card JSONB NOT NULL DEFAULT '{}'::jsonb;
