import {
  defaultHomepageConfiguration,
  getHomepageConfiguration,
  HOMEPAGE_SHELF_CAPACITY,
  OPEN_RULES_LIBRARY_SHELF_CAPACITY,
  validateHomepageConfiguration
} from "./homepage-config-d1.mjs";
import {
  getApprovedPublicProductById,
  getApprovedPublicProductsByIds,
  getApprovedPublicProductBySlug,
  publicProduct
} from "./public-product-catalog.mjs";
import { fromRow, getProductById, listProducts } from "./product-catalog-d1.mjs";
import { formatPublicPrice } from "./public-storefront.mjs";

export const HOMEPAGE_BEST_SELLER_WINDOW_DAYS = 30;
export const HOMEPAGE_BEST_SELLER_LIMIT = 43;
export const HOMEPAGE_NEW_RELEASE_WINDOW_DAYS = 7;
export { OPEN_RULES_LIBRARY_SHELF_CAPACITY };

const BEST_SELLER_SQL = `
SELECT
  oi.product_slug,
  SUM(oi.line_total_cents) AS sales_cents,
  COUNT(DISTINCT o.id) AS paid_orders
FROM order_items oi
JOIN orders o ON o.id = oi.order_id
LEFT JOIN users u ON u.id = o.user_id
LEFT JOIN marketplace_fraud_blocks fb
  ON fb.status = 'active'
 AND (fb.user_id = o.user_id OR fb.email_hash = o.customer_email_hash)
WHERE o.payment_status = 'paid'
  AND o.paid_at IS NOT NULL
  AND o.paid_at >= ?
  AND oi.line_total_cents > 0
  AND fb.id IS NULL
  AND COALESCE(u.role, 'user') = 'user'
  AND lower(COALESCE(u.email_normalized, o.customer_email_normalized, '')) NOT LIKE '%test%'
GROUP BY oi.product_slug
HAVING SUM(oi.line_total_cents) > 0
ORDER BY sales_cents DESC, paid_orders DESC, oi.product_slug ASC
LIMIT ?
`;

export async function getHomepageShelves(database, options = {}) {
  const nowMs = Number.isFinite(options.nowMs) ? Number(options.nowMs) : Date.now();
  const windowDays = positiveInteger(options.windowDays, HOMEPAGE_BEST_SELLER_WINDOW_DAYS);
  const limit = positiveInteger(options.limit, HOMEPAGE_BEST_SELLER_LIMIT);
  const configurationRecord = await loadConfiguration(database, options.configuration);
  const configuration = configurationRecord.configuration;
  const candidates = await getHomepageCandidateSets(database, {
    shelfConfiguration: configuration.shelves,
    catalog: options.catalog,
    limit,
    nowMs,
    windowDays
  });
  const configuredOpenRules = {
    upper: configuration.shelves.openRulesLibraryUpper.productIds,
    lower: configuration.shelves.openRulesLibraryLower.productIds
  };
  const openRulesLibrary = await getOpenRulesLibraryShelves(database, options.catalog, configuredOpenRules);

  const featuredConfig = configuration.shelves.featuredCreator;
  const featuredPool = featuredConfig.creatorId
    ? candidates.all.filter((product) => product.creatorId === featuredConfig.creatorId)
    : [];
  const suppressed = {};
  for (const [key, shelf] of Object.entries(configuration.shelves)) {
    suppressed[key] = await configuredProductSlugs(database, shelf.productIds, options.catalog);
  }
  const shelves = {
    featuredCreator: publicShelf(featuredConfig, selectShelfProducts(featuredConfig, featuredPool), suppressed.featuredCreator, Boolean(featuredConfig.creatorId)),
    newThisWeek: publicShelf(configuration.shelves.newThisWeek,
      selectShelfProducts(configuration.shelves.newThisWeek, candidates.newThisWeek), suppressed.newThisWeek),
    bestSellers: publicShelf(configuration.shelves.bestSellers,
      selectShelfProducts(configuration.shelves.bestSellers, candidates.bestSellers), suppressed.bestSellers),
    freePwyw: publicShelf(configuration.shelves.freePwyw,
      selectShelfProducts(configuration.shelves.freePwyw, candidates.freePwyw), suppressed.freePwyw),
    openRulesLibraryUpper: openRulesShelf(configuration.shelves.openRulesLibraryUpper, openRulesLibrary.upper, "upper"),
    openRulesLibraryLower: openRulesShelf(configuration.shelves.openRulesLibraryLower, openRulesLibrary.lower, "lower")
  };

  return {
    bestSellers: shelves.bestSellers.products,
    configurationRevision: configurationRecord.revision,
    shelves,
    windowDays,
    ...(configurationRecord.unavailable ? { unavailable: true } : {})
  };
}

export async function getOpenRulesLibraryProducts(database, compatibilityCatalog = null) {
  const configurationRecord = await loadConfiguration(database);
  const configured = {
    upper: configurationRecord.configuration.shelves.openRulesLibraryUpper.productIds,
    lower: configurationRecord.configuration.shelves.openRulesLibraryLower.productIds
  };
  const shelves = await getOpenRulesLibraryShelves(database, compatibilityCatalog, configured);
  return [...shelves.upper, ...shelves.lower];
}

export async function getOpenRulesLibraryShelves(database, compatibilityCatalog = null, configured = {}) {
  const upperIds = Array.isArray(configured.upper) ? configured.upper : [];
  const lowerIds = Array.isArray(configured.lower) ? configured.lower : [];
  const products = Array.isArray(compatibilityCatalog)
    ? compatibilityCatalog
    : await getApprovedPublicProductsByIds(database, [...upperIds, ...lowerIds]);
  return {
    upper: selectOpenRulesLibraryProducts(products, upperIds),
    lower: selectOpenRulesLibraryProducts(products, lowerIds)
  };
}

export function selectOpenRulesLibraryProducts(products, productIds = []) {
  const byId = new Map(products.map((product) => [String(product.id || product.slug || ""), product]));
  return productIds.slice(0, OPEN_RULES_LIBRARY_SHELF_CAPACITY)
    .map((id) => byId.get(id))
    .filter(isOpenRulesLibraryProduct)
    .map(toHomepageProduct);
}

function isOpenRulesLibraryProduct(product) {
  return Boolean(
    product
      && product.metadata?.openRulesEligible === true
      && String(product.status || "") !== "retired"
      && String(product.buyMode || "") !== "retired"
  );
}

export async function getHomepageCandidateSets(database, options = {}) {
  const compatibilityCatalog = Array.isArray(options.catalog) ? options.catalog : null;
  const nowMs = Number.isFinite(options.nowMs) ? Number(options.nowMs) : Date.now();
  const windowDays = positiveInteger(options.windowDays, HOMEPAGE_BEST_SELLER_WINDOW_DAYS);
  const limit = positiveInteger(options.limit, HOMEPAGE_BEST_SELLER_LIMIT);
  const { all, unshelved } = compatibilityCatalog
    ? { all: compatibilityCatalog.filter(isHomepageEligible).map(toHomepageProduct), unshelved: new Set() }
    : await listApprovedHomepageProducts(database);
  const releaseCutoff = nowMs - HOMEPAGE_NEW_RELEASE_WINDOW_DAYS * 86400000;
  // The Owner editor sees all eligible candidates. Automatic storefront rows
  // follow the Creator's saved display choices after marketplace publication.
  const automaticPool = all.filter(product => !unshelved.has(product.id));
  const shelves = options.shelfConfiguration;
  const newPool = shelves && !shelves.newThisWeek.managed ? automaticPool : all;
  const freePool = shelves && !shelves.freePwyw.managed ? automaticPool : all;
  const bestSellers = await getBestSellerProducts(database, {
    all: shelves && !shelves.bestSellers.managed ? automaticPool : all,
    compatibilityCatalog,
    limit,
    nowMs,
    unshelved: shelves && !shelves.bestSellers.managed ? unshelved : new Set(),
    windowDays
  });
  const newThisWeek = newPool.filter((product) => {
    const stamp = releaseTimestamp(product);
    return Number.isFinite(stamp) && stamp >= releaseCutoff && stamp <= nowMs;
  }).sort((a, b) => releaseTimestamp(b) - releaseTimestamp(a) || a.slug.localeCompare(b.slug));
  const freePwyw = freePool.filter((product) => ["free", "pwyw"].includes(product.pricingModel));
  const openRulesLibrary = compatibilityCatalog
    ? all.filter((product) => product.metadata?.openRulesEligible === true)
    : await listApprovedOpenRulesProducts(database);
  return {
    all: (shelves && !shelves.featuredCreator.managed ? automaticPool : all).slice(0, 1000),
    bestSellers: bestSellers.slice(0, limit),
    freePwyw: freePwyw.slice(0, HOMEPAGE_SHELF_CAPACITY),
    openRulesLibrary: openRulesLibrary.slice(0, 1000),
    newThisWeek: newThisWeek.slice(0, HOMEPAGE_SHELF_CAPACITY)
  };
}

async function listApprovedOpenRulesProducts(database) {
  const products = [];
  for (let offset = 0; offset < 10000; offset += 200) {
    const page = await listProducts(database, { publicationState: "published", limit: 200, offset });
    for (const product of page) {
      const approved = await getApprovedPublicProductById(database, product.id);
      if (isOpenRulesLibraryProduct(approved)) products.push(toHomepageProduct(approved));
    }
    if (page.length < 200) break;
  }
  return products;
}

async function listApprovedHomepageProducts(database) {
  const { results } = await database.prepare(`SELECT p.*, c.slug AS creator_slug, c.display_name,
      (s.product_id IS NULL AND (p.creator_listing_id IS NOT NULL OR EXISTS (
        SELECT 1 FROM creator_identity_ownership io JOIN users u ON u.id=io.owner_user_id
        WHERE io.creator_id=c.id AND u.role='user'))) AS creator_unshelved
    FROM marketplace_products p
    JOIN marketplace_creators c ON c.id=p.creator_id
    LEFT JOIN creator_profile_shelf_selections s ON s.creator_id=c.id AND s.product_id=p.id
    LEFT JOIN creator_listings l ON l.id=p.creator_listing_id AND l.creator_id=c.id
    WHERE p.publication_state='published' AND c.marketplace_status='approved'
      AND c.registration_status='active' AND c.closure_state='active'
      AND p.status IN ('available-direct','pay-what-you-want','free-download')
      AND p.storefront_visibility<>'unlisted'
      AND (p.creator_listing_id IS NULL OR (l.lifecycle_state='active' AND l.publication_state='published'
        AND l.owner_review_hold=0 AND l.inactivity_state<>'inactive'))
    ORDER BY p.slug LIMIT 1000`).all();
  const all = [];
  const unshelved = new Set();
  for (const row of results) {
    const product = publicProduct(fromRow(row), { slug: row.creator_slug, display_name: row.display_name });
    if (product.purchaseAvailability === "unavailable") continue;
    all.push(toHomepageProduct(product));
    if (row.creator_unshelved) unshelved.add(product.id);
  }
  return { all, unshelved };
}

async function getBestSellerProducts(database, { all, compatibilityCatalog, limit, nowMs, unshelved = new Set(), windowDays }) {
  const bySlug = new Map(all.map((product) => [normalizeSlug(product.slug), product]));
  const since = new Date(nowMs - windowDays * 86400000).toISOString();
  const result = await database.prepare(BEST_SELLER_SQL).bind(since, limit).all();
  const rows = Array.isArray(result?.results) ? result.results : [];
  const bestSellers = [];
  for (const row of rows) {
    if (Number(row.sales_cents || 0) <= 0) continue;
    let product = bySlug.get(normalizeSlug(row.product_slug));
    if (!product && !compatibilityCatalog) {
      const approved = await getApprovedPublicProductBySlug(database, normalizeSlug(row.product_slug));
      if (isHomepageEligible(approved) && !unshelved.has(approved.id)) product = toHomepageProduct(approved);
    }
    if (!product) continue;
    bestSellers.push(product);
    if (bestSellers.length >= limit) break;
  }
  return bestSellers;
}

async function loadConfiguration(database, supplied) {
  if (supplied) {
    const configuration = validateHomepageConfiguration(supplied.configuration || supplied);
    return { configuration, revision: Number(supplied.revision || 0) };
  }
  try { return await getHomepageConfiguration(database); }
  catch { return { configuration: defaultHomepageConfiguration(), revision: 0, unavailable: true }; }
}

async function configuredProductSlugs(database, ids, compatibilityCatalog) {
  if (!ids.length) return [];
  if (Array.isArray(compatibilityCatalog)) {
    const byId = new Map(compatibilityCatalog.map((product) => [String(product.id || product.slug), product]));
    return ids.map((id) => byId.get(id)?.slug).filter(Boolean).map(normalizeSlug);
  }
  const slugs = [];
  for (const id of ids) {
    const product = await getProductById(database, id);
    if (product?.slug) slugs.push(normalizeSlug(product.slug));
  }
  return slugs;
}

function publicShelf(config, products, suppressedSlugs, explicitlyManaged = false) {
  const selected = products.slice(0, HOMEPAGE_SHELF_CAPACITY);
  return {
    managed: config.managed || explicitlyManaged || config.visible === false || selected.length > 0,
    products: config.visible ? selected : [],
    suppressedSlugs,
    visible: config.visible
  };
}

function openRulesShelf(config, products, physicalShelf) {
  const selected = products.slice(0, OPEN_RULES_LIBRARY_SHELF_CAPACITY);
  return {
    managed: true,
    capacity: OPEN_RULES_LIBRARY_SHELF_CAPACITY,
    physicalShelf,
    products: config.visible ? selected : [],
    suppressedSlugs: [],
    visible: config.visible
  };
}

function selectShelfProducts(config, products) {
  const byId = new Map(products.map((product) => [String(product.id || product.slug), product]));
  const pinned = config.productIds.map((id) => byId.get(id)).filter(Boolean);
  if (config.managed) return pinned;
  const pinnedIds = new Set(pinned.map((product) => String(product.id || product.slug)));
  return [...pinned, ...products.filter((product) => !pinnedIds.has(String(product.id || product.slug)))];
}

export function isHomepageEligible(product) {
  return Boolean(
    product
      && (!product.storefrontVisibility || product.storefrontVisibility === "listed")
      && ["available-direct", "pay-what-you-want", "free-download"].includes(String(product.status || ""))
      && String(product.buyMode || "") !== "retired"
  );
}

export function toHomepageProduct(product) {
  const metadata = product.metadata && typeof product.metadata === "object" ? product.metadata : {};
  return {
    id: String(product.id || product.slug || ""),
    slug: String(product.slug || ""),
    title: String(product.title || ""),
    creatorId: String(product.creatorId || ""),
    creator: String(product.creatorName || product.creator || "Tobacco Road Games"),
    priceLabel: String(product.priceLabel || publicPriceLabel(product)),
    pricingModel: String(product.pricingModel || legacyPricingModel(product)),
    description: String(product.shortDescription || product.description || "Product details available on the full product page."),
    cover: String(product.coverUrl || product.cover || "/assets/tobacco-road-games-logo.png"),
    fullUrl: String(product.detailUrl || product.fullUrl || `/store/products/${encodeURIComponent(String(product.slug || ""))}/`),
    metadata,
    publishedAt: product.publishedAt || product.releaseDate || metadata.releaseDate || null,
    updatedAt: product.updatedAt || null
  };
}

function legacyPricingModel(product) {
  if (product.buyMode === "free-download") return "free";
  if (product.status === "pay-what-you-want") return "pwyw";
  return "fixed";
}
function releaseTimestamp(product) {
  for (const value of [product.metadata?.releaseDate, product.publishedAt, product.updatedAt]) {
    const stamp = value ? Date.parse(value) : NaN;
    if (Number.isFinite(stamp)) return stamp;
  }
  return NaN;
}
function publicPriceLabel(product) {
  if (product.buyMode === "preview-only" || product.status === "preview-only") return "Preview Only";
  if (product.pricingModel) return formatPublicPrice(product);
  if (Number.isSafeInteger(product.priceCents)) return money(product.priceCents, product.currency);
  return String(product.status || "Available");
}
function money(cents, currency = "USD") {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(Number(cents || 0) / 100);
}
function normalizeSlug(value) { return String(value || "").trim().toLowerCase(); }
function positiveInteger(value, fallback) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : fallback;
}

export { BEST_SELLER_SQL };
