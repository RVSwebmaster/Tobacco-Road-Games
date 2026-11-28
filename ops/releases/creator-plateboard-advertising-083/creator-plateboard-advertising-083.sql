CREATE TABLE IF NOT EXISTS creator_plateboard_ads (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL REFERENCES marketplace_creators(id) ON DELETE RESTRICT,
  replaces_ad_id TEXT REFERENCES creator_plateboard_ads(id) ON DELETE RESTRICT,
  alt_text TEXT NOT NULL CHECK(length(trim(alt_text)) BETWEEN 1 AND 300),
  original_filename TEXT NOT NULL,
  normalized_filename TEXT NOT NULL,
  content_type TEXT NOT NULL CHECK(content_type IN ('image/png','image/jpeg','image/webp')),
  width INTEGER NOT NULL CHECK(width = 1200),
  height INTEGER NOT NULL CHECK(height = 300),
  size_bytes INTEGER NOT NULL CHECK(size_bytes BETWEEN 1 AND 2097152),
  staging_key TEXT NOT NULL,
  public_object_key TEXT,
  state TEXT NOT NULL CHECK(state IN ('draft','pending','approved','rejected','removed','superseded')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  submitted_at TEXT,
  validated_at TEXT,
  removed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_creator_plateboard_ads_owner
  ON creator_plateboard_ads(creator_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_creator_plateboard_ads_schedule
  ON creator_plateboard_ads(state, validated_at DESC, creator_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_creator_plateboard_ads_one_open_submission
  ON creator_plateboard_ads(creator_id) WHERE state IN ('draft','pending');
