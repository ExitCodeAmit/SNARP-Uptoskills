ALTER TABLE user_profiles ADD COLUMN profile_theme VARCHAR(20) NOT NULL DEFAULT 'navy'
  CHECK (profile_theme IN ('navy', 'green', 'purple', 'maroon', 'charcoal'));
