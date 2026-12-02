-- Establish Tobacco Road Games as a permanent house publisher inside the
-- existing marketplace creator and product catalog.
CREATE TABLE marketplace_publisher_revenue_policies (
  publisher_id TEXT PRIMARY KEY NOT NULL
    REFERENCES marketplace_creators(id) ON DELETE RESTRICT,
  policy TEXT NOT NULL CHECK (policy = 'house'),
  created_at TEXT NOT NULL
);

INSERT INTO marketplace_creators (
  id, slug, display_name, short_bio, long_bio, profile_template,
  marketplace_status, created_at, updated_at, registration_status,
  closure_state
)
SELECT
  'creator-tobacco-road-games', 'tobacco-road-games', 'Tobacco Road Games',
  'Official books and games published by Tobacco Road Games.',
  'The official Tobacco Road Games publisher account. Its catalog is managed by the site Owner and Admin through the existing publishing tools.',
  'catalog', 'approved', strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'active', 'active'
WHERE NOT EXISTS (
  SELECT 1 FROM marketplace_creators WHERE id='creator-tobacco-road-games'
);

INSERT INTO marketplace_publisher_revenue_policies(publisher_id,policy,created_at)
SELECT 'creator-tobacco-road-games','house',strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE EXISTS (SELECT 1 FROM marketplace_creators WHERE id='creator-tobacco-road-games')
  AND NOT EXISTS (
    SELECT 1 FROM marketplace_publisher_revenue_policies
    WHERE publisher_id='creator-tobacco-road-games'
  );
