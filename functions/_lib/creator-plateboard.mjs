export async function getCreatorPlateboardAds(database) {
  const submitted = await database.prepare(`
    SELECT
      a.creator_id creatorId,
      m.display_name creatorName,
      a.id adKey,
      a.alt_text altText,
      '/creator-ad-media/' || a.id creativeUrl,
      NULL destinationUrl,
      'Creator advertisement' title,
      1 completeArtwork
    FROM creator_plateboard_ads a
    JOIN marketplace_creators m ON m.id = a.creator_id
    WHERE m.marketplace_status = 'approved'
      AND a.state = 'approved'
      AND a.public_object_key IS NOT NULL
  `).all();
  const submittedAds = submitted.results || [];
  const legacy = await database.prepare(`
    WITH eligible AS (
      SELECT
        c.creator_id creatorId,
        m.display_name creatorName,
        c.id adKey,
        c.alt_text altText,
        '/creator-ad-media/' || c.id creativeUrl,
        CASE
          WHEN l.lifecycle_state = 'active'
            AND l.publication_state = 'published'
            AND COALESCE(l.inactivity_state, 'active') <> 'inactive'
            AND COALESCE(l.owner_review_hold, 0) = 0
            AND COALESCE(NULLIF(l.public_product_slug, ''), NULLIF(l.source_product_slug, '')) IS NOT NULL
          THEN '/store/products/' || COALESCE(NULLIF(l.public_product_slug, ''), NULLIF(l.source_product_slug, '')) || '/'
          ELSE NULL
        END destinationUrl,
        COALESCE(NULLIF(l.title, ''), 'Creator advertisement') title,
        0 completeArtwork,
        ROW_NUMBER() OVER (
          PARTITION BY c.creator_id
          ORDER BY COALESCE(c.validated_at, c.created_at) DESC, c.id
        ) creatorCreativeRank
      FROM creator_ad_creatives c
      JOIN marketplace_creators m ON m.id = c.creator_id
      LEFT JOIN creator_listings l ON l.id = c.listing_id AND l.creator_id = c.creator_id
      WHERE m.marketplace_status = 'approved'
        AND c.validation_state = 'accepted'
        AND c.public_object_key IS NOT NULL
        AND c.creator_id NOT IN (SELECT creator_id FROM creator_plateboard_ads WHERE state = 'approved')
    )
    SELECT creatorId, creatorName, adKey, altText, creativeUrl, destinationUrl, title
    FROM eligible
    WHERE creatorCreativeRank = 1
    ORDER BY creatorId
  `).all();
  return [...submittedAds, ...(legacy.results || [])].sort((left, right) => String(left.creatorId).localeCompare(String(right.creatorId)));
}

export function getCreatorPlateboardIntervalSeconds(value) {
  const interval = Number(value);
  return Number.isInteger(interval) && interval >= 1 && interval <= 3600 ? interval : 60;
}

export async function getCreatorPlateboardVisualTestAdKeys(database, approvedAds) {
  try {
    const row = await database.prepare(
      "SELECT setting_value FROM runtime_settings WHERE setting_key = ?"
    ).bind("creator_plateboard_visual_test_ad_ids").first();
    const ids = JSON.parse(row?.setting_value || "[]");
    if (!Array.isArray(ids) || ids.length !== 4 || new Set(ids).size !== ids.length) return [];

    const approvedKeys = new Set(approvedAds.filter(ad => ad.completeArtwork).map(ad => ad.adKey));
    return ids.every(id => typeof id === "string" && approvedKeys.has(id)) ? ids : [];
  } catch {
    return [];
  }
}
