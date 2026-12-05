const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const pricingModule = require(path.join(__dirname, "..", "shared", "pricing.js"));

const { getEffectivePriceDetails } = pricingModule;

// Product source of truth lives in data/products.json and data/authors.js.
// releases.js is deprecated in this site and is kept only as a warning stub.
const ROOT = path.resolve(__dirname, "..");
const DATA_PATH = path.join(ROOT, "data", "products.json");
const AUTHORS_PATH = path.join(ROOT, "data", "authors.js");
const BUNDLE_RULES_PATH = path.join(ROOT, "data", "bundle-rules.json");
const STORE_DIR = path.join(ROOT, "store");
const BASE_URL = "https://tobaccoroadgames.com";
const CACHE_BUST = "20260712-shelf12-hinges";
const STOREFRONT_CACHE_BUST = "20261114-open-rules-books2";
const HOMEPAGE_MERCHANDISING_PATH = path.join(ROOT, "data", "homepage-merchandising.json");
const HOMEPAGE_MERCHANDISING = fs.existsSync(HOMEPAGE_MERCHANDISING_PATH) ? JSON.parse(fs.readFileSync(HOMEPAGE_MERCHANDISING_PATH, "utf8")) : {};
const HOMEPAGE_AD_PREVIEW = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "homepage-ad-preview.json"), "utf8"));
const HOMEPAGE_BB1_AD_PREVIEW = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "bb1-creator-ad-preview.json"), "utf8"));
const HOMEPAGE_NEWS_PREVIEW = [];
const NEWS_CHYRON_CACHE_BUST = "20261024-news-feed1";
const SHELF_CURIO_CACHE_BUST = "20261002-shelf-curios1";
const GUEST_FEATURE_CACHE_BUST = "20261116-open-rules-master-shelf2";
const HOMEPAGE_SHELVES_CACHE_BUST = "20261201-creator-shelf1";
const PROGRESSIVE_NAV_CACHE_BUST = "membership-navigation-cf2eb9a";
const STOREFRONT_STYLES_CACHE_BUST = "20261116-open-rules-spine-title-fit2";
const PROFILE_STOREFRONT_STYLES_CACHE_BUST = "20261125-profile-plateboard-cache1";
const OPEN_RULES_LIBRARY_CACHE_BUST = "shared-open-rules6";
const GUEST_EXAMINATION_CACHE_BUST = "20261201-open-rules-examination-global4";
const GUEST_EXAMINATION_STYLE_CACHE_BUST = "20261116-guest-examination-close1";
const CUSTOMER_UPPER_SHELVES_CACHE_BUST = "20261201-open-rules-examination-global4";
const CUSTOMER_NAV_CACHE_BUST = "membership-navigation-cf2eb9a";
const CUSTOMER_MEMBERSHIP_DASHBOARD_CACHE_BUST = "customer-membership-dashboard5";
const CUSTOMER_PLATEBOARD_CACHE_BUST = "20261125-customer-plateboard1";
const CREATOR_PROFILE_SHELF_CACHE_BUST = "creator-profile-shelf5";
const CREATOR_PROFILE_CATALOG_LAYOUT_CACHE_BUST = "creator-profile-shelf6";
const CREATOR_PROFILE_RENDERER_CACHE_BUST = "20261201-creator-shelf-price1";
const SITE_NAME = "Tobacco Road Games";
const STORE_TITLE = "Tobacco Road Games Store";
const SUPPORT_URL = "/support.html";
const MEMBER_PROFILE_ROUTES = Object.freeze([
  { accountClass: "customer", route: "/customer-profile/" },
  { accountClass: "creator", route: "/creator/" },
  { accountClass: "founding25", route: "/founding-25-profile/" },
  { accountClass: "premiumCreator", route: "/premium-creator-profile/" },
  { accountClass: "admin", route: "/admin-profile/" },
  { accountClass: "owner", route: "/owner-profile/" },
]);
const CREATOR_TEMPLATES = new Set(["bookshelf", "catalog"]);
const PUBLIC_NAV_ITEMS = Object.freeze([
  { key: "explore", href: "/store/catalog/", label: "Explore" },
  { key: "support", href: SUPPORT_URL, label: "Support" },
  { key: "account", href: "/account.html", label: "Login/Signup" },
  { key: "cart", href: "/store/cart/", label: 'Cart <span class="cart-count-badge" data-cart-count>0</span>' }
]);
const GUEST_NAV_ITEMS = Object.freeze([...PUBLIC_NAV_ITEMS]);
const HOMEPAGE_NAV_ITEMS = Object.freeze([...PUBLIC_NAV_ITEMS]);
const MARKETPLACE_METADATA_ENUMS = Object.freeze({
  gmMode: new Set(["required", "optional", "gm-less"]),
  prepBurden: new Set(["none", "low", "moderate", "high"]),
  playDuration: new Set(["short", "standard", "extended"]),
  playMode: new Set(["one-shot", "campaign", "either"]),
  rulesComplexity: new Set(["light", "medium", "heavy"]),
  mediaType: new Set(["digital", "physical", "hybrid"])
});

const STATUS_LABELS = {
  "available-direct": "Available Direct",
  "coming-soon": "Coming Soon",
  "preview-available": "Preview Available",
  "preview-only": "Preview Only",
  "revised-edition-pending": "Revised Edition Pending",
  "legacy-edition": "Legacy Edition",
  "legacy-not-for-sale": "Legacy Not For Sale",
  retired: "Retired",
  "free-download": "Free Download",
  "pay-what-you-want": "Pay What You Want"
};

const PRICE_TYPE_LABELS = {
  cart: "Cart",
  "fixed-price": "Fixed Price",
  "free-download": "Free Download",
  "pay-what-you-want": "Pay What You Want",
  "manual-invoice": "Manual Invoice",
  "coming-soon": "Coming Soon",
  "preview-only": "Preview Only",
  retired: "Retired"
};

const LEGACY_BUY_MODE_MAP = {
  "paypal-manual": "manual-invoice",
  "external-link": "fixed-price",
  none: "coming-soon"
};

function main() {
  buildRuntimeCatalog();
  const authors = loadAuthors();
  const authorLookup = buildAuthorLookup(authors);
  const products = loadProducts(authorLookup);
  writeHomepageProductCatalog(products);
  const publicCatalogProducts = products.filter(isCatalogBrowsable);
  const assetWarnings = collectAssetWarnings(products);
  const bundleRules = loadBundleRules();
  const indexes = buildIndexes(publicCatalogProducts, authors.filter((creator) => creator.marketplaceStatus === "active"));

  fs.rmSync(STORE_DIR, { recursive: true, force: true });
  fs.mkdirSync(STORE_DIR, { recursive: true });
  fs.rmSync(path.join(ROOT, "authors"), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, "creators"), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, "guest"), { recursive: true, force: true });

  writeFile("authors.html", renderAuthorsIndexPage(indexes.authors));
  writeFile("creators/index.html", renderCreatorDirectoryAlias());
  writeFile("store/authors/index.html", renderAliasPage({
    pageTitle: `Creators | ${STORE_TITLE}`,
    description: "Public creator profiles live on the main Tobacco Road Games site.",
    canonicalPath: "/authors.html",
    currentNav: "authors",
    targetPath: "/authors.html",
    kicker: "Creators",
    title: "Public creator profiles now live outside the catalog.",
    body: "Use the main Creators page to browse public profiles, workshop notes, and linked products."
  }));
  for (const author of indexes.authors) {
    writeFile(`authors/${author.slug}/index.html`, renderAuthorProfilePage(author));
    writeFile(`creators/${author.slug}/index.html`, renderCreatorProfileAlias(author));
    writeFile(`store/authors/${author.slug}/index.html`, renderAliasPage({
      pageTitle: `${author.name} | ${STORE_TITLE}`,
      description: `Public creator profile for ${author.name}.`,
      canonicalPath: author.url,
      currentNav: "authors",
      targetPath: author.url,
      kicker: "Creator",
      title: author.name,
      body: "This public creator profile has moved to the main Tobacco Road Games creator section so workshop pages and store pages can point to the same place."
    }));
  }

  writeFile("store/index.html", renderShelfStoreHome(publicCatalogProducts, indexes));
  writeFile("store/catalog/index.html", renderCatalogPage(publicCatalogProducts, indexes));
  writeFile("store/open-rules-library/index.html", renderOpenRulesLibraryPage(publicCatalogProducts));
  writeFile("store/cart/index.html", renderCartPage(publicCatalogProducts));
  writeFile("ai-policy.html", renderAiPolicyPage());

  for (const product of products) {
    writeFile(`store/products/${product.slug}/index.html`, renderProductPage(product, publicCatalogProducts, authorLookup));
  }

  buildFocusedPages(publicCatalogProducts);
  buildCreatorDashboardPage();
  buildAccountPage();
  buildStaticPublicPage("support.html", "");

  for (const system of indexes.systems) {
    writeFile(`store/systems/${system.slug}/index.html`, renderCollectionPage({
      title: system.name,
      kicker: "Game System",
      description: `Browse Tobacco Road Games titles built for ${system.name}.`,
      canonicalPath: `/store/systems/${system.slug}/`,
      breadcrumbs: [
        { label: "Store", href: "/store/" },
        { label: "Catalog", href: "/store/catalog/" },
        { label: "Game System" },
        { label: system.name }
      ],
      cards: system.products.map((product) => renderProductCard(product))
    }));
  }

  for (const line of indexes.lines) {
    writeFile(`store/lines/${line.slug}/index.html`, renderCollectionPage({
      title: line.name,
      kicker: "Product Line",
      description: `Browse Tobacco Road Games titles filed under ${line.name}.`,
      canonicalPath: `/store/lines/${line.slug}/`,
      breadcrumbs: [
        { label: "Store", href: "/store/" },
        { label: "Catalog", href: "/store/catalog/" },
        { label: "Product Line" },
        { label: line.name }
      ],
      cards: line.products.map((product) => renderProductCard(product))
    }));
  }

  for (const series of indexes.series) {
    writeFile(`store/series/${series.slug}/index.html`, renderCollectionPage({
      title: series.name,
      kicker: "Series",
      description: `Browse Tobacco Road Games titles in the ${series.name} series.`,
      canonicalPath: `/store/series/${series.slug}/`,
      breadcrumbs: [
        { label: "Store", href: "/store/" },
        { label: "Catalog", href: "/store/catalog/" },
        { label: "Series" },
        { label: series.name }
      ],
      cards: series.products.map((product) => renderProductCard(product))
    }));
  }

  for (const status of indexes.statuses) {
    writeFile(`store/status/${status.slug}/index.html`, renderCollectionPage({
      title: status.label,
      kicker: "Release Status",
      description: `Browse Tobacco Road Games titles currently marked ${status.label.toLowerCase()}.`,
      canonicalPath: `/store/status/${status.slug}/`,
      breadcrumbs: [
        { label: "Store", href: "/store/" },
        { label: "Catalog", href: "/store/catalog/" },
        { label: "Status" },
        { label: status.label }
      ],
      cards: status.products.map((product) => renderProductCard(product))
    }));
  }

  writeFile(
    "store/bundles/bundle-what-you-want/index.html",
    renderBundlePlanningPage(bundleRules, publicCatalogProducts)
  );
  writeFile("store/sitemap.xml", renderStoreSitemap(publicCatalogProducts, indexes, bundleRules));
  writeFile("sitemap.xml", renderRootSitemap(indexes.authors));

  console.log(`Storefront generated for ${publicCatalogProducts.length} active products; ${products.length - publicCatalogProducts.length} historical records retained as direct pages.`);
  if (assetWarnings.length) {
    console.log(`Asset cleanup needed for ${assetWarnings.length} product${assetWarnings.length === 1 ? "" : "s"}:`);
    for (const warning of assetWarnings) {
      console.log(`- ${warning}`);
    }
  }
}

function loadAuthors() {
  if (!fs.existsSync(AUTHORS_PATH)) {
    return [];
  }

  const raw = requireFresh(AUTHORS_PATH);
  return ensureArray(raw).map((author) => {
    const slug = author.slug || slugify(author.displayName || author.name || "author");
    const blogPosts = ensureArray(author.blogPosts).map((post, index) => {
      const postSlug = post.slug || slugify(post.title || `${slug}-note-${index + 1}`);
      return {
        slug: postSlug,
        title: post.title || "Untitled Post",
        date: post.date || "",
        excerpt: post.excerpt || "",
        body: ensureArray(post.body || post.content),
        link: post.link || "",
        authorSlug: slug,
        url: post.link || `/authors/${slug}/#post-${postSlug}`
      };
    }).sort((left, right) => parseDate(right.date) - parseDate(left.date));

    return {
      slug,
      name: author.displayName || author.name || slug,
      displayName: author.displayName || author.name || slug,
      title: author.title || author.tagline || "",
      shortBio: author.shortBio || "",
      longBio: author.longBio || "",
      profileImage: author.profileImage || author.imagePath || author.avatar || "",
      logo: author.logo || "",
      bannerImage: author.bannerImage || "",
      profileTemplate: CREATOR_TEMPLATES.has(author.profileTemplate) ? author.profileTemplate : "catalog",
      accent: author.accent || "",
      marketplaceStatus: author.marketplaceStatus || "active",
      joinDate: author.joinDate || "",
      links: ensureArray(author.links).map((link) => ({
        label: link.label || link.title || link.name || "Link",
        url: link.url || link.href || ""
      })).filter((link) => link.url),
      blogPosts,
      url: `/authors/${slug}/`,
      creatorUrl: `/creators/${slug}/`,
      storeUrl: `/store/authors/${slug}/`,
      products: []
    };
  });
}

function buildAuthorLookup(authors) {
  return new Map(authors.map((author) => [author.slug, author]));
}

function loadProducts(authorLookup) {
  const raw = JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));
  return raw.map((product) => {
    validateMarketplaceMetadata(product);
    const authorSlugs = resolveProductAuthorSlugs(product);
    const authors = resolveProductAuthorNames(product, authorSlugs, authorLookup);
    const normalized = {
      ...product,
      authors,
      authorSlugs,
      format: ensureArray(product.format),
      fileList: ensureArray(product.fileList),
      previewImages: ensureArray(product.previewImages),
      features: ensureArray(product.features),
      tags: ensureArray(product.tags),
      relatedProducts: ensureArray(product.relatedProducts),
      featured: Boolean(product.featured),
      coverImage: product.coverImage || "",
      previewImage: product.previewImage || "",
      currency: product.currency || "USD",
      status: product.status || "coming-soon",
      statusLabel: product.statusLabel || STATUS_LABELS[product.status] || "Unavailable",
      price: product.price || "",
      priceCents: normalizeCents(product.priceCents, product.price),
      pricingModel: product.pricingModel || (product.status === "pay-what-you-want" ? "pwyw" : "fixed"),
      minimumPrice: product.minimumPrice || "",
      minimumPriceCents: normalizeCents(product.minimumPriceCents, product.minimumPrice),
      suggestedPrice: product.suggestedPrice || "",
      suggestedPriceCents: normalizeCents(product.suggestedPriceCents, product.suggestedPrice),
      regularPrice: product.regularPrice || "",
      regularPriceCents: normalizeCents(product.regularPriceCents, product.regularPrice),
      salePrice: product.salePrice || "",
      salePriceCents: normalizeCents(product.salePriceCents, product.salePrice),
      saleStart: product.saleStart || "",
      saleEnd: product.saleEnd || "",
      saleLabel: product.saleLabel || "",
      saleEnabled: Boolean(product.saleEnabled),
      libraryEligible: Boolean(product.libraryEligible),
      openRulesEligible: Boolean(product.openRulesEligible),
      updateEligible: Boolean(product.updateEligible),
      bundleEligible: Boolean(product.bundleEligible),
      bundleMinPriceCents: normalizeInteger(product.bundleMinPriceCents, 100),
      bundleGroup: product.bundleGroup || "standard-digital",
      allowSeasonalBundle: Boolean(product.allowSeasonalBundle),
      excludeFromBundles: Boolean(product.excludeFromBundles),
      buyMode: normalizeBuyMode(product.buyMode || inferBuyMode(product)),
      fulfillmentNote: product.fulfillmentNote || "",
      creationMethod: product.creationMethod || "",
      legalNote: product.legalNote || "",
      series: product.series || "",
      seriesSlug: product.seriesSlug || "",
      version: product.version || "",
      releaseDate: product.releaseDate || "",
      lastUpdated: product.lastUpdated || ""
    };

    const priceDetails = getEffectivePriceDetails(normalized);
    normalized.url = `/store/products/${normalized.slug}/`;
    normalized.effectivePriceCents = priceDetails.effectivePriceCents;
    normalized.saleActive = priceDetails.saleActive;
    normalized.assetSet = resolveProductAssets(normalized);
    normalized.releaseStamp = parseDate(normalized.releaseDate);
    normalized.updatedStamp = parseDate(normalized.lastUpdated);
    normalized.priceType = resolvePriceType(normalized);
    normalized.priceTypeLabel = PRICE_TYPE_LABELS[normalized.priceType] || "Not For Sale";
    normalized.availabilityLabel = normalized.statusLabel;
    normalized.authorLinks = normalized.authorSlugs.map((slug, index) => {
      const author = authorLookup.get(slug);
      const name = author?.name || normalized.authors[index] || slug;
      return {
        slug,
        name,
        url: author?.url || `/authors/${slug}/`
      };
    });

    return normalized;
  });
}

function loadBundleRules() {
  if (!fs.existsSync(BUNDLE_RULES_PATH)) {
    return {
      bundleName: "Bundle What You Want",
      shortName: "BWYW",
      active: false,
      seasonalOnly: true,
      season: "pre-christmas",
      minItems: 2,
      maxItems: 5,
      minimumEligiblePriceCents: 100,
      discounts: { "2": 10, "3": 15, "4": 20, "5": 25 },
      excludedStatuses: [
        "coming-soon",
        "preview-only",
        "retired",
        "legacy-not-for-sale",
        "free-download",
        "pay-what-you-want"
      ],
      allowCouponStacking: false
    };
  }

  return JSON.parse(fs.readFileSync(BUNDLE_RULES_PATH, "utf8"));
}

function buildIndexes(products, authors) {
  const authorMap = new Map();
  const systemMap = new Map();
  const lineMap = new Map();
  const seriesMap = new Map();
  const statusMap = new Map();
  const formatMap = new Map();
  const priceTypeMap = new Map();
  const genres = new Set();

  for (const author of authors) {
    authorMap.set(author.slug, {
      ...author,
      products: []
    });
  }

  for (const product of products) {
    if (product.genre) genres.add(product.genre);
    for (const author of product.authorLinks) {
      const slug = author.slug;
      if (!authorMap.has(slug)) {
        authorMap.set(slug, {
          slug,
          name: author.name,
          displayName: author.name,
          title: "",
          shortBio: "",
          longBio: "",
          profileImage: "",
          logo: "",
          bannerImage: "",
          profileTemplate: "catalog",
          accent: "",
          marketplaceStatus: "active",
          joinDate: "",
          links: [],
          blogPosts: [],
          url: author.url || `/authors/${slug}/`,
          storeUrl: `/store/authors/${slug}/`,
          products: []
        });
      }
      authorMap.get(slug).products.push(product);
    }

    collectIndex(systemMap, product.gameSystemSlug, product.gameSystem, product);
    collectIndex(lineMap, product.productLineSlug, product.productLine, product);
    collectIndex(seriesMap, product.seriesSlug, product.series, product);
    collectIndex(statusMap, product.status, product.statusLabel, product, "label");
    collectIndex(priceTypeMap, product.priceType, product.priceTypeLabel, product, "label");

    for (const format of product.format) {
      const slug = slugify(format);
      collectIndex(formatMap, slug, format, product);
    }
  }

  return {
    authors: sortByName([...authorMap.values()]).map((author) => ({
      ...author,
      products: sortProducts(author.products, "updated")
    })),
    systems: sortByName([...systemMap.values()]),
    lines: sortByName([...lineMap.values()]),
    series: sortByName([...seriesMap.values()]),
    statuses: sortByName([...statusMap.values()], "label"),
    formats: sortByName([...formatMap.values()]),
    priceTypes: sortByName([...priceTypeMap.values()], "label"),
    genres: [...genres].sort((left, right) => left.localeCompare(right)),
    hasActiveSales: products.some((product) => product.saleActive)
  };
}

function renderStoreHome(products, indexes) {
  const featured = chooseFeaturedProduct(products);
  const newReleases = chooseNewReleases(products);
  const browserProducts = sortProducts(products, "title");

  return renderLayout({
    pageTitle: `${STORE_TITLE} | Digital Roleplaying Titles and Previews`,
    description: "Browse digital roleplaying titles, previews, and upcoming releases from Tobacco Road Games.",
    canonicalPath: "/store/",
    ogImage: featured?.assetSet.cover || "/assets/logo.png",
    currentNav: "store",
    extraScripts: ["/shared/marketplace-discovery.js?v=" + CACHE_BUST, "/assets/js/d1-storefront.js?v=20261029-d1-catalog1", "/assets/js/storefront.js?v=" + CACHE_BUST],
    structuredData: renderWebPageSchema({
      name: STORE_TITLE,
      description: "Browse digital roleplaying titles, previews, and upcoming releases from Tobacco Road Games.",
      url: `${BASE_URL}/store/`
    }),
    content: `
      <main id="top">
        ${renderBreadcrumbs([{ label: "Store" }])}

        <section class="store-hero store-section" aria-labelledby="store-home-heading">
          <div class="store-hero__copy">
            <p class="section-heading__kicker">Store</p>
            <h1 id="store-home-heading">Tobacco Road Games Store</h1>
            <p class="hero__lead">Browse digital roleplaying titles, previews, and upcoming releases from Tobacco Road Games. On desktop, the front of the store opens as a shelf of spines first and a practical catalog below it.</p>
            <div class="hero__actions">
              <a class="button button--primary" href="#store-bookshelf">Browse the Bookshelf</a>
              <a class="button button--secondary" href="/store/catalog/">Open the Full Catalog</a>
              ${featured ? `<a class="button button--secondary" href="${featured.url}">Meet ${escapeHtml(featured.title)}</a>` : ""}
            </div>
          </div>
          <aside class="store-hero__aside">
            <article class="note-card">
              <p class="note-card__label">Direct Storefront</p>
              <h2>Digital titles, previews, and releases</h2>
              <p>Product pages lead the store, with clear buyer facts, useful previews, and a desktop bookshelf that can still fall back to a normal catalog grid on any device.</p>
            </article>
            <article class="creation-standard-placard">
              <p class="creation-standard-title">Our Creation Standard</p>
              <p class="creation-standard-copy">Tobacco Road Games is not anti AI or pro AI. We are pro honesty, pro rights, pro quality, and pro customer choice.</p>
              <p class="creation-standard-copy">We do not reject tools. We reject deception, theft, spam, and lazy shovelware.</p>
              <p class="creation-standard-copy">At Tobacco Road Games, buying a product means owning it. No subscriptions, no access fees, no vanishing bookshelf.</p>
              <p class="creation-standard-motto">Tell the truth. Own your work. Respect the buyer. Make something worth buying.</p>
            </article>
          </aside>
        </section>

        ${featured ? `
          <section class="store-feature store-section" aria-labelledby="featured-product-heading">
            <div class="section-heading">
              <p class="section-heading__kicker">Featured Title</p>
              <h2 id="featured-product-heading">${escapeHtml(featured.title)}</h2>
              <p>${escapeHtml(featured.shortDescription)}</p>
            </div>
            ${renderFeatureSpotlight(featured)}
          </section>
        ` : ""}

        ${newReleases.length ? renderBookshelfSection({
          id: "new-releases-bookshelf-heading",
          kicker: "New Releases",
          title: "New Releases",
          description: "Newest books are shelved by release date first so recent work is easy to scan.",
          products: newReleases,
          compact: true
        }) : ""}

        <section class="store-section" id="store-bookshelf" aria-labelledby="bookshelf-browser-heading">
          <div class="section-heading">
            <p class="section-heading__kicker">Bookshelf</p>
            <h2 id="bookshelf-browser-heading">Shelf or catalog, your call.</h2>
            <p>Use the store filters to browse by category or line, series, author, system, and status, then switch between the animated shelf and the full card catalog without duplicating the same titles on screen.</p>
          </div>
          ${renderStoreBrowser(browserProducts, indexes, {
            browserId: "store-home-browser",
            showShelf: true,
            includeTitleIndex: false,
            defaultSort: "title",
            countLabel: "titles currently shown",
            shelfHeading: "Bookshelf View",
            shelfDescription: "Hover or focus a spine to turn it toward the cover, then open the full product page.",
            gridHeading: "Catalog View",
            gridDescription: "The same filtered titles stay available as cards for touch devices, scanning, and no-hover browsing."
          })}
        </section>

        <section class="store-section" aria-labelledby="purchase-promise-heading">
          <div class="section-heading">
            <p class="section-heading__kicker">Store Policy</p>
            <h2 id="purchase-promise-heading">Digital Purchase Promise</h2>
          </div>
          <div class="about__panel">
            <p>Tobacco Road Games sells digital roleplaying material for personal tabletop use.</p>
            <p>Files are provided without DRM.</p>
            <p>Product pages show format, version, and update information.</p>
            <p>If something goes wrong with delivery, contact Tobacco Road Games for help.</p>
          </div>
        </section>

        ${renderBrowseSection("Browse by Game System", indexes.systems, (entry) => `/store/systems/${entry.slug}/`)}
        ${renderBrowseSection("Browse by Product Line", indexes.lines, (entry) => `/store/lines/${entry.slug}/`)}
        ${renderBrowseSection("Browse by Series", indexes.series, (entry) => `/store/series/${entry.slug}/`)}
        ${renderBrowseSection("Browse by Creator", indexes.authors, (entry) => entry.url)}

        <section class="store-section store-callout" aria-labelledby="catalog-link-heading">
          <div class="store-callout__copy">
            <p class="section-heading__kicker">Catalog</p>
            <h2 id="catalog-link-heading">Search and browse the full Tobacco Road Games catalog.</h2>
            <p>Search titles by creator, game system, product line, series, status, format, and price type from one clean catalog page.</p>
          </div>
          <div class="store-callout__panel">
            <p class="note-card__label">Catalog Access</p>
            <div class="hero__actions">
              <a class="button button--primary" href="/store/catalog/">Open the Catalog</a>
              <a class="button button--secondary" href="/authors.html">Meet the Authors</a>
            </div>
          </div>
        </section>
      </main>
    `
  });
}

function renderCatalogPage(products, indexes) {
  const sortedProducts = sortProducts(products, "title");

  return renderLayout({
    pageTitle: `${STORE_TITLE} Catalog | Search and Browse Titles`,
    description: "Search and browse Tobacco Road Games titles by creator, game system, product line, series, release status, and title.",
    canonicalPath: "/store/catalog/",
    ogImage: sortedProducts[0]?.assetSet.cover || "/assets/logo.png",
    currentNav: "catalog",
    extraScripts: ["/shared/marketplace-discovery.js?v=" + CACHE_BUST, "/assets/js/d1-storefront.js?v=20261029-d1-catalog1", "/assets/js/storefront.js?v=" + CACHE_BUST, "/assets/js/discovery-labels.js"],
    structuredData: renderWebPageSchema({
      name: `${STORE_TITLE} Catalog`,
      description: "Search and browse Tobacco Road Games titles by creator, game system, product line, series, release status, and title.",
      url: `${BASE_URL}/store/catalog/`
    }),
    content: `
      <main id="top">
        ${renderBreadcrumbs([{ label: "Store", href: "/store/" }, { label: "Catalog" }])}

        <section class="store-section" aria-labelledby="catalog-heading">
          <div class="section-heading">
            <p class="section-heading__kicker">Catalog</p>
            <h1 id="catalog-heading">Search and browse Tobacco Road Games titles.</h1>
            <p>Browse by creator, game system, category or line, series, release status, format, and price type.</p>
          </div>
          <nav class="browse-card-grid catalog-library-paths" aria-label="Library paths">
            <a class="browse-card" href="/store/open-rules-library/"><strong>Open Rules Library</strong><span>Public rules references and open tabletop resources from Tobacco Road Games.</span></a>
          </nav>
          ${renderStoreBrowser(sortedProducts, indexes, {
            browserId: "catalog-browser",
            showShelf: false,
            includeTitleIndex: true,
            defaultSort: "title",
            countLabel: "titles currently shown",
            gridHeading: "",
            gridDescription: ""
          })}
        </section>
      </main>
    `
  });
}

function renderProductPage(product, products, authorLookup) {
  const relatedProducts = resolveRelatedProducts(product, products);
  const creatorSlug = String(product.creatorSlug || product.publishingIdentitySlug || "").trim().toLowerCase();
  const spineCredit = authorLookup.get(creatorSlug)?.name || product.publisher || product.authors[0] || "";
  const buyUi = renderBuyUi(product);
  const previewSection = renderPreviewSection(product);
  const authorByline = renderAuthorByline(product);
  const detailsItems = [
    renderIdentityItem("Creator", product.authors.join(", ")),
    ...(product.publisher ? [renderIdentityItem("Publisher / Imprint", product.publisher)] : []),
    ...(product.brand ? [renderIdentityItem("Brand", product.brand)] : []),
    renderIdentityItem("Game System", product.gameSystem),
    renderIdentityItem("Product Line", renderProductLineValue(product)),
    ...renderMarketplaceIdentityItems(product),
    ...(product.series ? [renderIdentityItem("Series", renderSeriesValue(product))] : []),
    renderIdentityItem("Format", product.format.join(", ") || "TBD"),
    renderIdentityItem("Pages", product.pageCount ? String(product.pageCount) : "TBD"),
    renderIdentityItem("Status", product.statusLabel),
    renderIdentityItem("Version", product.version || "TBD"),
    renderIdentityItem("Last Updated", product.lastUpdated || "TBD"),
    renderIdentityItem("Delivery", renderDeliveryLabel(product)),
    renderIdentityItem("Price", renderDisplayPrice(product))
  ];

  const detailPanels = [
    renderFactCard("What You Are Getting", renderPurchaseSummary(product)),
    renderFactCard(product.buyMode === "preview-only" ? "Planned Release Format" : "Files Included", renderFileListSummary(product)),
    renderDigitalPurchasePromise()
  ];

  const afterPurchaseSection = buyUi.afterPurchase
    ? `
      <section class="store-section" aria-labelledby="after-purchase-heading">
        <div class="section-heading">
          <p class="section-heading__kicker">After Purchase</p>
          <h2 id="after-purchase-heading">After Purchase</h2>
        </div>
        <div class="product-support-grid">
          ${buyUi.afterPurchase}
          ${renderSupportCard()}
        </div>
      </section>
    `
    : "";

  const creationSection = product.creationMethod
    ? `
      <section class="store-section" aria-labelledby="creation-notes-heading">
        <div class="section-heading">
          <p class="section-heading__kicker">Creation Notes</p>
          <h2 id="creation-notes-heading">Creation Notes</h2>
        </div>
        <div class="about__panel">
          <p>${escapeHtml(product.creationMethod)}</p>
        </div>
      </section>
    `
    : "";

  const legalSection = product.legalNote
    ? `
      <section class="store-section" aria-labelledby="legal-notes-heading">
        <div class="section-heading">
          <p class="section-heading__kicker">Legal Notes</p>
          <h2 id="legal-notes-heading">Legal Notes</h2>
        </div>
        <div class="about__panel">
          <p>${escapeHtml(product.legalNote)}</p>
        </div>
      </section>
    `
    : "";

  const heroMetaItems = [
    renderDisplayPrice(product),
    product.format.join(", ") || "Format TBD",
    product.pageCount ? `${product.pageCount} pages` : "Page count TBD",
    product.productLine,
    product.series && product.series !== product.productLine ? product.series : "",
    product.version || "Version TBD",
    product.lastUpdated || "Update date TBD"
  ].filter(Boolean);

  return renderLayout({
    pageTitle: `${product.title} | ${STORE_TITLE}`,
    description: product.shortDescription,
    canonicalPath: product.url,
    ogImage: product.assetSet.cover,
    currentNav: "store",
    extraScripts: ["/assets/js/discovery-labels.js", "/assets/js/product-book.js?v=profile-turn-2"],
    structuredData: [
      renderBreadcrumbSchema([
        { label: "Store", href: "/store/" },
        { label: "Catalog", href: "/store/catalog/" },
        { label: product.title, href: product.url }
      ]),
      renderProductSchema(product)
    ],
    content: `
      <main id="top">
        ${renderBreadcrumbs([
          { label: "Store", href: "/store/" },
          { label: "Catalog", href: "/store/catalog/" },
          { label: product.title }
        ])}

        <div class="product-identity-layout">
          ${renderCreatorIdentityPanel(product, products, authorLookup)}
          <div class="product-identity__product store-section" aria-label="Product Identity">
        <section class="product-hero" aria-labelledby="product-title">
          <div class="product-hero__media" data-product-book data-page-count="${Number(product.pageCount) || 0}" data-spine-credit="${escapeAttribute(spineCredit)}"${product.assetSet.backCover ? ` data-back-cover="${escapeAttribute(product.assetSet.backCover)}"` : ""}${product.assetSet.spine ? ` data-spine-art="${escapeAttribute(product.assetSet.spine)}"` : ""}>
            <img class="product-cover" src="${escapeAttribute(product.assetSet.cover)}" alt="${escapeAttribute(product.title)} front cover">
          </div>
          <div class="product-hero__copy">
            <span class="status-badge status-badge--${escapeAttribute(product.status)}">${escapeHtml(product.statusLabel)}</span>
            <p class="section-heading__kicker">${escapeHtml(product.gameSystem)}</p>
            <h1 id="product-title">${escapeHtml(product.title)}</h1>
            <p class="product-subtitle">${escapeHtml(product.subtitle)}</p>
            ${authorByline ? `<p class="product-byline">${authorByline}</p><div class="creator-reputation creator-reputation--listing" data-creator-reputation="${escapeAttribute(product.authorSlugs[0] || "")}" data-reputation-view="compact" aria-live="polite"></div>` : ""}
            <div class="product-hero__meta">
              ${heroMetaItems.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}
            </div>
            <div class="hero__actions">
              ${buyUi.primary}
              ${product.assetSet.previewPdf ? `<a class="button button--secondary" href="${escapeAttribute(product.assetSet.previewPdf)}" target="_blank" rel="noopener noreferrer">Open Preview PDF</a>` : ""}
            </div>
            <p class="fulfillment-note">${escapeHtml(product.shortDescription)}</p>
          </div>
        </section>

        <section class="store-section" aria-labelledby="details-heading">
          <div class="section-heading">
            <p class="section-heading__kicker">Details</p>
            <h2 id="details-heading">Details</h2>
          </div>
          <dl class="identity-strip">
            ${detailsItems.join("")}
          </dl>
          <div class="product-support-grid">
            ${detailPanels.join("")}
          </div>
        </section>

        <section class="store-section" aria-labelledby="overview-heading">
          <div class="section-heading">
            <p class="section-heading__kicker">Overview</p>
            <h2 id="overview-heading">Overview</h2>
          </div>
          <div class="about__panel">
            <p>${escapeHtml(product.shortDescription)}</p>
          </div>
        </section>

        <section class="store-section" aria-labelledby="about-book-heading">
          <div class="section-heading">
            <p class="section-heading__kicker">About This Book</p>
            <h2 id="about-book-heading">About This Book</h2>
          </div>
          <div class="about__panel">
            <p>${escapeHtml(product.longDescription || product.shortDescription)}</p>
          </div>
        </section>

        ${product.features.length ? `
          <section class="store-section" aria-labelledby="contents-heading">
            <div class="section-heading">
              <p class="section-heading__kicker">What's Inside</p>
              <h2 id="contents-heading">What's Inside</h2>
            </div>
            <ul class="feature-list">
              ${product.features.map((feature) => `<li>${escapeHtml(feature)}</li>`).join("")}
            </ul>
          </section>
        ` : ""}

        ${previewSection}
        ${afterPurchaseSection}
        ${creationSection}
        ${legalSection}

        <section class="store-section" aria-labelledby="related-titles-heading">
          <div class="section-heading">
            <p class="section-heading__kicker">Related Titles</p>
            <h2 id="related-titles-heading">Related Titles</h2>
          </div>
          ${renderRelatedProducts(relatedProducts)}
        </section>
          </div>
        </div>
      </main>
    `
  });
}

function renderCreatorIdentityPanel(product, products, authorLookup) {
  const slug = String(product.creatorSlug || product.publishingIdentitySlug || "").trim().toLowerCase();
  const creator = authorLookup.get(slug);
  const name = creator?.name || product.publisher || "";
  const image = creator?.logo || creator?.profileImage || "";
  const otherProducts = slug
    ? products.filter((item) => item.slug !== product.slug
      && String(item.creatorSlug || item.publishingIdentitySlug || "").trim().toLowerCase() === slug
      && ["available-direct", "pay-what-you-want", "free-download"].includes(item.status)
      && (!item.publicationState || item.publicationState === "published")).slice(0, 4)
    : [];

  return `<aside class="product-identity__creator store-section" aria-labelledby="creator-identity-heading">
    <p class="section-heading__kicker">Creator Identity</p>
    <h2 id="creator-identity-heading">${escapeHtml(name || "Creator details")}</h2>
    <div class="product-identity__portrait">${image
      ? `<img src="${escapeAttribute(image)}" alt="${escapeAttribute(name)} ${creator?.logo ? "logo" : "photograph"}">`
      : `<span>Creator image not available</span>`}</div>
    ${creator?.shortBio ? `<p class="product-identity__bio">${escapeHtml(creator.shortBio)}</p>` : `<p class="product-identity__empty">Biography not available yet.</p>`}
    ${creator?.url ? `<a class="author-link" href="${escapeAttribute(creator.url)}">View creator profile</a>` : `<p class="product-identity__empty">Public profile not available yet.</p>`}
    <div class="product-identity__more">
      <h3>More from this creator</h3>
      ${otherProducts.length ? `<ul>${otherProducts.map((item) => `<li><a href="${escapeAttribute(item.url)}">${escapeHtml(item.title)}</a></li>`).join("")}</ul>` : `<p class="product-identity__empty">No other products listed yet.</p>`}
    </div>
  </aside>`;
}

function renderCollectionPage({ title, kicker, description, canonicalPath, breadcrumbs, cards }) {
  return renderLayout({
    pageTitle: `${title} | ${STORE_TITLE}`,
    description,
    canonicalPath,
    ogImage: "/assets/logo.png",
    currentNav: "store",
    structuredData: renderBreadcrumbSchema(breadcrumbs),
    content: `
      <main id="top">
        ${renderBreadcrumbs(breadcrumbs)}
        <section class="store-section" aria-labelledby="${slugify(title)}-heading">
          <div class="section-heading">
            <p class="section-heading__kicker">${escapeHtml(kicker)}</p>
            <h1 id="${slugify(title)}-heading">${escapeHtml(title)}</h1>
            <p>${escapeHtml(description)}</p>
          </div>
          <div class="product-card-grid">
            ${cards.join("")}
          </div>
        </section>
      </main>
    `
  });
}

function renderBundlePlanningPage(bundleRules, products) {
  const eligibleProducts = products.filter((product) => isBundleEligible(product, bundleRules));
  return renderLayout({
    pageTitle: `${bundleRules.bundleName} | ${STORE_TITLE}`,
    description: `${bundleRules.bundleName} planning page for future Tobacco Road Games seasonal bundle events.`,
    canonicalPath: "/store/bundles/bundle-what-you-want/",
    ogImage: "/assets/logo.png",
    currentNav: "store",
    metaRobots: "noindex, nofollow",
    content: `
      <main id="top">
        ${renderBreadcrumbs([
          { label: "Store", href: "/store/" },
          { label: "Bundles" },
          { label: bundleRules.bundleName }
        ])}

        <section class="store-section" aria-labelledby="bundle-heading">
          <div class="section-heading">
            <p class="section-heading__kicker">Seasonal Bundle Planning</p>
            <h1 id="bundle-heading">${escapeHtml(bundleRules.bundleName)}</h1>
            <p>This planning page is kept off the public store navigation until the seasonal bundle is activated.</p>
          </div>
          <div class="about__panel">
            <p>Active now: ${bundleRules.active ? "Yes" : "No"}</p>
            <p>Eligible item count: ${eligibleProducts.length}</p>
            <p>Discount ladder: ${Object.entries(bundleRules.discounts).map(([count, discount]) => `${count} items, ${discount} percent off`).join(" | ")}</p>
            <p>Season: ${escapeHtml(bundleRules.season || "seasonal")}</p>
          </div>
        </section>
      </main>
    `
  });
}

function renderLayout({
  pageTitle,
  description,
  canonicalPath,
  ogImage,
  currentNav,
  structuredData,
  extraScripts = [],
  assetVersion = CACHE_BUST,
  stylesheetVersion = assetVersion,
  brandLogo = "/assets/logo.png",
  brandTag = "",
  metaRobots = "",
  navItems = PUBLIC_NAV_ITEMS,
  content
}) {
  const canonicalUrl = `${BASE_URL}${canonicalPath}`;
  const resolvedOgImage = `${BASE_URL}${ogImage || "/assets/logo.png"}`;
  const nav = renderStoreNav(currentNav, navItems);
  const structuredDataBlocks = Array.isArray(structuredData)
    ? structuredData.filter(Boolean)
    : structuredData
      ? [structuredData]
      : [];
  const scriptSources = Array.from(new Set([
    `/assets/js/store-status.js?v=${assetVersion}`,
    `/assets/js/cart.js?v=${assetVersion}`,
    ...extraScripts
  ]));

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(pageTitle)}</title>
  <meta name="description" content="${escapeAttribute(description)}">
  <link rel="canonical" href="${escapeAttribute(canonicalUrl)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${escapeAttribute(SITE_NAME)}">
  <meta property="og:title" content="${escapeAttribute(pageTitle)}">
  <meta property="og:description" content="${escapeAttribute(description)}">
  <meta property="og:url" content="${escapeAttribute(canonicalUrl)}">
  <meta property="og:image" content="${escapeAttribute(resolvedOgImage)}">
  <meta name="theme-color" content="#120c08">
  ${metaRobots ? `<meta name="robots" content="${escapeAttribute(metaRobots)}">` : ""}
  <link rel="icon" type="image/png" href="${escapeAttribute(brandLogo)}?v=${assetVersion}">
  <link rel="stylesheet" href="/styles.css?v=${stylesheetVersion}">
  ${structuredDataBlocks.map((block) => `<script type="application/ld+json">${block}</script>`).join("\n  ")}
  ${scriptSources.map((src) => `<script src="${escapeAttribute(src)}" defer></script>`).join("\n  ")}
</head>
<body class="view-section">
  <div class="page-shell">
    <header class="site-header">
      <a class="brand" href="/" aria-label="Tobacco Road Games home">
        <img class="brand__logo" src="${escapeAttribute(brandLogo)}?v=${assetVersion}" alt="Tobacco Road Games logo">
        <div class="brand__copy">
          <span class="brand__name">Tobacco Road Games</span>
          ${brandTag ? `<span class="brand__tag">${escapeHtml(brandTag)}</span>` : ""}
        </div>
      </a>

      ${nav}
    </header>

    ${content}

    <footer class="site-footer">
      <a class="footer-mark" href="/ad-depot.html" title="Ad depot" aria-label="Ad depot">
        <img src="${escapeAttribute(brandLogo)}?v=${assetVersion}" alt="">
      </a>
      <p>&copy; 2026 Tobacco Road Games.</p>
      <p>A marketplace for independent creators, operated by Tobacco Road Games.</p>
    </footer>
  </div>
</body>
</html>`.replace(/[ \t]+$/gm, "");
}

function renderStoreNav(currentNav, navItems = PUBLIC_NAV_ITEMS) {
  return renderSharedPublicNav(currentNav, "Primary", navItems);
}

function renderShelfStoreHome(products, indexes) {
  const home = buildStorefrontHomeModel(products, indexes);
  return renderLayout({
    pageTitle: `${STORE_TITLE} | Independent Tabletop Marketplace`,
    description: "Browse independent tabletop games on the Tobacco Road Games shelf storefront.",
    canonicalPath: "/store/",
    ogImage: home.openRules[0]?.assetSet.cover || "/assets/logo.png",
    currentNav: "store",
    assetVersion: STOREFRONT_CACHE_BUST,
    stylesheetVersion: PROGRESSIVE_NAV_CACHE_BUST,
    brandLogo: "/assets/tobacco-road-games-logo.png",
    brandTag: "",
    extraScripts: ["/shared/marketplace-discovery.js?v=" + STOREFRONT_CACHE_BUST, "/assets/js/d1-storefront.js?v=20261029-d1-catalog1", "/assets/js/storefront.js?v=" + STOREFRONT_CACHE_BUST, "/assets/js/discovery-labels.js?v=" + STOREFRONT_CACHE_BUST, "/assets/js/sponsor-marquee.js?v=" + STOREFRONT_CACHE_BUST, "/assets/js/storefront-shelf-themes.js?v=" + STOREFRONT_CACHE_BUST, "/assets/js/storefront-shelf-dressing.js?v=" + STOREFRONT_CACHE_BUST],
    structuredData: renderWebPageSchema({ name: STORE_TITLE, description: "Independent tabletop games and creator releases.", url: `${BASE_URL}/store/` }),
    content: `
      <main id="top" class="shelf-storefront">
        ${renderStorefrontShopWindow(home)}
        ${renderStorefrontBrowseByPath(home)}
        ${renderStorefrontSponsorMarquee()}
        ${renderStorefrontNewThisWeek(home)}
        ${renderStorefrontBestSellers(home)}
        ${renderStorefrontOpenRulesAndPwyw(home)}
        ${renderStorefrontProductLines(home)}
        ${renderStorefrontCreatorFeature(home)}
        ${renderStorefrontCatalogEntry(home)}
        ${renderStorefrontBackRoom(home)}
        ${renderStorefrontLowerShop()}
      </main>`
  }).replace(/[ \t]+$/gm, "");
}

function buildStorefrontHomeModel(products, indexes) {
  const eligible = products.filter((product) => ["available-direct", "pay-what-you-want", "free-download"].includes(product.status));
  const openRules = products.filter(isOpenRulesProduct).slice(0, 12);
  const newThisWeek = chooseNewReleases(eligible).slice(0, 12);
  const pwywFree = eligible.filter((product) => product.priceType === "pay-what-you-want" || product.priceType === "free-download" || Number(product.effectivePriceCents ?? product.priceCents) === 0);
  const creatorFeature = indexes.authors.find((author) => author.products.length > 0) || null;

  return { products, indexes, eligible, openRules, newThisWeek, pwywFree, creatorFeature };
}

function renderStorefrontShopWindow({ eligible }) {
  const featured = eligible[0] || null;
  return `
        <header class="store-welcome storefront-shop-window" id="shop-window" aria-labelledby="store-home-heading">
          <div class="storefront-shop-window__copy">
            <p class="section-heading__kicker">Independent tabletop marketplace</p>
            <h1 id="store-home-heading">Books Worth Pulling From the Shelf</h1>
            <p>Independent tabletop games, supplements, adventures, and tools from Creators worth discovering.</p>
            <div class="storefront-shop-window__actions" aria-label="Start browsing">
              <a class="button button--primary" href="#browse-by-path">Browse the Shop</a>
              <a class="button button--secondary" href="#search-results-heading">Find the Right Game</a>
            </div>
          </div>
          <aside class="storefront-shop-window__display" aria-label="Featured shelf display">
            ${featured ? `
            <a class="storefront-feature-book" href="${escapeAttribute(featured.url)}">
              <span class="storefront-feature-book__eyebrow">On the front shelf</span>
              <strong>${escapeHtml(featured.title)}</strong>
              <span>${escapeHtml(featured.authors.join(", ") || featured.publisher || "Tobacco Road Games")}</span>
            </a>` : `
            <div class="storefront-empty-shelf" aria-label="No published marketplace books are currently on the front shelf">
              <span class="storefront-empty-shelf__book"></span>
              <span class="storefront-empty-shelf__book"></span>
              <span class="storefront-empty-shelf__book"></span>
              <p>The front shelf is ready for the first published marketplace books.</p>
            </div>`}
          </aside>
        </header>`;
}

function renderStorefrontBrowseByPath({ indexes }) {
  const supportedPaths = [
    { id: "free-pwyw", label: "Free / PWYW", note: "No-cost and pay-what-you-want listings when eligible.", href: "#pwyw-free-shelf-heading", active: true },
    { id: "open-rules", label: "Open Rules", note: "Tobacco Road Games house rules and table tools.", href: "/store/open-rules-library/", active: true },
    { id: "system-neutral", label: "System Neutral", note: "A catalog path reserved for matching metadata.", href: "#search-results-heading", active: indexes.systems.some((entry) => /system neutral/i.test(entry.name)) }
  ];

  return `
        <section class="store-section storefront-browse-paths" id="browse-by-path" aria-labelledby="browse-by-path-heading">
          <div class="section-heading"><p class="section-heading__kicker">Guided discovery</p><h2 id="browse-by-path-heading">Browse by Your Path</h2><p>Start with safe, existing catalog signals. Inactive paths are structural placeholders until matching metadata exists.</p></div>
          <nav class="browse-card-grid storefront-path-grid" aria-label="Browse by your path">
            ${supportedPaths.map((path) => path.active ? `<a class="browse-card storefront-path-card" data-storefront-path="${escapeAttribute(path.id)}" href="${escapeAttribute(path.href)}"><strong>${escapeHtml(path.label)}</strong><span>${escapeHtml(path.note)}</span></a>` : `<span class="browse-card storefront-path-card is-inactive" data-storefront-path="${escapeAttribute(path.id)}" aria-disabled="true"><strong>${escapeHtml(path.label)}</strong><span>${escapeHtml(path.note)}</span></span>`).join("")}
          </nav>
        </section>`;
}

function renderStorefrontSponsorMarquee() {
  return `
        <aside class="sponsor-marquee storefront-sponsor-band" id="sponsor-marquee-band" data-sponsor-marquee data-ad-pool="sponsor-marquee" aria-label="Paid sponsors" hidden>
          <span class="sponsor-marquee__label">Paid Sponsors</span><div class="sponsor-marquee__viewport"><div class="sponsor-marquee__track" data-sponsor-track></div></div>
        </aside>`;
}

function renderCustomerProfileAdvertisingDisplays({ dashboard = false } = {}) {
  return `${renderHomepageBricABracShelf({ postingWall: true, dashboardAdvertising: dashboard })}
      ${renderHomepageAdMarquee(HOMEPAGE_AD_PREVIEW, { dashboardAdvertising: dashboard })}`;
}

function renderCreatorProfileBookTemplate() {
  const product = {
    slug: "creator-profile-book-template",
    url: "#",
    title: "Creator Title",
    status: "available-direct",
    statusLabel: "CREATOR",
    authors: ["Creator"],
    publisher: "",
    subtitle: "",
    shortDescription: "",
    assetSet: { cover: "/assets/tobacco-road-games-logo.png" },
    format: []
  };
  return `<template data-creator-profile-book-template>${renderBookshelfBook(product, { centerExamination: true })}</template>`;
}

function renderCreatorPublicBookshelf(creatorSlug) {
  return `<section class="creator-profile-bookshelf creator-profile-bookshelf--public" data-public-creator-shelf="${escapeAttribute(creatorSlug)}" data-member-creator-shelf data-creator-profile-tier="public" aria-label="Creator bookshelf">
      <section class="shop-wall-row shop-wall-row--merchandising" aria-label="Creator bookshelf">
        ${renderHomepageProductBay({ title: "CREATOR BOOKSHELF", id: `public-${creatorSlug}-bookshelf-heading`, products: [], singleShelf: true, hidePlaque: true, creatorProfileShelf: true })}
      </section>
    </section>`;
}

function renderPublicCreatorCatalog(creatorSlug) {
  return `<section class="creator-profile-public-catalog" data-public-creator-catalog="${escapeAttribute(creatorSlug)}" aria-labelledby="${escapeAttribute(creatorSlug)}-catalog-heading">
      <div class="creator-profile-public-catalog__heading"><h2 id="${escapeAttribute(creatorSlug)}-catalog-heading">Catalog</h2></div>
      <div class="creator-profile-public-catalog__cards" data-public-creator-catalog-cards></div>
      <div class="creator-profile-catalog-controls" aria-label="Catalog browsing controls">
        <label>Sort <select data-catalog-sort><option value="title-asc">Alphabetical: A–Z</option><option value="title-desc">Alphabetical: Z–A</option><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="series">Series</option></select></label>
        <label>Show <select data-catalog-filter><option value="all">All available products</option><option value="shelved">Shelved products</option><option value="unshelved">Unshelved products</option></select></label>
      </div>
      <p class="creator-profile-public-catalog__empty" data-public-creator-catalog-empty hidden>No products are currently available for sale.</p>
    </section>`;
}

function renderCreatorProfileInfo() {
  return `<section class="creator-profile-public-info" data-public-creator-info data-member-creator-info hidden aria-labelledby="creator-profile-public-info-heading">
      <div class="creator-profile-public-info__identity"><img data-creator-info-image hidden><h2 id="creator-profile-public-info-heading">About <span data-creator-info-name></span></h2></div>
      <p data-creator-info-bio></p><blockquote data-creator-info-message hidden></blockquote>
    </section>`;
}

function renderCreatorProfileCatalogDesk() {
  return `<section class="creator-profile-catalog-desktop" data-creator-profile-catalog hidden aria-labelledby="creator-profile-catalog-heading">
      <div class="creator-profile-catalog-desktop__heading"><h2 id="creator-profile-catalog-heading">Catalog</h2><div class="creator-profile-shelf-counters" data-creator-shelf-counters aria-live="polite"></div></div>
      <div class="creator-profile-catalog-cards" data-creator-profile-catalog-cards></div>
      <p class="creator-profile-shelf-status" data-creator-shelf-status role="status" aria-live="polite"></p>
    </section>`;
}

function renderCreatorProfileShelfSections(canonicalPath) {
  const profileTier = canonicalPath === "/founding-25-profile/"
    ? "founding25"
    : canonicalPath === "/premium-creator-profile/"
      ? "premiumCreator"
      : "creator";
  return `<section class="creator-profile-bookshelf" data-member-creator-shelf data-creator-profile-tier="${profileTier}" aria-label="Creator bookshelf">
      <section class="shop-wall-row shop-wall-row--merchandising" aria-label="Creator bookshelf">
        ${renderHomepageProductBay({ title: "CREATOR BOOKSHELF", id: "creator-profile-bookshelf-heading", products: [], singleShelf: true, hidePlaque: true, creatorProfileShelf: true, creatorProfileBookstops: profileTier === "creator" })}
      </section>
    </section>
    ${renderCreatorProfileCatalogDesk()}
    ${renderCreatorProfileInfo()}`;
}

function renderStorefrontNewThisWeek({ newThisWeek }) {
  return renderBookshelfSection({ id: "new-this-week-heading", kicker: "Just unpacked", title: "New This Week", description: "Recently released, currently eligible books in canonical marketplace order.", products: newThisWeek, centerExamination: true, emptyMessage: "No eligible new releases are on the public shelf yet." });
}

function renderStorefrontBestSellers({ eligible }) {
  return `
        <section class="store-section discovery-bookshelf storefront-best-sellers" id="best-sellers" data-canonical-discovery-shelf="best_selling" aria-labelledby="best-sellers-shelf-heading">
          <div class="section-heading"><p class="section-heading__kicker">Customer demand</p><h2 id="best-sellers-shelf-heading">Best Sellers</h2><p>Shown only when current marketplace discovery data awards the Best Selling label.</p></div>
          <div class="bookshelf-grid" style="--shelf-items: ${Math.max(1, eligible.length)}">${eligible.map((product) => renderBookshelfBook(product, { withDataset: true, centerExamination: true })).join("")}</div>
          <p class="shelf-empty" data-discovery-empty hidden>No current title meets the public Best Seller threshold.</p>
        </section>`;
}

function renderStorefrontOpenRulesAndPwyw({ openRules, pwywFree }) {
  return `
        <section class="storefront-discovery-pair" id="open-rules-pwyw" aria-labelledby="open-rules-pwyw-heading">
          <div class="section-heading storefront-discovery-pair__heading"><p class="section-heading__kicker">House tables</p><h2 id="open-rules-pwyw-heading">Open Rules + Pay What You Want</h2><p>Two independent discovery destinations, grouped for the later shop-table treatment.</p></div>
          ${renderBookshelfSection({ id: "open-rules-shelf-heading", kicker: "The house shelf", title: "Open Rules", description: "Rules, settings, and table tools published by Tobacco Road Games.", products: openRules, centerExamination: true, emptyMessage: "No Open Rules titles are currently eligible for public browsing." })}
          ${renderBookshelfSection({ id: "pwyw-free-shelf-heading", kicker: "Choose your price", title: "Pay What You Want", description: "Current pay-what-you-want and no-cost titles; acquisition rules are unchanged.", products: pwywFree, centerExamination: true, emptyMessage: "No pay-what-you-want or free titles are currently eligible for public browsing." })}
        </section>`;
}

function renderStorefrontProductLines({ indexes }) {
  return `
        <section class="store-section storefront-product-lines" id="product-lines" aria-labelledby="product-lines-heading">
          <div class="section-heading"><p class="section-heading__kicker">Departments</p><h2 id="product-lines-heading">Product Lines</h2><p>Existing product-line routes remain the source of truth for miniature departments.</p></div>
          ${indexes.lines.length ? `<div class="browse-card-grid">${indexes.lines.map((entry) => renderBrowseCard(entry.name, `${entry.products.length} title${entry.products.length === 1 ? "" : "s"}`, `/store/lines/${entry.slug}/`)).join("")}</div>` : `<p class="shelf-empty">No public product lines are available yet.</p>`}
        </section>`;
}

function renderStorefrontCreatorFeature({ creatorFeature }) {
  return `
        <section class="store-section storefront-creator-feature" id="creator-feature" aria-labelledby="creator-feature-heading">
          <div class="section-heading"><p class="section-heading__kicker">Creator shelf</p><h2 id="creator-feature-heading">Featured Creator</h2><p>A generic feature slot for eligible marketplace Creators.</p></div>
          ${creatorFeature ? `<a class="browse-card storefront-creator-card" href="${escapeAttribute(creatorFeature.url)}"><strong>${escapeHtml(creatorFeature.name)}</strong><span>${escapeHtml(creatorFeature.shortBio || creatorFeature.title || "Explore this Creator's public catalog.")}</span></a>` : `<p class="shelf-empty">No eligible Creator feature is selected yet.</p>`}
        </section>`;
}

function renderStorefrontCatalogEntry({ products, indexes }) {
  return `
        <section class="store-section search-shelves storefront-catalog-entry" id="find-the-right-game" data-search-results-section aria-labelledby="search-results-heading">
          <div class="section-heading"><p class="section-heading__kicker">Find the right game</p><h2 id="search-results-heading" data-search-results-heading>Search Results</h2><p data-search-results-prompt>Search the catalog by title, Creator, system, series, or tag.</p></div>
          ${renderStoreBrowser(products, indexes, { browserId: "store-search-browser", showShelf: true, centerExamination: true, defaultSort: "title", countLabel: "matching titles", shelfHeading: "Search shelf", shelfDescription: "Matching books continue onto additional shelf rows.", gridHeading: "Accessible catalog view", gridDescription: "The same canonical results in a compact list." }).replace('data-store-browser="store-search-browser"', 'data-store-browser="store-search-browser" data-search-results="true"')}
        </section>`;
}

function renderStorefrontBackRoom() {
  return `
        <section class="store-section storefront-back-room" id="back-room" aria-labelledby="back-room-heading">
          <div class="section-heading"><p class="section-heading__kicker">Back room</p><h2 id="back-room-heading">Creator and support resources</h2><p>Routes for Creator tools, announcements, and customer support.</p></div>
          <nav class="browse-card-grid" aria-label="Creator and support links"><a class="browse-card" href="/creator/"><strong>Creator Resources</strong><span>Registration, tools, and agreements.</span></a><a class="browse-card" href="/support.html"><strong>Help &amp; Contact</strong><span>Customer support and accessibility help.</span></a><a class="browse-card" href="/#about"><strong>About Tobacco Road Games</strong><span>Our shop, principles, and open roads.</span></a></nav>
        </section>`;
}

function renderStorefrontLowerShop() {
  return `
        <section class="store-lower storefront-lower-shop" id="lower-shop" aria-labelledby="store-information-heading">
          <div class="store-lower__intro"><p class="section-heading__kicker">Lower shop</p><h2 id="store-information-heading">Information, help, and account links</h2><p>Legal, support, library, cart, and account destinations remain available below the discovery floor.</p></div>
          <nav class="store-lower__links" aria-label="Store information"><a href="/authors.html"><strong>Creators</strong><span>Meet the people behind the games.</span></a><a href="/store/catalog/"><strong>Full Catalog</strong><span>Open the serious search and filter view.</span></a><a href="/account.html"><strong>Account &amp; Library</strong><span>Sign in and find your games.</span></a><a href="/store/cart/"><strong>Cart</strong><span>Review your selected products.</span></a><a href="/support.html"><strong>Support</strong><span>Customer support and accessibility help.</span></a><a href="/#commitment"><strong>Policies &amp; Principles</strong><span>Marketplace, privacy, and legal guidance.</span></a></nav>
        </section>`;
}

function validateMarketplaceMetadata(product) {
  for (const [field, allowed] of Object.entries(MARKETPLACE_METADATA_ENUMS)) {
    if (product[field] !== undefined && product[field] !== "" && !allowed.has(product[field])) {
      throw new Error(`${product.slug || "Product"}: ${field} is not supported.`);
    }
  }
  for (const field of ["playerCountMin", "playerCountMax"]) {
    if (product[field] !== undefined && product[field] !== null && (!Number.isInteger(product[field]) || product[field] < 1 || product[field] > 100)) {
      throw new Error(`${product.slug || "Product"}: ${field} must be an integer from 1 to 100.`);
    }
  }
  if (Number.isInteger(product.playerCountMin) && Number.isInteger(product.playerCountMax) && product.playerCountMin > product.playerCountMax) {
    throw new Error(`${product.slug || "Product"}: playerCountMin cannot exceed playerCountMax.`);
  }
  if (product.contentDescriptors !== undefined && !Array.isArray(product.contentDescriptors)) {
    throw new Error(`${product.slug || "Product"}: contentDescriptors must be an array.`);
  }
}

function buildHomepage(products, indexes, bundleRules) {
  const homepagePath = path.join(ROOT, "index.html");
  if (!fs.existsSync(homepagePath)) return;
  const html = fs.readFileSync(homepagePath, "utf8");
  const navPattern = /\s*<nav class="site-nav" aria-label="Primary"[^>]*>[\s\S]*?<\/nav>\s*(?=<\/header>)/;
  const mainPattern = /<main id="top"[^>]*>[\s\S]*?<\/main>(?:\s*<aside class="storefront-(?:ad-marquee|news-chiron)"[^>]*><\/aside>)*/;
  const footerPattern = /\s*<footer class="site-footer">[\s\S]*?<\/footer>/;
  const scriptPattern = /\s*<script>\s*window\.addEventListener\("DOMContentLoaded",[\s\S]*?<\/script>\s*(?=<\/body>)/;
  const homepageScriptsPattern = /\s*(?:<script src="\/assets\/js\/progressive-navigation\.js\?v=[^"]+" defer><\/script>\s*)?<script src="\/assets\/js\/cart\.js\?v=[^"]+" defer><\/script>\s*<script src="\/assets\/js\/storefront\.js\?v=[^"]+" defer><\/script>(?:\s*<script src="\/assets\/js\/open-rules-library\.js\?v=[^"]+" defer><\/script>)?(?:\s*<script src="\/assets\/js\/homepage-shelves\.js\?v=[^"]+" defer><\/script>)?(?:\s*<script src="\/assets\/js\/news-chyron\.js\?v=[^"]+" defer><\/script>)?(?:\s*<script src="\/assets\/js\/shelf-curios\.js\?v=[^"]+" defer><\/script>)?\s*(?=<\/body>)/;
  if (!navPattern.test(html)) throw new Error("Homepage navigation could not be found.");
  if (!mainPattern.test(html)) throw new Error("Homepage main content area could not be found.");
  let next = html
    .replace(navPattern, `${renderSharedPublicNav("home", "Primary", HOMEPAGE_NAV_ITEMS)}\n    `)
    .replace(mainPattern, renderHomepageShopWallMain(products).trimStart())
    .replace(footerPattern, "")
    .replace(scriptPattern, "\n");
  next = next.replace(/styles\.css\?v=[^"\s]+/, `styles.css?v=${STOREFRONT_STYLES_CACHE_BUST}`);
  const homepageScripts = `\n  <script src="/assets/js/progressive-navigation.js?v=${PROGRESSIVE_NAV_CACHE_BUST}" defer></script>\n  <script src="/assets/js/cart.js?v=${CACHE_BUST}" defer></script>\n  <script src="/assets/js/storefront.js?v=${STOREFRONT_CACHE_BUST}" defer></script>\n  <script src="/assets/js/open-rules-library.js?v=${OPEN_RULES_LIBRARY_CACHE_BUST}" defer></script>\n  <script src="/assets/js/homepage-shelves.js?v=${HOMEPAGE_SHELVES_CACHE_BUST}" defer></script>\n  <script src="/assets/js/news-chyron.js?v=${NEWS_CHYRON_CACHE_BUST}" defer></script>\n  <script src="/assets/js/shelf-curios.js?v=${SHELF_CURIO_CACHE_BUST}" defer></script>`;
  next = homepageScriptsPattern.test(next)
    ? next.replace(homepageScriptsPattern, `${homepageScripts}\n`)
    : next.replace("</body>", `${homepageScripts}\n</body>`);
  fs.writeFileSync(homepagePath, stripPublicBrandTag(next).replace(/^[ \t]+$/gm, ""));
}

function buildGuestLandingPage(products) {
  const homepagePath = path.join(ROOT, "index.html");
  if (!fs.existsSync(homepagePath)) return;
  const html = fs.readFileSync(homepagePath, "utf8");
  const navPattern = /\s*<nav class="site-nav" aria-label="Primary"[^>]*>[\s\S]*?<\/nav>\s*(?=<\/header>)/;
  const mainPattern = /\s*<main id="top"[^>]*>[\s\S]*?<\/main>(?:\s*<aside class="storefront-(?:ad-marquee|news-chiron)"[^>]*><\/aside>)*/;
  if (!navPattern.test(html)) throw new Error("Approved homepage navigation could not be found for the Guest Landing Page.");
  if (!mainPattern.test(html)) throw new Error("Approved homepage content could not be found for the Guest Landing Page.");

  const guestStylesheet = `  <script src="/assets/js/magical-bookshelf.js?v=${GUEST_FEATURE_CACHE_BUST}"></script>\n  <script src="/assets/js/open-rules-library.js?v=${OPEN_RULES_LIBRARY_CACHE_BUST}" defer></script>\n  <script type="module" src="/assets/js/creator-plateboard.js?v=20261128-complete-artwork1&amp;rev=20261128-visual-test1"></script>\n  <link rel="stylesheet" href="/assets/css/guest-landing.css?v=${GUEST_EXAMINATION_STYLE_CACHE_BUST}">\n  <link rel="stylesheet" href="/assets/css/creator-plateboard.css?v=20261128-complete-artwork1">\n`;
  const next = html
    .replace("<title>Tobacco Road Games</title>", "<title>Guest Landing Page | Tobacco Road Games</title>")
    .replace('content="Tobacco Road Games is a marketplace for tabletop games, creator releases, bundles, and physical goods."', 'content="Browse and shop Tobacco Road Games as a Guest without creating an account."')
    .replace('<link rel="canonical" href="https://tobaccoroadgames.com/">', '<link rel="canonical" href="https://tobaccoroadgames.com/guest/">')
    .replace("</head>", `${guestStylesheet}</head>`)
    .replace(navPattern, `${renderSharedPublicNav("", "Primary", GUEST_NAV_ITEMS, false)}\n    `)
    .replace(mainPattern, `\n${renderGuestLandingShopWallMain(products)}\n`)
    .replace(/\s*<script src="\/assets\/js\/open-rules-library\.js\?v=[^"]+" defer><\/script>/, "")
    .replace(/^\s*<script src="\/assets\/js\/progressive-navigation\.js\?v=[^"]+" defer><\/script>\r?\n/m, "")
    .replace("</body>", `  <script src="/assets/js/guest-product-preview.js?v=${GUEST_EXAMINATION_CACHE_BUST}" defer></script>\n</body>`);

  const guestLandingPage = next.replace(/^[ \t]+$/gm, "");
  writeFile("guest/index.html", addGuestLoginPopup(guestLandingPage));
  writeFile("customer.html", renderCustomerLandingPage(guestLandingPage));
  return guestLandingPage;
}

function addGuestLoginPopup(page) {
  return page.replace("</body>", `  <!-- Guest login popup -->
  <link rel="stylesheet" href="/assets/css/guest-login.css?v=1">
  <dialog class="guest-login" id="guest-login" aria-label="Log in to Tobacco Road Games">
    <button class="guest-login__close" type="button" aria-label="Close login">×</button>
    <span class="guest-login__avatar" aria-hidden="true"></span>
    <form class="guest-login__form" method="post">
      <label>Email <input type="email" name="email" autocomplete="username" required autofocus></label>
      <label>Password <input type="password" name="password" autocomplete="current-password" required></label>
      <div class="guest-login__options">
        <label title="Remember your email on this browser"><input type="checkbox" name="remember"> Remember Me</label>
        <a href="/account.html#forgot-form">Forgot Password?</a>
      </div>
      <p class="guest-login__error" role="alert" hidden></p>
      <button class="guest-login__submit" type="submit">Login</button>
      <p class="guest-login__signup">Don’t have an account? <a href="/account.html#register-form">Sign Up</a></p>
    </form>
  </dialog>
  <script src="/assets/js/guest-login.js?v=1" defer></script>
  <!-- End Guest login popup -->
</body>`);
}

function withoutGuestLoginPopup(page) {
  return page.replace(/^[ \t]*<!-- Guest login popup -->[\s\S]*?<!-- End Guest login popup -->\r?\n/m, "");
}

function renderCustomerLandingPage(guestLandingPage) {
  guestLandingPage = withoutGuestLoginPopup(guestLandingPage);
  const lineBreak = guestLandingPage.match(/\r?\n/)?.[0] || "\n";
  const profileRoutes = Object.fromEntries(MEMBER_PROFILE_ROUTES.map(({ accountClass, route }) => [accountClass, route]));
  let customerPage = guestLandingPage
    .replace("<title>Guest Landing Page | Tobacco Road Games</title>", "<title>Customer Storefront | Tobacco Road Games</title>")
    .replace('class="homepage-shop-wall shelf-storefront guest-landing-page" data-guest-landing data-magical-bookshelf-demo', 'class="homepage-shop-wall shelf-storefront guest-landing-page" data-guest-landing data-magical-bookshelf-demo data-customer-storefront')
    .replace('<nav class="site-nav" aria-label="Primary">', `<nav class="site-nav" aria-label="Primary" data-progressive-navigation data-member-profile-routes="${escapeAttribute(JSON.stringify(profileRoutes))}">`)
    .replace('<a href="/account.html">Login/Signup</a>', "")
    .replace('class="shop-wall-bay shop-wall-bay--library guest-library-bay" aria-labelledby="your-library-heading"', 'class="shop-wall-bay shop-wall-bay--library guest-library-bay" aria-labelledby="your-library-heading" data-homepage-library')
    .replace('aria-label="Empty Guest personal library shelves"', 'aria-label="Your personal library shelves"')
    .replace('class="shop-wall-product-row shop-wall-product-row--library shop-wall-product-row--right guest-library-empty-row" data-magical-bookshelf data-magical-shelf-order="1" data-magical-direction="left-to-right"', 'class="shop-wall-product-row shop-wall-product-row--library shop-wall-product-row--right guest-library-empty-row" data-customer-library-row data-magical-bookshelf data-magical-shelf-order="1" data-magical-direction="left-to-right"')
    .replace('class="shop-wall-product-row shop-wall-product-row--library shop-wall-product-row--right guest-library-empty-row" data-magical-bookshelf data-magical-shelf-order="2" data-magical-direction="left-to-right" aria-hidden="true"', 'class="shop-wall-product-row shop-wall-product-row--library shop-wall-product-row--right guest-library-empty-row" data-customer-library-row data-magical-bookshelf data-magical-shelf-order="2" data-magical-direction="left-to-right"');
  customerPage = customerPage
    .replace(/<section class="shop-wall-row shop-wall-row--bric-a-brac"[\s\S]*?<\/section>/,
      renderHomepageBricABracShelf({ postingWall: true, previewAds: [] }));
  if (customerPage === guestLandingPage) throw new Error("Customer storefront markers could not be added.");
  customerPage = customerPage
    .replace(/styles\.css\?v=[^"\s]+/, `styles.css?v=${CUSTOMER_PLATEBOARD_CACHE_BUST}`)
    .replace(/creator-plateboard\.js\?v=[^"]+/, `creator-plateboard.js?v=${CUSTOMER_PLATEBOARD_CACHE_BUST}&amp;rev=20261128-visual-test1`)
    .replace(/creator-plateboard\.css\?v=[^"]+/, `creator-plateboard.css?v=${CUSTOMER_PLATEBOARD_CACHE_BUST}`)
    .replace(/guest-landing\.css\?v=[^"]+/, `guest-landing.css?v=${CUSTOMER_PLATEBOARD_CACHE_BUST}`)
    .replace(/<script src="\/assets\/js\/guest-product-preview\.js\?v=[^"]+" defer><\/script>/, `<script src="/assets/js/guest-product-preview.js?v=${CUSTOMER_UPPER_SHELVES_CACHE_BUST}" defer></script>`)
    .replace("</body>", `  <script src="/assets/js/progressive-navigation.js?v=${CUSTOMER_NAV_CACHE_BUST}" defer></script>${lineBreak}</body>`);
  return customerPage;
}

function renderMemberProfilePage(guestLandingPage, { canonicalPath = "/member-profile/", creatorCatalogRotation = false, creatorShelfProfile = false, dashboardEnabled = false } = {}) {
  if (typeof guestLandingPage !== "string" || !guestLandingPage.trim()) {
    throw new Error("Member Profile generation requires the rendered Guest page.");
  }
  const creatorShelfStyleCacheBust = canonicalPath === "/creator/" ? "creator-profile-shelf6" : CREATOR_PROFILE_SHELF_CACHE_BUST;
  const creatorShelfRendererCacheBust = CREATOR_PROFILE_RENDERER_CACHE_BUST;
  const hasMembershipDashboard = dashboardEnabled;
  const dashboardAdvertising = dashboardEnabled;
  const mainPattern = /<main id="top"[^>]*>[\s\S]*?<\/main>/;
  const navPattern = /<nav class="site-nav" aria-label="Primary"[^>]*>[\s\S]*?<\/nav>/;
  if (!mainPattern.test(guestLandingPage) || !navPattern.test(guestLandingPage)) {
    throw new Error("Guest page is missing the shared storefront main or navigation.");
  }

  const profileAdvertising = new Set([
    "/customer-profile/",
    "/creator/",
    "/founding-25-profile/",
    "/premium-creator-profile/",
  ]).has(canonicalPath);
  const profileFooter = dashboardEnabled ? "" : canonicalPath === "/admin-profile/"
    ? '<footer class="site-footer member-profile-footer"><p><a href="/creator-dashboard/" data-creator-dashboard-link hidden>Open Creator Dashboard</a></p></footer>\n    '
    : '<footer class="site-footer member-profile-footer" aria-hidden="true"></footer>\n    ';
  const profileNavigation = canonicalPath === "/admin-profile/"
    ? '<nav class="site-nav" aria-label="Member Profile navigation"><span class="creator-menu-placeholder">Menu</span></nav>'
    : '<nav class="site-nav" aria-label="Member Profile navigation"><a class="creator-menu-placeholder member-dashboard-menu-link" href="/dashboard/" data-member-dashboard-nav-link hidden>Dashboard</a></nav>';
  let memberProfile = withoutGuestLoginPopup(guestLandingPage)
    .replace("<title>Guest Landing Page | Tobacco Road Games</title>", "<title>Member Profile | Tobacco Road Games</title>")
    .replace('content="Browse and shop Tobacco Road Games as a Guest without creating an account."', 'content="Member profile and personal library for Tobacco Road Games."')
    .replace('<link rel="canonical" href="https://tobaccoroadgames.com/guest/">', `<link rel="canonical" href="https://tobaccoroadgames.com${canonicalPath}">`)
    .replace(/<body>/, '<body class="view-section member-profile-page">')
    .replace('</head>', '  <meta name="robots" content="noindex,nofollow">\n</head>')
    .replace(navPattern, profileNavigation)
    .replace(mainPattern, renderGuestLandingShopWallMain([], {
      pageClass: "member-profile-shop-wall",
      pageId: "member-profile",
      pageAttributes: `data-member-profile-page${dashboardEnabled ? " data-member-dashboard-page" : ""}`,
      pageHeading: '<h1 class="member-profile-visually-hidden" data-member-profile-heading>Member Profile</h1>',
      libraryBay: renderGuestLibraryBay({ role: "member-profile" }),
      identityBay: renderHomepageIdentityBay({ memberIdentity: true, memberTierBadge: true }),
      openRulesBay: renderRoleOpenRulesBay("member-profile", { rotateCatalogCovers: creatorCatalogRotation }),
      afterCabinetMarkup: `${profileAdvertising ? renderCustomerProfileAdvertisingDisplays() : dashboardAdvertising ? renderCustomerProfileAdvertisingDisplays({ dashboard: true }) : ""}${creatorShelfProfile ? renderCreatorProfileShelfSections(canonicalPath) : ""}`,
      includeLowerContent: false,
      creatorTitleBoard: true
    }))
    .replace(/\s*<script type="module" src="\/assets\/js\/creator-plateboard\.js\?v=[^"]+"><\/script>/g, "")
    .replace(/\s*<link rel="stylesheet" href="\/assets\/css\/creator-plateboard\.css\?v=[^"]+">/g, "")
    .replace("</main>", '<p id="member-profile-status" class="member-profile-visually-hidden" data-member-profile-status role="status">Checking member session…</p>\n    </main>')
    .replace(/\s*<script src="\/assets\/js\/[^\"]+"><\/script>/g, "")
    .replace(/\s*<script src="\/assets\/js\/[^\"]+" defer><\/script>/g, "")
    .replace("</head>", `  <link rel="stylesheet" href="/assets/css/member-profile.css?v=member-profile-base1-tier-badge7">\n${creatorShelfProfile ? `  <link rel="stylesheet" href="/assets/css/creator-profile-shelf.css?v=${creatorShelfStyleCacheBust}">\n` : ""}${hasMembershipDashboard ? `  <link rel="stylesheet" href="/assets/css/customer-membership-dashboard.css?v=${CUSTOMER_MEMBERSHIP_DASHBOARD_CACHE_BUST}">\n  <link rel="stylesheet" href="/assets/css/creator-dashboard.css?v=20261128-plateboard-advertising">\n` : ""}${profileAdvertising || dashboardAdvertising ? '  <link rel="stylesheet" href="/assets/css/creator-plateboard.css?v=20261128-complete-artwork1">\n  <script type="module" src="/assets/js/creator-plateboard.js?v=20261128-complete-artwork1&amp;rev=20261128-visual-test1"></script>\n' : ""}</head>`)
    .replace(/<\/main>\s*<\/div>/, `</main>\n      ${dashboardEnabled ? renderCustomerMembershipDashboard() + "\n    " : ""}${profileFooter}</div>`)
    .replace("</body>", [
      '  <script src="/assets/js/storefront.js?v=20261112-rendered-spines5" defer></script>',
      '  <script src="/assets/js/open-rules-library.js?v=shared-open-rules6" defer></script>',
      '  <script src="/assets/js/homepage-shelves.js?v=20261201-creator-shelf1" defer></script>',
      '  <script src="/assets/js/member-profile-library.js?v=member-profile-base1" defer></script>',
      '  <script src="/assets/js/guest-product-preview.js?v=20261201-open-rules-examination-global4" defer></script>',
      `  <script src="/assets/js/member-identity-board.js?v=member-identity-board1-tier-badge${canonicalPath === "/admin-profile/" ? "1" : "3"}" defer></script>`,
      ...(hasMembershipDashboard ? [`  <script src="/assets/js/account-profile-editor.js?v=${CUSTOMER_MEMBERSHIP_DASHBOARD_CACHE_BUST}" defer></script>`, `  <script src="/assets/js/customer-membership-dashboard.js?v=${CUSTOMER_MEMBERSHIP_DASHBOARD_CACHE_BUST}" defer></script>`] : []),
      ...(creatorShelfProfile ? [`  <script src="/assets/js/creator-profile-catalog-layout.js?v=${CREATOR_PROFILE_CATALOG_LAYOUT_CACHE_BUST}" defer></script>`, `  <script src="/assets/js/creator-profile-shelf.js?v=${creatorShelfRendererCacheBust}" defer></script>`] : []),
      ...(creatorCatalogRotation ? ['  <script src="/assets/js/creator-profile-catalog-rotation.js?v=creator-catalog-cover-rotation1" defer></script>'] : []),
      "</body>"
    ].join("\n"));
  if (profileAdvertising) {
    memberProfile = memberProfile.replace(
      /styles\.css\?v=[^"\s]+/,
      `styles.css?v=${PROFILE_STOREFRONT_STYLES_CACHE_BUST}`
    );
  }
  if (!memberProfile.includes('data-member-profile-page') || (!dashboardEnabled && canonicalPath !== "/admin-profile/" && !memberProfile.includes('member-profile-footer')) || (dashboardEnabled && !memberProfile.includes('data-customer-membership'))) {
    throw new Error("Member Profile configuration could not be applied to the shared Guest page.");
  }
  return memberProfile.replace(/^[ \t]+$/gm, "");
}

function renderCustomerMembershipDashboard() {
  return `<section class="customer-membership-dashboard" data-customer-membership aria-labelledby="customer-membership-heading">
        <nav class="customer-membership-tabs" aria-label="Dashboard pages" data-dashboard-tabs>
          <a href="/dashboard/?page=membership" data-dashboard-tab="membership" aria-current="page">Membership</a>
        </nav>
        <section class="customer-membership-ledger" id="membership" data-dashboard-workspace="membership">
          <h1 id="customer-membership-heading">Membership</h1>
          <p class="customer-membership-status" data-membership-status role="status" aria-live="polite">Loading your membership information…</p>
          <div class="customer-membership-columns">
            <div class="customer-membership-column">
              <section class="customer-membership-section" id="personal-information" aria-labelledby="personal-information-heading">
                <h2 id="personal-information-heading">Personal Information</h2>
                <div class="customer-membership-avatar"><img data-membership-avatar alt="" hidden><span data-membership-avatar-empty>Profile image not provided.</span></div>
                <dl class="customer-membership-details">
                  <div><dt>Display name</dt><dd data-membership-display-name>Loading…</dd></div>
                  <div><dt>Real name</dt><dd data-membership-real-name>Loading…</dd></div>
                  <div><dt>Email address</dt><dd data-membership-email>Loading…</dd></div>
                  <div><dt>Billing information</dt><dd><a href="#payment-methods" data-membership-billing-summary>Open Payment Methods</a></dd></div>
                </dl>
                <details class="customer-membership-disclosure" id="account-profile-settings" data-account-profile-settings>
                  <summary>Edit personal information</summary>
                  <form class="customer-membership-form" data-membership-profile-form>
                    <label>Real/legal name <input name="legalName" maxlength="160" autocomplete="name"></label>
                    <label>Birthday (optional) <input name="birthday" type="date" autocomplete="bday"></label>
                    <label>Phone (optional) <input name="phone" maxlength="40" autocomplete="tel"></label>
                    <label>Public display name (optional) <input name="displayName" maxlength="80"></label>
                    <label>Profile image URL (optional) <input name="avatarUrl" type="url" inputmode="url"></label>
                    <label class="customer-membership-check"><input name="accountNotices" type="checkbox"> Receive account notices</label>
                    <button type="submit" class="customer-membership-action">Save account information</button>
                  </form>
                  <p class="customer-membership-inline-status" data-profile-save-status role="status" aria-live="polite"></p>
                </details>
              </section>
              <section class="customer-membership-section" id="account-security" aria-labelledby="account-security-heading">
                <h2 id="account-security-heading">Account Security</h2>
                <p>Password changes are not available yet. Email password recovery is currently disabled.</p>
                <p>Session management is not connected yet.</p>
                <button type="button" class="customer-membership-action" data-membership-signout>Sign out</button>
              </section>
              <section class="customer-membership-section" id="payment-methods" aria-labelledby="payment-methods-heading">
                <h2 id="payment-methods-heading">Payment Methods</h2>
                <p data-payment-methods-status>Checking saved Customer payment methods…</p>
                <ul class="customer-membership-payment-list" data-membership-payment-methods></ul>
                <p data-membership-billing-address>Billing address is managed securely with Stripe.</p>
                <div class="customer-membership-actions">
                  <button type="button" class="customer-membership-action" data-payment-method-portal="payment_methods">Add, remove or choose a default payment method</button>
                  <button type="button" class="customer-membership-action" data-payment-method-portal="billing_address">Manage billing address</button>
                </div>
                <p class="customer-membership-inline-status" data-payment-methods-feedback role="status" aria-live="polite"></p>
                <p class="customer-membership-note">Saving a payment method is optional. Purchases can be made without retaining payment information. Card details stay with Stripe.</p>
              </section>
              <section class="customer-membership-section" id="purchase-history" aria-labelledby="purchase-history-heading">
                <h2 id="purchase-history-heading">Purchase History</h2>
                <p>Order history, complete transaction details, and receipts are not connected to the Dashboard yet.</p>
                <a href="#personal-library">View purchased products in Personal Library</a>
              </section>
              <section class="customer-membership-section" id="personal-library" aria-labelledby="personal-library-heading">
                <h2 id="personal-library-heading">Personal Library</h2>
                <p data-membership-library-status>Loading your library…</p>
                <ul data-membership-library></ul>
                <p>Available downloads and product update notices appear with each purchased product.</p>
              </section>
            </div>
            <div class="customer-membership-column">
              <section class="customer-membership-section" id="favorite-creators" aria-labelledby="favorite-creators-heading">
                <h2 id="favorite-creators-heading">Favorite Creators</h2>
                <p>Followed Creators will appear here when following is available.</p>
                <p>Follow and unfollow controls are not connected yet.</p>
              </section>
              <section class="customer-membership-section" id="customer-support" aria-labelledby="customer-support-heading">
                <h2 id="customer-support-heading">Customer Support</h2>
                <p>For delivery or refund requests, follow the support contact route in your order confirmation.</p>
                <a href="/support.html">Read order support information</a>
              </section>
              <section class="customer-membership-section" id="preferences" aria-labelledby="preferences-heading">
                <h2 id="preferences-heading">Preferences</h2>
                <p>Account notices: <span data-membership-notices>Loading…</span></p>
                <p>Accessibility preferences are not available yet.</p>
                <button type="button" class="customer-membership-action" data-open-account-profile>Adjust communication preferences</button>
              </section>
              <section class="customer-membership-section" id="membership-information" aria-labelledby="membership-information-heading">
                <h2 id="membership-information-heading">Membership Information</h2>
                <dl class="customer-membership-details">
                  <div><dt>Membership status</dt><dd data-membership-status-value>Loading…</dd></div>
                  <div><dt>Date joined</dt><dd data-membership-joined>Loading…</dd></div>
                </dl>
                <button type="button" class="customer-membership-action" data-open-account-profile>Manage account information</button>
              </section>
              <section class="customer-membership-section" id="trg-announcements" aria-labelledby="trg-announcements-heading">
                <h2 id="trg-announcements-heading">Tobacco Road Games Announcements</h2>
                <p>Membership announcements and surveys will appear here when available.</p>
                <p>Member opinion requests are not connected yet.</p>
              </section>
            </div>
          </div>
        </section>
        <section class="customer-membership-ledger customer-membership-placeholder" data-dashboard-workspace-placeholder hidden>
          <h1 data-dashboard-placeholder-heading></h1>
          <p data-dashboard-placeholder-copy></p>
        </section>
        ${renderCreatorDashboardWorkspace()}
      </section>`;
}

function buildCreatorDashboardPage() {
  const creatorDashboardTemplate = fs.readFileSync(path.join(ROOT, "templates", "creator-dashboard.html"), "utf8");
  const marker = "<!-- Shared approved Creator furniture is emitted by scripts/build-store.js. -->";
  if (!creatorDashboardTemplate.includes(marker)) throw new Error("Creator Dashboard template is missing its shared-furniture marker.");
  writeFile("creator-dashboard/index.html", creatorDashboardTemplate
    .replace(marker, renderCreatorFurniture())
    .replace(/^[ \t]+$/gm, ""));
}

function renderCreatorDashboardWorkspace() {
  const template = fs.readFileSync(path.join(ROOT, "templates", "creator-dashboard.html"), "utf8");
  const main = template.match(/<main class="store-section" id="creator-dashboard">([\s\S]*?)<\/main>/)?.[1];
  const marker = "<!-- Shared approved Creator furniture is emitted by scripts/build-store.js. -->";
  if (!main || !main.includes(marker)) throw new Error("Creator workspace source is missing its shared-furniture marker.");
  const controls = main.slice(main.indexOf(marker) + marker.length).replace(/^[\r\n\t ]+/, "");
  return `<section class="customer-membership-ledger creator-tools-ledger" data-dashboard-workspace="creator" hidden aria-labelledby="creator-name">\n${controls.trim()}\n        </section>`;
}

function renderCreatorFurniture() {
  return `<section class="creator-dashboard-shop-wall" data-creator-identity-page aria-label="Creator furniture">
          ${renderStorefrontUpperCabinet({
            creatorTitleBoard: true,
            libraryBay: renderGuestLibraryBay({ role: "creator" }),
            identityBay: renderHomepageIdentityBay({ memberIdentity: true }),
            openRulesBay: renderRoleOpenRulesBay("creator")
          })}
        </section>`;
}

function renderGuestLandingShopWallMain(products, options = {}) {
  const eligible = products.filter((product) => ["available-direct", "pay-what-you-want", "free-download"].includes(product.status));
  const newThisWeek = selectNewThisWeek(eligible);
  const bestSellers = [];
  const featuredConfig = HOMEPAGE_MERCHANDISING["featured-creator-wall-heading"] || {};
  const designated = eligible.find(product => homepageProductId(product) === String(featuredConfig.heroProductId));
  const configuredCreator = featuredConfig.creatorSlug === "rv-sawyer" ? null : featuredConfig.creatorSlug;
  const fallbackFeatured = (designated || chooseFeaturedProduct(eligible.filter((product) => !product.authorSlugs?.includes("rv-sawyer"))))?.authorSlugs?.find((slug) => slug !== "rv-sawyer");
  const featuredCreator = configuredCreator || fallbackFeatured;
  const featuredProducts = featuredCreator ? eligible.filter(product => product.authorSlugs?.includes(featuredCreator)) : [];
  const pageId = options.pageId || "top";
  const pageClass = options.pageClass ? ` ${options.pageClass}` : "";
  const pageAttributes = options.pageAttributes || "data-guest-landing data-magical-bookshelf-demo";
  const pageHeading = options.pageHeading || "";
  const includeLowerContent = options.includeLowerContent !== false;

  return `    <main id="${pageId}" class="homepage-shop-wall shelf-storefront guest-landing-page${pageClass}" ${pageAttributes} aria-labelledby="homepage-shop-wall-heading">
      ${pageHeading}
      ${renderStorefrontUpperCabinet(options)}
      ${options.afterCabinetMarkup || ""}
      ${includeLowerContent ? `
      ${renderHomepageBricABracShelf({ postingWall: true })}
      ${renderHomepageAdMarquee()}
      <section class="shop-wall-row shop-wall-row--merchandising" aria-label="Featured shop shelves">
        ${renderHomepageProductBay({ title: "FEATURED CREATOR", id: "featured-creator-wall-heading", products: featuredProducts, heroProductId: featuredConfig.heroProductId, singleShelf: true, bambooIncense: true, wallArt: [{ src: "/assets/white-plume-mountain-framed.png", alt: "Framed White Plume Mountain module cover on the shelf back wall" }, { src: "/assets/dragon-battle-framed-poster.png", alt: "Framed dragon and adventurers illustration on the shelf back wall", placement: "center" }, { src: "/assets/cape-fear-framed-poster.png", alt: "Framed Cape Fear movie poster on the shelf back wall", placement: "right" }], magicalShelfOrder: 5, magicalDirection: "outer-inward" })}
        ${renderHomepageProductBay({ title: "NEW THIS WEEK", id: "new-this-week-wall-heading", products: newThisWeek, singleShelf: true, wallArt: [{ src: "/assets/dungeon-masters-guide-framed-poster.png", alt: "Framed Dungeon Masters Guide poster on the shelf back wall" }, { src: "/assets/the-familiar-framed-poster.png", alt: "Framed The Familiar poster on the shelf back wall", placement: "center" }, { src: "/assets/blackbeard-framed-flag.png", alt: "Framed Blackbeard flag rotated with the skeleton at the top on the shelf back wall", placement: "right" }], magicalShelfOrder: 6, magicalDirection: "outer-inward" })}
        ${renderHomepageBricABracShelf()}
        ${renderHomepageProductBay({ title: "BEST SELLERS", id: "best-sellers-wall-heading", products: bestSellers, liveShelf: "best-sellers", singleShelf: true, wallArt: [{ src: "/assets/michael-jordan-framed-jersey.png", alt: "Framed Michael Jordan North Carolina number 23 jersey on the shelf back wall" }, { src: "/assets/call-of-cthulhu-framed-poster.png", alt: "Framed Call of Cthulhu poster on the shelf back wall", placement: "center" }, { src: "/assets/krispy-kreme-framed-sign.png", alt: "Framed Krispy Kreme Doughnuts sign on the shelf back wall", placement: "right" }], magicalShelfOrder: 7, magicalDirection: "outer-inward" })}
      </section>
      ${renderHomepageNewsChyron()}` : ""}
    </main>`;
}

function renderStorefrontUpperCabinet(options = {}) {
  const creatorTitleBoard = options.creatorTitleBoard === true;
  const mobileCabinet = creatorTitleBoard
    ? "/assets/images/storefront-shelf-dressing/upper-cabinet-creator-mobile.png?v=creator-title-board3"
    : "/assets/images/storefront-shelf-dressing/upper-cabinet-mobile.png?v=20261004-frozen1";
  const tabletCabinet = creatorTitleBoard
    ? "/assets/images/storefront-shelf-dressing/upper-cabinet-creator-tablet.png?v=creator-title-board3"
    : "/assets/images/storefront-shelf-dressing/upper-cabinet-tablet.png?v=20261004-frozen1";
  const desktopCabinet = creatorTitleBoard
    ? "/assets/images/storefront-shelf-dressing/upper-cabinet-creator-desktop.png?v=creator-title-board3"
    : "/assets/images/storefront-shelf-dressing/upper-cabinet-desktop.png?v=20261004-frozen1";
  return `<div class="shop-wall-fixed-cabinet" data-fixed-cabinet>
      <section class="shop-wall-row shop-wall-row--identity" aria-label="Tobacco Road Games shop wall identity and libraries">
        <picture class="shop-wall-cabinet-art" aria-hidden="true">
          <source media="(max-width: 699px)" srcset="${mobileCabinet}">
          <source media="(max-width: 1023px)" srcset="${tabletCabinet}">
          <img src="${desktopCabinet}" alt="" width="2904" height="1179" fetchpriority="high" decoding="async" draggable="false">
        </picture>
        ${options.libraryBay ?? renderGuestLibraryBay()}
        ${options.identityBay ?? renderHomepageIdentityBay()}
        ${options.openRulesBay ?? renderGuestOpenRulesBay()}
        ${renderHomepageShelfFixtures()}
      </section>
      </div>`;
}

function renderGuestLibraryBay({ role = "guest" } = {}) {
  const memberProfile = role === "member-profile" || role === "creator";
  const upperShelfAttributes = memberProfile
    ? "data-member-library-books"
    : 'data-magical-bookshelf data-magical-shelf-order="1" data-magical-direction="left-to-right"';
  const lowerShelfAttributes = memberProfile
    ? "data-member-library-books"
    : 'data-magical-bookshelf data-magical-shelf-order="2" data-magical-direction="left-to-right" aria-hidden="true"';
  return `
        <section class="shop-wall-bay shop-wall-bay--library guest-library-bay${memberProfile ? " creator-dashboard-library-bay" : ""}" aria-labelledby="your-library-heading"${memberProfile ? ' data-member-library-bay' : ""}>
          ${renderShopWallPlaque("YOUR LIBRARY", "your-library-heading")}
          <div class="shop-wall-shelves shop-wall-shelves--library" aria-label="${memberProfile ? "Your personal library shelves" : "Empty Guest personal library shelves"}">
            <div class="shop-wall-shelf-level shop-wall-shelf-level--upper">
              <div class="shop-wall-product-row shop-wall-product-row--library shop-wall-product-row--right guest-library-empty-row" ${upperShelfAttributes}>${memberProfile ? "" : '<p class="guest-library-sign">Your shelves look a little bare.<br>Log in or sign up to make them your own.</p>'}</div>
            </div>
            <div class="shop-wall-shelf-level shop-wall-shelf-level--lower">
              <div class="shop-wall-product-row shop-wall-product-row--library shop-wall-product-row--right guest-library-empty-row" ${lowerShelfAttributes}></div>
            </div>
          </div>
        </section>`;
}

function renderGuestOpenRulesBay() {
  return renderRoleOpenRulesBay("guest");
}

function renderRoleOpenRulesBay(role, { rotateCatalogCovers = false } = {}) {
  const memberProfile = role === "member-profile" || role === "creator";
  const posterMarkup = !memberProfile ? "" : rotateCatalogCovers
    ? '<img class="shop-wall-back-wall-art shop-wall-back-wall-art--right creator-dashboard-open-rules-poster" src="/assets/the-familiar-framed-poster.png" alt="" aria-hidden="true" loading="eager" decoding="async" draggable="false"><img class="shop-wall-back-wall-art shop-wall-back-wall-art--right creator-dashboard-open-rules-poster creator-profile-catalog-cover" src="/assets/the-familiar-framed-poster.png" data-creator-profile-catalog-cover data-catalog-api="/api/catalog" alt="" aria-hidden="true" loading="eager" decoding="async" draggable="false"><span class="creator-dashboard-open-rules-light-overlay" aria-hidden="true"></span>'
    : '<img class="shop-wall-back-wall-art shop-wall-back-wall-art--right creator-dashboard-open-rules-poster" src="/assets/the-familiar-framed-poster.png" alt="Framed The Familiar poster on the Open Rules Library back wall" loading="eager" decoding="async" draggable="false"><span class="creator-dashboard-open-rules-light-overlay" aria-hidden="true"></span>';
  const renderShelf = (startPosition, shelfOrder) => `<div class="shop-wall-product-row shop-wall-product-row--library guest-open-rules-row"${memberProfile ? ' aria-hidden="true"' : ` data-library-start-position="${startPosition}"`}>
                ${memberProfile ? "" : `<div class="bookshelf-grid shop-wall-books guest-open-rules-books" data-magical-bookshelf data-magical-shelf-order="${shelfOrder}" data-magical-direction="right-to-left" style="--shelf-items:18"></div>`}
              </div>`;
  return `
        <section class="shop-wall-bay shop-wall-bay--products${memberProfile ? " creator-dashboard-open-rules-bay" : " guest-open-rules-bay"}" aria-labelledby="open-rules-library-heading">
          <h2 class="shop-wall-heading-hidden" id="open-rules-library-heading">OPEN RULES LIBRARY</h2>
          <div class="shop-wall-shelves" aria-label="OPEN RULES LIBRARY shelves">
            <div class="shop-wall-shelf-level shop-wall-shelf-level--upper">
              ${memberProfile ? '<span class="creator-dashboard-open-rules-light-cover" aria-hidden="true"></span>' : ""}
              ${posterMarkup}
              ${renderShelf(1, 3)}
            </div>
            <div class="shop-wall-shelf-level shop-wall-shelf-level--lower">
              ${renderShelf(19, 4)}
            </div>
          </div>
        </section>`;
}

function renderHomepageShopWallMain(products) {
  const eligible = products.filter((product) => ["available-direct", "pay-what-you-want", "free-download"].includes(product.status));
  const newThisWeek = selectNewThisWeek(eligible);
  const bestSellers = [];
  const pwywFree = eligible.filter((product) => product.priceType === "pay-what-you-want" || product.priceType === "free-download" || Number(product.effectivePriceCents ?? product.priceCents) === 0);
  const featuredConfig = HOMEPAGE_MERCHANDISING["featured-creator-wall-heading"] || {};
  const designated = eligible.find(product => homepageProductId(product) === String(featuredConfig.heroProductId));
  const configuredCreator = featuredConfig.creatorSlug === "rv-sawyer" ? null : featuredConfig.creatorSlug;
  const fallbackFeatured = (designated || chooseFeaturedProduct(eligible.filter((product) => !product.authorSlugs?.includes("rv-sawyer"))))?.authorSlugs?.find((slug) => slug !== "rv-sawyer");
  const featuredCreator = configuredCreator || fallbackFeatured;
  const featuredProducts = featuredCreator ? eligible.filter(product => product.authorSlugs?.includes(featuredCreator)) : [];
  const openRules = eligible.filter(isOpenRulesProduct).slice(0, 8);

  return `    <main id="top" class="homepage-shop-wall shelf-storefront" aria-labelledby="homepage-shop-wall-heading">
      <div class="shop-wall-fixed-cabinet" data-fixed-cabinet>
      <section class="shop-wall-row shop-wall-row--identity" aria-label="Tobacco Road Games shop wall identity and libraries">
        <picture class="shop-wall-cabinet-art" aria-hidden="true">
          <source media="(max-width: 699px)" srcset="/assets/images/storefront-shelf-dressing/upper-cabinet-mobile.png?v=20261004-frozen1">
          <source media="(max-width: 1023px)" srcset="/assets/images/storefront-shelf-dressing/upper-cabinet-tablet.png?v=20261004-frozen1">
          <img src="/assets/images/storefront-shelf-dressing/upper-cabinet-desktop.png?v=20261004-frozen1" alt="" width="2904" height="1179" fetchpriority="high" decoding="async" draggable="false">
        </picture>
        ${renderHomepageLibraryBay()}
        ${renderHomepageIdentityBay()}
        ${renderHomepageProductBay({ title: "OPEN RULES LIBRARY", id: "open-rules-library-heading", products: openRules, hidePlaque: true })}
        ${renderHomepageShelfFixtures()}
      </section>
      </div>
      ${renderHomepageBricABracShelf({ sumo: true })}
      ${renderHomepageAdMarquee()}
      <section class="shop-wall-row shop-wall-row--merchandising" aria-label="Featured shop shelves">
        ${renderHomepageProductBay({ title: "FEATURED CREATOR", id: "featured-creator-wall-heading", products: featuredProducts, heroProductId: featuredConfig.heroProductId, singleShelf: true, bambooIncense: true, wallArt: [{ src: "/assets/white-plume-mountain-framed.png", alt: "Framed White Plume Mountain module cover on the shelf back wall" }, { src: "/assets/dragon-battle-framed-poster.png", alt: "Framed dragon and adventurers illustration on the shelf back wall", placement: "center" }, { src: "/assets/cape-fear-framed-poster.png", alt: "Framed Cape Fear movie poster on the shelf back wall", placement: "right" }] })}
        ${renderHomepageProductBay({ title: "NEW THIS WEEK", id: "new-this-week-wall-heading", products: newThisWeek, singleShelf: true, wallArt: [{ src: "/assets/dungeon-masters-guide-framed-poster.png", alt: "Framed Dungeon Masters Guide poster on the shelf back wall" }, { src: "/assets/the-familiar-framed-poster.png", alt: "Framed The Familiar poster on the shelf back wall", placement: "center" }, { src: "/assets/blackbeard-framed-flag.png", alt: "Framed Blackbeard flag rotated with the skeleton at the top on the shelf back wall", placement: "right" }] })}
        ${renderHomepageBricABracShelf()}
        ${renderHomepageProductBay({ title: "BEST SELLERS", id: "best-sellers-wall-heading", products: bestSellers, liveShelf: "best-sellers", singleShelf: true, wallArt: [{ src: "/assets/michael-jordan-framed-jersey.png", alt: "Framed Michael Jordan North Carolina number 23 jersey on the shelf back wall" }, { src: "/assets/call-of-cthulhu-framed-poster.png", alt: "Framed Call of Cthulhu poster on the shelf back wall", placement: "center" }, { src: "/assets/krispy-kreme-framed-sign.png", alt: "Framed Krispy Kreme Doughnuts sign on the shelf back wall", placement: "right" }] })}
        ${renderHomepageProductBay({ title: "FREE & PWYW", id: "free-pwyw-wall-heading", products: pwywFree, singleShelf: true, wallArt: [{ src: "/assets/justifiers-framed-cover.png", alt: "Framed Justifiers RPG cover on the shelf back wall" }, { src: "/assets/charlie-daniels-framed-art.png", alt: "Framed Charlie Daniels Band artwork on the shelf back wall", placement: "center" }, { src: "/assets/drolla-framed-cover.png", alt: "Framed Drolla Core Rulebook artwork on the shelf back wall", placement: "right" }] })}
      </section>
      ${renderHomepageNewsChyron()}
    </main>`;
}

function renderHomepageBricABracShelf({ sumo = false, postingWall = sumo, previewAds = HOMEPAGE_BB1_AD_PREVIEW, dashboardAdvertising = false } = {}) {
  const postingWallAttributes = postingWall && !sumo ? ' data-creator-plateboard data-interval-seconds="60"' : "";
  const dashboardAdvertisingAttributes = dashboardAdvertising ? ' data-dashboard-advertising hidden' : "";
  const previewMarkup = previewAds.map(ad => `<div class="bb1-ad-territory">
              <article class="bb1-poster bb1-poster--${escapeAttribute(ad.theme)}" data-plateboard-preview="true" data-creator-id="${escapeAttribute(ad.creatorId)}" data-creator-name="${escapeAttribute(ad.creator)}" data-title="${escapeAttribute(ad.title)}" data-tagline="${escapeAttribute(ad.tagline)}" data-secondary-copy="${escapeAttribute(ad.secondaryCopy)}" data-callout="${escapeAttribute(ad.callout)}" data-theme="${escapeAttribute(ad.theme)}" data-artwork="${escapeAttribute(ad.artwork)}" aria-labelledby="bb1-${escapeAttribute(ad.id)}-title">
                <img class="bb1-poster__art" src="${escapeAttribute(ad.artwork)}" alt="" loading="eager" decoding="async" draggable="false">
                <div class="bb1-poster__copy">
                  <p class="bb1-poster__creator">${escapeHtml(ad.creator)}</p>
                  <h3 id="bb1-${escapeAttribute(ad.id)}-title">${escapeHtml(ad.title)}</h3>
                  <p class="bb1-poster__tagline">${escapeHtml(ad.tagline)}</p>
                  <p class="bb1-poster__secondary">${escapeHtml(ad.secondaryCopy)}</p>
                  <p class="bb1-poster__callout">${escapeHtml(ad.callout)}</p>
                </div>
              </article>
            </div>`).join("\n            ");
  const postingWallMarkup = postingWall
    ? `<div class="bb1-posting-wall"${postingWallAttributes} role="group" tabindex="0" aria-label="Creator posters: fictional visual test ads">${previewMarkup ? `\n            ${previewMarkup}\n          ` : ""}</div>`
    : "";
  return `<section class="shop-wall-row shop-wall-row--bric-a-brac" aria-label="Bric-a-Brac display shelf"${dashboardAdvertisingAttributes}>
        <div class="shop-wall-bric-shelf"${sumo ? ' data-curio-shelf="bric-a-brac-1"' : postingWall ? "" : ' aria-hidden="true"'}>
          <div class="shop-wall-bric-shelf__back"${postingWall ? ' data-bb1-posting-wall' : ""}>${postingWallMarkup}</div>${sumo ? '\n          <img class="shop-wall-bric-shelf__sumo" data-curio-id="harimafuji" data-curio-behavior="movable" role="button" tabindex="0" aria-label="Yokozuna Harimafuji" aria-pressed="false" title="Yokozuna Harimafuji" src="/assets/images/storefront-shelf-dressing/sumo-funko-pop.png" alt="" loading="eager" decoding="async" draggable="false">' : ""}
          <div class="shop-wall-bric-shelf__surface"></div>${sumo ? '\n          <span class="shelf-curio-status" data-curio-status role="status" aria-live="polite"></span>' : ""}
        </div>
      </section>`;
}

function renderHomepageNewsChyron(headlines = HOMEPAGE_NEWS_PREVIEW) {
  const renderSequence = (repeat = false) => `<ul class="storefront-news-chiron__sequence"${repeat ? ' data-news-sequence-repeat aria-hidden="true"' : " data-news-sequence"}>
                ${headlines.map(item => `<li class="storefront-news-chiron__item"><span class="storefront-news-chiron__prefix">${escapeHtml(item.label)}</span><span class="storefront-news-chiron__headline">${escapeHtml(item.headline)}</span></li>`).join("\n                ")}
              </ul>`;
  return `<aside class="storefront-news-chiron" id="ttrpg-news-chyron" data-news-chyron data-news-api="/api/news" aria-label="TTRPG News Chyron">
        <div class="storefront-news-chiron__display">
          <div class="storefront-news-chiron__bug">
            <p class="storefront-news-chiron__brand">TTRPG</p>
            <h2 class="storefront-news-chiron__title">NEWS</h2>
            <p class="storefront-news-chiron__edition">LIVE BULLETINS</p>
          </div>
          <div class="storefront-news-chiron__viewport" tabindex="0" role="region" aria-label="TTRPG headline stream">
            <div class="storefront-news-chiron__track">
              ${renderSequence()}
              ${renderSequence(true)}
            </div>
          </div>
        </div>
      </aside>`;
}

function renderHomepageAdMarquee(ads = HOMEPAGE_AD_PREVIEW, { dashboardAdvertising = false } = {}) {
  const renderGroup = (repeat = false) => `<div class="storefront-ad-marquee__group"${repeat ? ' aria-hidden="true"' : ""}>
          ${ads.map(ad => renderHomepageAdItem(ad, repeat ? "-repeat" : "")).join("\n          ")}
        </div>`;
  const dashboardAdvertisingAttributes = dashboardAdvertising ? ' data-dashboard-advertising hidden' : "";
  return `<aside class="storefront-ad-marquee" aria-label="Advertisement marquee"${dashboardAdvertisingAttributes}>
        <div class="storefront-ad-marquee__display">
          <div class="storefront-ad-marquee__viewport">
            <div class="storefront-ad-marquee__track">
              ${renderGroup()}
              ${renderGroup(true)}
            </div>
          </div>
        </div>
      </aside>`;
}

function renderHomepageAdItem(ad, idSuffix = "") {
  const titleId = `homepage-ad-${ad.id}${idSuffix}-title`;
  return `<article class="storefront-ad storefront-ad--${escapeAttribute(ad.theme)}" aria-labelledby="${escapeAttribute(titleId)}">
            ${ad.artwork ? `<img class="storefront-ad__art" src="${escapeAttribute(ad.artwork)}" alt="" loading="eager" decoding="async">` : ""}
            ${ad.logo ? `<img class="storefront-ad__logo" src="${escapeAttribute(ad.logo)}" alt="" loading="eager" decoding="async">` : ""}
            <div class="storefront-ad__copy">
              <p class="storefront-ad__advertiser">${escapeHtml(ad.advertiser)}</p>
              <h3 class="storefront-ad__title" id="${escapeAttribute(titleId)}">${escapeHtml(ad.title)}</h3>
              <p class="storefront-ad__support">${ad.supportingCopy.map(text => `<span>${escapeHtml(text)}</span>`).join(" ")}</p>
            </div>
            ${ad.callout ? `<p class="storefront-ad__callout">${escapeHtml(ad.callout)}</p>` : ""}
          </article>`;
}

function renderHomepageShelfFixtures() {
  return '<span class="shop-wall-shelf-fixtures" aria-hidden="true"><span></span><span></span><span></span></span>';
}

function renderHomepageLibraryBay() {
  const productMockMarkup = renderHomepageProductMock({ modifier: "spine" }, { library: true, alignRight: true });
  return `
        <section class="shop-wall-bay shop-wall-bay--library" aria-labelledby="your-library-heading" data-homepage-library>
          ${renderShopWallPlaque("YOUR LIBRARY", "your-library-heading")}
          <div class="shop-wall-shelves shop-wall-shelves--library" aria-label="Your personal library shelves">
            <div class="shop-wall-shelf-level shop-wall-shelf-level--upper">
              ${productMockMarkup}
            </div>
            <div class="shop-wall-shelf-level shop-wall-shelf-level--lower">
              ${productMockMarkup}
            </div>
          </div>
        </section>`;
}

function renderHomepageIdentityBay({ memberIdentity = false, memberTierBadge = false } = {}) {
  const identityBoard = memberIdentity;
  return `
        <section class="shop-wall-bay shop-wall-bay--identity" aria-labelledby="homepage-shop-wall-heading">
          <div class="shop-wall-identity-space">
            <h1 id="homepage-shop-wall-heading"><span>Tobacco Road</span><span>Games</span></h1>
          </div>${identityBoard ? "" : `<div class="shop-wall-identity-sign" aria-hidden="true">
            <img src="/assets/images/storefront-shelf-dressing/golden-d20-lantern-logo.png?v=20261003-golden-d20-1" alt="" loading="eager" decoding="async">
            <p class="shop-wall-identity-title"><span>Tobacco Road</span><span>Games</span></p>
          </div>`}
          ${identityBoard ? `<div class="creator-dashboard-identity-overlay" aria-label="Member identity">
            <img class="creator-dashboard-trg-emblem" src="/assets/images/storefront-shelf-dressing/golden-d20-lantern-logo.png?v=creator-title-board1" alt="Tobacco Road Games emblem" loading="eager" decoding="async">
            <div id="creator-identity" class="creator-dashboard-creator-identity" data-member-identity-board hidden>
              <img class="creator-dashboard-creator-image" data-member-identity-image alt="" loading="eager" decoding="async" hidden />
              <span class="creator-dashboard-creator-initials" data-member-identity-initials hidden aria-hidden="true"></span>
              <span class="creator-dashboard-creator-name" data-member-identity-name></span>
            </div>
          </div>` : ""}${memberTierBadge ? '\n          <img class="member-tier-badge" data-member-tier-badge width="512" height="512" alt="" hidden>' : ""}
        </section>`;
}

function renderHomepageProductBay({ title, id, products, viewAllHref, singleShelf = false, wallArt = null, productMock = null, bambooIncense = false, heroProductId = null, plaqueHref = "", hidePlaque = false, magicalShelfOrder = null, magicalDirection = "left-to-right", liveShelf = "", creatorProfileShelf = false, creatorProfileBookstops = false }) {
  const visibleProducts = products.slice(0, 5);
  const merchandising = singleShelf && ["featured-creator-wall-heading", "new-this-week-wall-heading", "best-sellers-wall-heading", "free-pwyw-wall-heading"].includes(id);
  const configuredHero = heroProductId ?? (typeof HOMEPAGE_MERCHANDISING !== "undefined" ? HOMEPAGE_MERCHANDISING[id]?.heroProductId : null);
  const libraryBooks = id === "open-rules-library-heading";
  const wallArtItems = wallArt ? (Array.isArray(wallArt) ? wallArt : [wallArt]) : [];
  const wallArtMarkup = wallArtItems.map((art) => `<img class="shop-wall-back-wall-art${["center", "right"].includes(art.placement) ? ` shop-wall-back-wall-art--${art.placement}` : ""}" src="${escapeAttribute(art.src)}" alt="${escapeAttribute(art.alt)}" loading="lazy" decoding="async">`).join("\n              ");
  const shelfMock = productMock || ((singleShelf && wallArtItems.length === 3) || libraryBooks ? { modifier: "spine" } : null);
  const productMockMarkup = shelfMock ? renderHomepageProductMock(shelfMock, { library: libraryBooks }) : "";
  const bambooIncenseMarkup = bambooIncense ? `<figure class="shop-wall-bamboo-incense" aria-hidden="true">
                <img class="shop-wall-bamboo-incense__plant" src="/assets/images/storefront-shelf-dressing/bamboo-incense-planter-niche.png" alt="" loading="eager" decoding="async" draggable="false">
                <svg class="shop-wall-bamboo-incense__smoke" viewBox="0 0 864 1821" preserveAspectRatio="none" aria-hidden="true">
                  <path class="shop-wall-bamboo-incense__wisp shop-wall-bamboo-incense__wisp--left-soft" d="M296 1133 C266 1087 302 1051 277 1013 C255 978 277 941 314 913 C346 889 335 856 309 828"></path>
                  <path class="shop-wall-bamboo-incense__wisp shop-wall-bamboo-incense__wisp--left" d="M296 1133 C274 1094 304 1060 285 1024 C268 992 281 956 312 930 C338 907 330 878 308 849"></path>
                  <path class="shop-wall-bamboo-incense__wisp shop-wall-bamboo-incense__wisp--right-soft" d="M349 1168 C381 1125 345 1091 370 1052 C393 1016 371 977 334 949 C302 925 317 892 347 864"></path>
                  <path class="shop-wall-bamboo-incense__wisp shop-wall-bamboo-incense__wisp--right" d="M349 1168 C371 1130 346 1097 364 1063 C381 1030 369 994 338 968 C311 945 322 915 348 886"></path>
                </svg>
              </figure>` : "";
  const dogwoodBonsaiMarkup = id === "featured-creator-wall-heading" ? '<img class="shop-wall-dogwood-bonsai" src="/assets/images/storefront-shelf-dressing/white-flowering-dogwood-bonsai-sign-height.png" alt="" aria-hidden="true" loading="eager" decoding="async" draggable="false">' : "";
  const puzzleCubeMarkup = id === "best-sellers-wall-heading" ? '<img class="shop-wall-puzzle-cube" src="/assets/images/storefront-shelf-dressing/ornate-puzzle-cube-on-stand.png" alt="Ornate black-and-gold puzzle cube on a display stand" loading="eager" decoding="async" draggable="false">' : "";
  const dragonFigurineMarkup = id === "new-this-week-wall-heading" ? '<img class="shop-wall-dragon-figurine" src="/assets/images/storefront-shelf-dressing/red-gold-dragon-figurine.png" alt="Seated red, black, and gold dragon figurine" loading="eager" decoding="async" draggable="false">' : "";
  const dicePileMarkup = id === "new-this-week-wall-heading" ? '<img class="shop-wall-dice-pile" src="/assets/images/storefront-shelf-dressing/stacked-scattered-six-sided-dice.png" alt="A casually stacked and scattered pile of six-sided dice" loading="eager" decoding="async" draggable="false">' : "";
  const jesusFigurineMarkup = id === "best-sellers-wall-heading" ? '<img class="shop-wall-jesus-figurine" src="/assets/images/storefront-shelf-dressing/jesus-loves-you-figurine.png" alt="Jesus Loves You figurine on an ornate black-and-gold base" tabindex="0" aria-describedby="jesus-figurine-speech" loading="eager" decoding="async" draggable="false">\n              <span class="shop-wall-jesus-speech-bubble" id="jesus-figurine-speech" role="tooltip">Remember, I love you.</span>' : "";
  const shelves = singleShelf
    ? `<div class="shop-wall-shelves shop-wall-shelves--single" aria-label="${escapeAttribute(title)} shelf">
            <div class="shop-wall-shelf-level">
              ${creatorProfileShelf ? `${renderCreatorProfileBookTemplate()}<div class="bookshelf-grid shop-wall-books creator-profile-books" data-creator-profile-shelf-books aria-label="Publicly shelved Creator books"></div>` : ""}
              ${creatorProfileBookstops ? `<span class="creator-profile-bookstop creator-profile-bookstop--outer creator-profile-bookstop--left" aria-hidden="true"></span><span class="creator-profile-bookstop creator-profile-bookstop--inner creator-profile-bookstop--left" aria-hidden="true"></span><span class="creator-profile-bookstop creator-profile-bookstop--inner creator-profile-bookstop--right" aria-hidden="true"></span><span class="creator-profile-bookstop creator-profile-bookstop--outer creator-profile-bookstop--right" aria-hidden="true"></span>` : ""}
              ${wallArtMarkup}
              ${bambooIncenseMarkup}
              ${dogwoodBonsaiMarkup}
              ${merchandising ? renderHomepageMerchandisingBooks(products, configuredHero, { magicalShelfOrder, magicalDirection, liveShelf }) : `${visibleProducts.length ? renderHomepageShelfBooks(visibleProducts) : ""}\n              ${productMockMarkup}`}
              ${jesusFigurineMarkup}
              ${puzzleCubeMarkup}
              ${dicePileMarkup}
              ${dragonFigurineMarkup}
              ${creatorProfileShelf ? "" : renderHomepageShelfFixtures()}
            </div>
          </div>`
    : `<div class="shop-wall-shelves" aria-label="${escapeAttribute(title)} shelves">
            <div class="shop-wall-shelf-level shop-wall-shelf-level--upper">

              ${visibleProducts.length ? renderHomepageShelfBooks(visibleProducts.slice(0, 3)) : ""}
              ${productMockMarkup}
            </div>
            <div class="shop-wall-shelf-level shop-wall-shelf-level--lower">

              ${visibleProducts.length > 3 ? renderHomepageShelfBooks(visibleProducts.slice(3)) : ""}
              ${productMockMarkup}
              ${viewAllHref ? `<a class="shop-wall-view-link" href="${escapeAttribute(viewAllHref)}">View All →</a>` : ""}
            </div>
          </div>`;
  return `
        <section class="shop-wall-bay shop-wall-bay--products" aria-labelledby="${escapeAttribute(id)}">
          ${hidePlaque ? `<h2 class="shop-wall-heading-hidden" id="${escapeAttribute(id)}">${escapeHtml(title)}</h2>` : renderShopWallPlaque(title, id, plaqueHref)}

          ${shelves}
        </section>`;
}

function renderHomepageProductMock(mock, { library = false, alignRight = false } = {}) {
  const rowModifier = (library ? " shop-wall-product-row--library" : "") + (alignRight ? " shop-wall-product-row--right" : "");
  const modifier = mock.modifier ? ` shop-wall-product-mock--${escapeAttribute(mock.modifier)}` : "";
  const bookMarkup = `<figure class="shop-wall-product-mock${modifier}" aria-hidden="true"></figure>`;
  if (library) return `<div class="shop-wall-product-row${rowModifier}">
                <div class="shop-wall-library-books" data-fill-library${alignRight ? " data-personal-library" : ""}>
                  ${bookMarkup}
                </div>
              </div>`;
  return `<div class="shop-wall-product-row${rowModifier}" data-fill-spines data-overhang-spine data-book-count="50">
                ${bookMarkup}
              </div>`;
}

function renderHomepageShelfBooks(products) {
  return `<div class="bookshelf-grid shop-wall-books" style="--shelf-items: ${Math.max(1, products.length)}">${products.map((product) => renderBookshelfBook(product, { withDataset: true, centerExamination: true })).join("")}</div>`;
}

function homepageProductId(product) {
  return String(product.id || product.slug);
}

function selectHomepageShelfBooks(products, heroProductId = null) {
  const seen = new Set();
  const inventory = products.filter(product => {
    if (!["available-direct", "pay-what-you-want", "free-download"].includes(product.status) || product.buyMode === "retired") return false;
    const id = homepageProductId(product);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  const hero = inventory.find(product => homepageProductId(product) === String(heroProductId)) || inventory[0] || null;
  const spines = inventory.filter(product => product !== hero).slice(0, 42);
  return { hero, left: spines.slice(0, 21), right: spines.slice(21, 42) };
}

function renderHomepageMerchandisingBooks(products, heroProductId = null, { magicalShelfOrder = null, magicalDirection = "left-to-right", liveShelf = "" } = {}) {
  const { hero, left, right } = selectHomepageShelfBooks(products, heroProductId);
  const renderSpines = (run, side) => `<div class="shop-wall-spine-run" data-spine-run="${side}" data-spine-slots="21">${Array.from({ length: 21 }, (_, slot) => {
    const product = run[slot];
    if (!product) return `<figure class="shop-wall-stock-spine" data-decorative-stock aria-hidden="true"></figure>`;
    const height = Math.round(bookshelfDimensions(product).height * 188 / 314);
    return `<a class="shop-wall-sale-spine" data-product-card data-slug="${escapeAttribute(product.slug)}" data-product-id="${escapeAttribute(homepageProductId(product))}"${renderHomepagePreviewAttributes(product)} href="${escapeAttribute(product.url)}" aria-label="Open ${escapeAttribute(product.title)} product page" title="${escapeAttribute(product.title)}" style="--merch-book-height:${height}px"><span aria-hidden="true">${escapeHtml(product.title)}</span></a>`;
  }).join("")}</div>`;
  const heroMarkup = hero
    ? `<a class="shop-wall-hero-book" data-product-card data-slug="${escapeAttribute(hero.slug)}" data-product-id="${escapeAttribute(homepageProductId(hero))}"${renderHomepagePreviewAttributes(hero)} href="${escapeAttribute(hero.url)}" aria-label="Open ${escapeAttribute(hero.title)} product page" title="${escapeAttribute(hero.title)}"><img src="${escapeAttribute(hero.assetSet.cover)}" alt="${escapeAttribute(hero.title)} cover" loading="lazy" decoding="async"></a>`
    : `<figure class="shop-wall-hero-book shop-wall-hero-book--stock" data-decorative-stock aria-hidden="true"><div class="shop-wall-stock-cover" aria-hidden="true"><img src="/assets/tobacco-road-games-logo.png" alt="" loading="lazy" decoding="async"></div></figure>`;
  const magicalAttributes = magicalShelfOrder === null ? "" : ` data-magical-bookshelf data-magical-shelf-order="${Number(magicalShelfOrder)}" data-magical-direction="${escapeAttribute(magicalDirection)}"`;
  const liveShelfAttribute = liveShelf ? ` data-live-homepage-shelf="${escapeAttribute(liveShelf)}"` : "";
  return `<div class="shop-wall-product-row shop-wall-product-row--hero" data-overhang-spine data-book-units="50"${magicalAttributes}${liveShelfAttribute}>
                ${renderSpines(left, "left")}
                <div class="shop-wall-hero-bay" data-hero-units="8">${heroMarkup}</div>
                ${renderSpines(right, "right")}
              </div>`;
}

function renderShopWallPlaque(title, id, href = "") {
  const titleMarkup = href
    ? `<a href="${escapeAttribute(href)}">${escapeHtml(title)}</a>`
    : escapeHtml(title);
  return `<div class="shop-wall-plaque"><h2 id="${escapeAttribute(id)}">${titleMarkup}</h2></div>`;
}

function renderOpenRulesLibraryPage(products) {
  const openRules = products
    .filter(isOpenRulesProduct)
    .slice(0, 24);

  return renderLayout({
    pageTitle: `Open Rules Library | ${STORE_TITLE}`,
    description: "Open rules library shelf for public rules references and free tabletop resources at Tobacco Road Games.",
    canonicalPath: "/store/open-rules-library/",
    ogImage: "/assets/tobacco-road-games-logo.png",
    currentNav: "store",
    structuredData: [
      renderBreadcrumbSchema([
        { label: "Store", href: "/store/" },
        { label: "Open Rules Library", href: "/store/open-rules-library/" }
      ]),
      renderWebPageSchema({
        name: "Open Rules Library",
        description: "Open rules library shelf for public rules references and free tabletop resources at Tobacco Road Games.",
        url: `${BASE_URL}/store/open-rules-library/`
      })
    ],
    content: `
      <main id="top" class="open-rules-library-page homepage-shop-wall shelf-storefront" aria-labelledby="open-rules-library-page-heading">
        ${renderBreadcrumbs([
          { label: "Store", href: "/store/" },
          { label: "Open Rules Library" }
        ])}

        <section class="store-section open-rules-library-intro" aria-labelledby="open-rules-library-page-heading">
          <div class="section-heading open-rules-library-intro__heading">
            <p class="section-heading__kicker">Open Rules Library</p>
            <h1 id="open-rules-library-page-heading">Open Rules Library</h1>
            <p>Public rules references and open tabletop resources will live here as the shelf is stocked.</p>
          </div>
        </section>

        <section class="shop-wall-row shop-wall-row--merchandising open-rules-library-wall" aria-label="Open Rules Library shelf">
          ${renderHomepageProductBay({
            title: "OPEN RULES LIBRARY",
            id: "open-rules-library-shelf-heading",
            products: openRules,
            singleShelf: true,
            productMock: { modifier: "spine" }
          })}
        </section>
      </main>
    `
  });
}

function renderAiPolicyPage() {
  return renderLayout({
    pageTitle: `AI Policy | ${SITE_NAME}`,
    description: "Tobacco Road Games marketplace policy on AI and creative tools.",
    canonicalPath: "/ai-policy.html",
    currentNav: "ai-policy",
    content: `
      <main id="top">
        <section class="policy-page" aria-labelledby="ai-policy-heading">
          <div class="policy-notice">
            <header class="policy-notice__header">
              <p class="section-heading__kicker">House Policy</p>
            <h1 id="ai-policy-heading">AI Policy</h1>
              <p class="statement-intro">Tobacco Road Games marketplace policy on AI and creative tools.</p>
            </header>

            <div class="policy-content policy-prose" aria-label="Tobacco Road Games marketplace policy on AI and creative tools">
              <p>Tobacco Road Games does not impose an AI purity test.</p>
              <p>That is not an oversight, a loophole, or a temporary exception. It is a deliberate policy choice.</p>
              <p>A creator does not have to prove that a work was written, illustrated, edited, laid out, coded, or otherwise produced using an approved set of tools. Tobacco Road Games is not interested in policing whether a creator used a pencil, a word processor, stock art, commissioned art, digital painting, procedural tools, generative AI, automation, or something stranger.</p>
              <p>Production method is the creator's business.</p>
              <p>The creator is responsible for what they put on the shelf.</p>
              <p>Tobacco Road Games is not the creator's lawyer, rights-clearance service, copyright investigator, creative director, or ideological referee. Sellers are expected to understand their own obligations, permissions, licenses, risks, and limitations. Tobacco Road Games is not going to build a marketplace around trying to pre-police every seller's creative process or every possible dispute before one exists.</p>
              <p>We are also not going to adopt another platform's standards simply because those standards have become fashionable, common, or loudly defended within the industry.</p>
              <p>The current anti-AI purity culture in tabletop publishing is not our standard.</p>
              <p>Tobacco Road Games exists in part because we reject the idea that a marketplace should decide which creative tools are acceptable before allowing a creator to sell their work.</p>
              <p>We are not interested in purity tests.</p>
              <p>We are interested in whether the marketplace itself is being abused.</p>
              <p>That means Tobacco Road Games may act when there is a concrete marketplace problem such as fraud, malware, deliberately deceptive listings, broken or malicious files, abuse of marketplace systems, or another issue that directly affects customers or the operation of the marketplace.</p>
              <p>That is marketplace operation.</p>
              <p>It is not production-method policing.</p>
              <p>We do not require creators to disclose AI use simply because AI was involved in making a product.</p>
              <p>We do not require an AI confession during seller registration.</p>
              <p>We do not require one in a creator profile.</p>
              <p>We do not require one merely to list a product.</p>
              <p>We do not classify creators into moral categories based on the tools they use.</p>
              <p>A creator is free to discuss their process if they want to. They are free to make claims such as "human-made," "AI-assisted," "hand-drawn," "traditionally illustrated," or anything similar if they choose to make production method part of their marketing.</p>
              <p>They are also free not to make production method part of their marketing at all.</p>
              <p>Customers are equally free to care.</p>
              <p>A buyer may refuse to purchase anything involving generative AI.</p>
              <p>Another buyer may actively seek it out.</p>
              <p>Another may not care in the slightest.</p>
              <p>Tobacco Road Games does not need to settle that argument for them.</p>
              <p>The marketplace provides access.</p>
              <p>The creator decides what to make and how to make it.</p>
              <p>The customer decides whether it is worth buying.</p>
              <p>That principle reaches well beyond AI.</p>
              <p>As RV Sawyer put it:</p>
              <blockquote>
                <p>If someone wants to try selling an RPG supplement encoded in semaphore, smoke signals, Morse code, interpretive dance, or a stack of punched cards, that is their problem to market and the buyer's problem to understand.</p>
              </blockquote>
              <p>That is the philosophy.</p>
              <p>Tobacco Road Games does not need to understand or approve the creator's method.</p>
              <p>Tobacco Road Games does not need to endorse the work.</p>
              <p>Tobacco Road Games does not need to certify that the creator made every good decision available to them.</p>
              <p>Tobacco Road Games does not exist to protect creators from their own choices, or customers from having to exercise judgment.</p>
              <p>The seller puts the work on the shelf.</p>
              <p>The buyer decides whether to take it down.</p>
              <p class="policy-final">Tobacco Road Games provides the marketplace. Creators are responsible for what they sell. Customers are responsible for what they buy.</p>
            </div>
          </div>
        </section>
      </main>`
  });
}

function buildAccountPage() {
  const accountPath = path.join(ROOT, "account.html");
  if (!fs.existsSync(accountPath)) return;
  const html = fs.readFileSync(accountPath, "utf8");
  const navPattern = /\s*<nav class="site-nav" aria-label="Primary"[^>]*>[\s\S]*?<\/nav>\s*(?=<\/header>)/;
  if (!navPattern.test(html)) throw new Error("Account navigation could not be found.");
  const next = html
    .replace(navPattern, `${renderSharedPublicNav("account", "Primary", GUEST_NAV_ITEMS)}\n    `)
    .replace(/progressive-navigation\.js\?v=[^"\s]+/, `progressive-navigation.js?v=${CUSTOMER_NAV_CACHE_BUST}`)
    .replace("Your Tobacco Road Games Account", "Account / My Library")
    .replace("Shared account foundation", "Customer account");
  fs.writeFileSync(accountPath, stripPublicBrandTag(next));
}

function buildStaticPublicPage(relativePath, currentNav) {
  const pagePath = path.join(ROOT, relativePath);
  if (!fs.existsSync(pagePath)) return;
  const html = fs.readFileSync(pagePath, "utf8");
  const navPattern = /\s*<nav class="site-nav" aria-label="Primary">[\s\S]*?<\/nav>\s*(?=<\/header>)/;
  if (!navPattern.test(html)) throw new Error(`${relativePath} navigation could not be found.`);
  const next = html
    .replace(navPattern, `${renderSharedPublicNav(currentNav, "Primary")}\n    `)
    .replace("Published by RV Sawyer, built for tables that still surprise the person running them.", "A marketplace for independent creators, operated by Tobacco Road Games.");
  fs.writeFileSync(pagePath, stripPublicBrandTag(next));
}

function stripPublicBrandTag(html) {
  return html.replace(/\s*<span class="brand__tag">[\s\S]*?<\/span>/g, "");
}

function renderMarketplaceHomepageSections(products, indexes, bundleRules) {
  const newReleases = chooseNewReleases(products).slice(0, 3);
  const featured = sortProducts(products.filter((product) => product.featured), "title").slice(0, 3);
  const sales = sortProducts(products.filter((product) => product.saleActive), "title").slice(0, 3);
  const creators = indexes.authors.slice(0, 3);
  const sections = [
    renderHomepageProductSection("New Releases", "The latest creator releases in the marketplace.", newReleases),
    renderHomepageProductSection("Featured Products", "Products selected through explicit catalog data.", featured),
    renderHomepageProductSection("Current Sales", "Active discounts verified from current catalog pricing.", sales),
    bundleRules.active ? `<section class="latest" aria-labelledby="homepage-bundles"><div class="section-heading"><p class="section-heading__kicker">Bundles</p><h2 id="homepage-bundles">Sales &amp; Bundles</h2><p>Browse the currently available marketplace bundle options.</p></div><div class="available__action"><a class="button button--primary" href="/store/bundles/bundle-what-you-want/">Browse Bundles</a></div></section>` : "",
    creators.length ? `<section class="latest" aria-labelledby="homepage-creators"><div class="section-heading"><p class="section-heading__kicker">Creator Spotlight</p><h2 id="homepage-creators">Meet marketplace creators</h2><p>Active creators shown in neutral alphabetical order.</p></div><div class="browse-card-grid">${creators.map((creator) => `<a class="browse-card" href="${escapeAttribute(creator.url)}"><strong>${escapeHtml(creator.name)}</strong><span>${escapeHtml(creator.shortBio || `${creator.products.length} marketplace titles`)}</span></a>`).join("")}</div></section>` : ""
  ];
  return `<!-- marketplace-home:start -->\n${sections.filter(Boolean).join("\n")}\n<!-- marketplace-home:end -->`;
}

function renderHomepageProductSection(title, description, products) {
  if (!products.length) return "";
  const id = `homepage-${slugify(title)}`;
  return `<section class="latest" id="${id}" aria-labelledby="${id}-heading"><div class="section-heading"><p class="section-heading__kicker">Marketplace</p><h2 id="${id}-heading">${escapeHtml(title)}</h2><p>${escapeHtml(description)}</p></div><div class="browse-card-grid">${products.map((product) => `<a class="browse-card" href="${escapeAttribute(product.url)}"><strong>${escapeHtml(product.title)}</strong><span>By ${escapeHtml(product.authors.join(", "))}</span></a>`).join("")}</div></section>`;
}

function renderFeatureSpotlight(product) {
  const authorByline = renderAuthorByline(product);
  const cartAction = renderDirectActionButton(product, {
    className: "button button--primary"
  });
  return `
    <article class="store-spotlight">
      <div class="store-spotlight__media">
        <img src="${escapeAttribute(product.assetSet.cover)}" alt="${escapeAttribute(product.title)} cover">
      </div>
      <div class="store-spotlight__copy">
        <span class="status-badge status-badge--${escapeAttribute(product.status)}">${escapeHtml(product.statusLabel)}</span>
        <h3>${escapeHtml(product.title)}</h3>
        <p class="product-subtitle">${escapeHtml(product.subtitle)}</p>
        ${authorByline ? `<p class="product-byline">${authorByline}</p>` : ""}
        <p>${escapeHtml(product.shortDescription)}</p>
        <div class="hero__actions">
          ${cartAction || ""}
          <a class="button button--primary" href="${product.url}">Open Product Page</a>
          <a class="button button--secondary" href="/store/catalog/">Open the Catalog</a>
        </div>
      </div>
    </article>
  `;
}

function renderBookshelfSection({ id, kicker, title, description, products, forceOpenRightSlugs = [], compact = false, centerExamination = false, emptyMessage = "" }) {
  if (!products.length) {
    if (!emptyMessage) return "";
    return `
    <section class="store-section" aria-labelledby="${escapeAttribute(id)}">
      <div class="section-heading">
        <p class="section-heading__kicker">${escapeHtml(kicker)}</p>
        <h2 id="${escapeAttribute(id)}">${escapeHtml(title)}</h2>
        <p>${escapeHtml(description)}</p>
      </div>
      <p class="shelf-empty">${escapeHtml(emptyMessage)}</p>
    </section>
  `;
  }

  const forceOpenRightSlugSet = new Set(forceOpenRightSlugs);

  return `
    <section class="store-section" aria-labelledby="${escapeAttribute(id)}">
      <div class="section-heading">
        <p class="section-heading__kicker">${escapeHtml(kicker)}</p>
        <h2 id="${escapeAttribute(id)}">${escapeHtml(title)}</h2>
        <p>${escapeHtml(description)}</p>
      </div>
      <div class="bookshelf-grid${compact ? " bookshelf-grid--compact" : ""}">
        ${products.map((product) => renderBookshelfBook(product, {
          withDataset: true,
          forceOpenRight: forceOpenRightSlugSet.has(product.slug),
          centerExamination
        })).join("")}
      </div>
    </section>
  `;
}

function renderStoreBrowser(products, indexes, options = {}) {
  const {
    browserId = "store-browser",
    showShelf = false,
    includeTitleIndex = false,
    defaultSort = "title",
    countLabel = "titles currently shown",
    shelfHeading = "",
    shelfDescription = "",
    forceOpenRightSlugs = [],
    centerExamination = false,
    gridHeading = "",
    gridDescription = ""
  } = options;
  const initials = includeTitleIndex ? buildTitleIndex(products) : [];
  const forceOpenRightSlugSet = new Set(forceOpenRightSlugs);

  return `
    <div class="store-browser" data-store-browser="${escapeAttribute(browserId)}"${showShelf ? ' data-store-view="shelf" data-store-has-views="true"' : ""}>
      ${renderStoreBrowserControls(indexes, defaultSort)}
      ${showShelf ? `
        <div class="store-browser__view-switcher" role="group" aria-label="Choose a store browser view">
          <button type="button" class="store-browser__view-button" data-store-view-button="shelf" aria-pressed="true">Bookshelf</button>
          <button type="button" class="store-browser__view-button" data-store-view-button="catalog" aria-pressed="false">Catalog</button>
        </div>
      ` : ""}
      <div class="catalog-tools">
        <p class="catalog-count" data-store-count>${products.length} ${escapeHtml(countLabel)}</p>
        ${includeTitleIndex ? `
          <div class="title-index" aria-label="Title index">
            ${initials.map((entry) => `<a class="title-index__link" href="#product-${escapeAttribute(entry.slug)}">${escapeHtml(entry.letter)}</a>`).join("")}
          </div>
        ` : ""}
      </div>
      <div class="initiative-empty" data-store-empty hidden>No titles match the current search and filters.</div>
      ${showShelf ? `
        <section class="store-browser__panel bookshelf-browser" data-store-view-panel="shelf" aria-label="Bookshelf view">
          ${shelfHeading || shelfDescription ? `
            <div class="bookshelf-browser__header">
              ${shelfHeading ? `<h3>${escapeHtml(shelfHeading)}</h3>` : ""}
              ${shelfDescription ? `<p>${escapeHtml(shelfDescription)}</p>` : ""}
            </div>
          ` : ""}
          <div class="bookshelf-stack" data-store-shelf>
            ${renderBookshelfRows(products, (product, shelfIndex) => renderBookshelfBook(product, {
              withDataset: true,
              forceOpenRight: forceOpenRightSlugSet.has(product.slug),
              edgeRight: shelfIndex >= 10,
              centerExamination
            }))}
          </div>
        </section>
      ` : ""}
      <section class="store-browser__panel store-browser__panel--catalog" data-store-view-panel="catalog" aria-label="Catalog view">
        ${gridHeading || gridDescription ? `
          <div class="catalog-browser__header">
            ${gridHeading ? `<h3>${escapeHtml(gridHeading)}</h3>` : ""}
            ${gridDescription ? `<p>${escapeHtml(gridDescription)}</p>` : ""}
          </div>
        ` : ""}
        <div class="product-card-grid" data-store-grid>
          ${products.map((product) => renderProductCard(product, { withDataset: true, includeAnchorId: includeTitleIndex })).join("")}
        </div>
      </section>
    </div>
  `;
}

function renderStoreBrowserControls(indexes, defaultSort = "title") {
  const saleToggle = indexes.hasActiveSales
    ? `
      <label class="catalog-control catalog-control--toggle">
        <span>Sale Filter</span>
        <span class="catalog-toggle">
          <input type="checkbox" data-filter-sale>
          <span>On Sale Only</span>
        </span>
      </label>
    `
    : "";

  return `
    <div class="catalog-controls" data-store-controls>
      <label class="catalog-control">
        <span>Title Search</span>
        <input class="dock-input" type="search" placeholder="Search titles, creators, systems, series, tags" data-filter-search>
      </label>

      <label class="catalog-control">
        <span>Creator</span>
        <select class="dock-input" data-filter-author>
          <option value="">All Creators</option>
          ${indexes.authors.map((author) => `<option value="${escapeAttribute(author.slug)}">${escapeHtml(author.name)}</option>`).join("")}
        </select>
      </label>

      <label class="catalog-control">
        <span>Game System</span>
        <select class="dock-input" data-filter-system>
          <option value="">All Game Systems</option>
          ${indexes.systems.map((system) => `<option value="${escapeAttribute(system.slug)}">${escapeHtml(system.name)}</option>`).join("")}
        </select>
      </label>

      <label class="catalog-control">
        <span>Category / Line</span>
        <select class="dock-input" data-filter-line>
          <option value="">All Categories and Lines</option>
          ${indexes.lines.map((line) => `<option value="${escapeAttribute(line.slug)}">${escapeHtml(line.name)}</option>`).join("")}
        </select>
      </label>

      <label class="catalog-control">
        <span>Series</span>
        <select class="dock-input" data-filter-series>
          <option value="">All Series</option>
          ${indexes.series.map((series) => `<option value="${escapeAttribute(series.slug)}">${escapeHtml(series.name)}</option>`).join("")}
        </select>
      </label>

      <label class="catalog-control">
        <span>Status</span>
        <select class="dock-input" data-filter-status>
          <option value="">All Statuses</option>
          ${indexes.statuses.map((status) => `<option value="${escapeAttribute(status.slug)}">${escapeHtml(status.label)}</option>`).join("")}
        </select>
      </label>

      <label class="catalog-control">
        <span>Format</span>
        <select class="dock-input" data-filter-format>
          <option value="">All Formats</option>
          ${indexes.formats.map((format) => `<option value="${escapeAttribute(format.slug)}">${escapeHtml(format.name)}</option>`).join("")}
        </select>
      </label>

      <label class="catalog-control">
        <span>Price Type</span>
        <select class="dock-input" data-filter-price-type>
          <option value="">All Price Types</option>
          ${indexes.priceTypes.map((entry) => `<option value="${escapeAttribute(entry.slug)}">${escapeHtml(entry.label)}</option>`).join("")}
        </select>
      </label>

      ${renderDiscoveryFilter("Genre", "genre", indexes.genres)}
      <label class="catalog-control"><span>Players</span><input class="dock-input" type="number" min="1" max="100" placeholder="Any group size" data-filter-player-count></label>
      ${renderDiscoveryFilter("GM", "gm-mode", ["required", "optional", "gm-less"])}
      ${renderDiscoveryFilter("Prep", "prep-burden", ["none", "low", "moderate", "high"])}
      ${renderDiscoveryFilter("Play", "play-mode", ["one-shot", "campaign", "either"])}
      ${renderDiscoveryFilter("Complexity", "rules-complexity", ["light", "medium", "heavy"])}
      ${renderDiscoveryFilter("Media", "media-type", ["digital", "physical", "hybrid"])}

      ${saleToggle}

      <label class="catalog-control">
        <span>Sort</span>
        <select class="dock-input" data-filter-sort>
          <option value="title"${defaultSort === "title" ? " selected" : ""}>Title A to Z</option>
          <option value="newest"${defaultSort === "newest" ? " selected" : ""}>Newest</option>
          <option value="updated"${defaultSort === "updated" ? " selected" : ""}>Recently Updated</option>
          <option value="price-low"${defaultSort === "price-low" ? " selected" : ""}>Price Low to High</option>
          <option value="price-high"${defaultSort === "price-high" ? " selected" : ""}>Price High to Low</option>
        </select>
      </label>
    </div>
  `;
}

function renderBookshelfBook(product, options = {}) {
  const { withDataset = false, forceOpenRight = false, edgeRight = false, centerExamination = false, guestPreview = false } = options;
  const dataset = withDataset ? renderProductDatasetAttributes(product) : "";
  const previewAttributes = guestPreview ? renderHomepagePreviewAttributes(product) : "";
  const forceOpenRightAttribute = forceOpenRight ? ' data-bookshelf-force-right="true"' : "";
  const edgeClass = edgeRight ? " bookshelf-book--edge-right" : "";
  const authorName = product.authors.join(", ") || product.publisher;
  const publisherLine = product.publisher && product.publisher !== authorName
    ? `<span class="bookshelf-book__publisher">${escapeHtml(product.publisher)}</span>`
    : "";
  const saleBadge = product.saleActive
    ? `<span class="status-badge status-badge--sale">${escapeHtml(product.saleLabel || "Sale")}</span>`
    : "";
  const examinationMeta = [
    renderCatalogMeta(product),
    product.genre ? humanizeMetadata(product.genre) : "",
    product.mediaType ? humanizeMetadata(product.mediaType) : "",
    product.format.join(" / ")
  ].filter(Boolean).join(" | ");
  const dimensions = bookshelfDimensions(product);

  return `
    <a class="bookshelf-book${edgeClass}" href="${product.url}"${forceOpenRightAttribute} ${dataset}${previewAttributes} data-spine-width="${dimensions.width}" data-spine-source="${dimensions.source}" style="--book-spine-width:${dimensions.width}px;--book-height:${dimensions.height}px" aria-label="Open ${escapeAttribute(product.title)} product page">
      <span class="bookshelf-book__scene">
        <span class="bookshelf-book__spine">
          <span class="bookshelf-book__status">${escapeHtml(product.statusLabel)}</span>
          <span class="bookshelf-book__title">${escapeHtml(product.title)}</span>
          <span class="bookshelf-book__author">${escapeHtml(authorName)}</span>
        </span>
        <span class="bookshelf-book__cover-frame">
          <img class="bookshelf-book__cover" src="${escapeAttribute(product.assetSet.cover)}" alt="${escapeAttribute(product.title)} cover" loading="lazy" decoding="async">
        </span>
        ${centerExamination
          ? `<span class="bookshelf-book__details"><span class="bookshelf-book__badges"><span class="status-badge status-badge--${escapeAttribute(product.status)}">${escapeHtml(product.statusLabel)}</span>${saleBadge}</span><strong>${escapeHtml(product.title)}</strong><span class="bookshelf-book__creator">${escapeHtml(authorName)}</span>${publisherLine}<span class="bookshelf-book__price">${escapeHtml(renderCardPrice(product))}</span><span>${escapeHtml(examinationMeta)}</span><small>${escapeHtml(product.shortDescription)}</small><em>Open product page</em></span>`
          : `<span class="bookshelf-book__details"><strong>${escapeHtml(product.title)}</strong><span>${escapeHtml(authorName)}</span><span>${escapeHtml(renderCardPrice(product))}</span><span>${escapeHtml(renderCatalogMeta(product))}</span><small>${escapeHtml(product.shortDescription)}</small><em>Open product page</em></span>`}
        <span class="bookshelf-book__mobile">
          <span class="bookshelf-book__mobile-media">
            <img class="bookshelf-book__cover" src="${escapeAttribute(product.assetSet.cover)}" alt="">
          </span>
          <span class="bookshelf-book__mobile-copy">
            <span class="status-badge status-badge--${escapeAttribute(product.status)}">${escapeHtml(product.statusLabel)}</span>
            <span class="bookshelf-book__mobile-title">${escapeHtml(product.title)}</span>
            <span class="bookshelf-book__mobile-subtitle">${escapeHtml(product.subtitle)}</span>
            <span class="bookshelf-book__mobile-meta">${escapeHtml(renderCatalogMeta(product))}</span>
          </span>
        </span>
      </span>
    </a>
  `;
}

function renderBookshelfRows(products, renderBook) {
  const shelves = [];
  for (let index = 0; index < products.length; index += 12) {
    const shelfProducts = products.slice(index, index + 12);
    shelves.push(`<div class="bookshelf-grid" style="--shelf-items: ${shelfProducts.length}">${shelfProducts.map(renderBook).join("")}</div>`);
  }
  return shelves.join("");
}

function renderProductCard(product, options = {}) {
  const { withDataset = false, includeAnchorId = false } = options;
  const authorByline = renderAuthorByline(product);
  const searchText = [
    product.title,
    product.subtitle,
    product.authors.join(" "),
    product.gameSystem,
    product.productLine,
    product.series,
    product.tags.join(" "),
    product.statusLabel,
    product.priceTypeLabel
  ].join(" ").toLowerCase();
  const dataset = withDataset ? renderProductDatasetAttributes(product, searchText) : "";
  const cardId = includeAnchorId ? `id="product-${escapeAttribute(product.slug)}"` : "";
  const cartAction = renderDirectActionButton(product, {
    className: "button button--primary product-card__button"
  });

  return `
    <article class="product-card" ${cardId} ${dataset}>
      <div class="product-card__media">
        <img src="${escapeAttribute(product.assetSet.thumb)}" alt="${escapeAttribute(product.title)} thumbnail">
      </div>
      <div class="product-card__body">
        <div class="product-card__topline">
          <span class="status-badge status-badge--${escapeAttribute(product.status)}">${escapeHtml(product.statusLabel)}</span>
          <span class="product-card__price">${escapeHtml(renderCardPrice(product))}</span>
        </div>
        <h3 class="product-card__title">${escapeHtml(product.title)}</h3>
        <p class="product-card__subtitle">${escapeHtml(product.subtitle)}</p>
        ${authorByline ? `<p class="product-card__meta product-card__meta--byline">${authorByline}</p>` : ""}
        <p class="product-card__meta">${escapeHtml(renderCatalogMeta(product))}</p>
        <p class="product-card__meta">${escapeHtml(product.format.join(", ") || "Format TBD")}</p>
        <div class="product-card__actions">
          ${cartAction || ""}
          <a class="button button--secondary product-card__button" href="${product.url}">View Product</a>
        </div>
      </div>
    </article>
  `;
}

function renderBrowseCard(title, note, href) {
  return `
    <a class="browse-card" href="${href}">
      <h3>${escapeHtml(title)}</h3>
      <p>${escapeHtml(note)}</p>
    </a>
  `;
}

function renderStoreSection(id, kicker, title, products) {
  if (!products.length) {
    return "";
  }

  return `
    <section class="store-section" aria-labelledby="${id}">
      <div class="section-heading">
        <p class="section-heading__kicker">${escapeHtml(kicker)}</p>
        <h2 id="${id}">${escapeHtml(title)}</h2>
      </div>
      <div class="product-card-grid">
        ${products.map((product) => renderProductCard(product)).join("")}
      </div>
    </section>
  `;
}

function renderBrowseSection(title, entries, hrefBuilder) {
  if (!entries.length) {
    return "";
  }

  return `
    <section class="store-section" aria-labelledby="${slugify(title)}-heading">
      <div class="section-heading">
        <p class="section-heading__kicker">Browse</p>
        <h2 id="${slugify(title)}-heading">${escapeHtml(title)}</h2>
      </div>
      <div class="browse-card-grid">
        ${entries.map((entry) => renderBrowseCard(entry.name, `${entry.products.length} title${entry.products.length === 1 ? "" : "s"}`, hrefBuilder(entry))).join("")}
      </div>
    </section>
  `;
}

function renderAuthorsIndexPage(authors) {
  return renderPublicLayout({
    pageTitle: "Creators | Tobacco Road Games",
    description: "Meet the creators publishing tabletop games, tools, adventures, and workshop material through Tobacco Road Games.",
    canonicalPath: "/authors.html",
    currentNav: "authors",
    extraScripts: ["/assets/js/creator-reputation.js", "/assets/js/discovery-labels.js"],
    structuredData: renderBreadcrumbSchema([
      { label: "Home", href: "/" },
      { label: "Authors", href: "/authors.html" }
    ]),
    content: `
      <main id="top">
        ${renderBreadcrumbs([
          { label: "Home", href: "/" },
          { label: "Creators" }
        ])}
        <section class="store-section" aria-labelledby="authors-heading">
          <div class="section-heading">
            <p class="section-heading__kicker">Creators</p>
            <h1 id="authors-heading">Meet the people behind the work.</h1>
            <p>Explore creators publishing through the Tobacco Road Games marketplace.</p>
          </div>
          <div class="author-card-grid">
            ${authors.map((author) => renderAuthorCard(author)).join("")}
          </div>
        </section>
      </main>
    `
  });
}

function renderAuthorProfilePage(author) {
  return renderPublicLayout({
    pageTitle: `${author.name} | Tobacco Road Games`,
    description: author.shortBio || `Meet ${author.name} at Tobacco Road Games.`,
    canonicalPath: author.url,
    currentNav: "authors",
    extraScripts: ["/assets/js/creator-reputation.js", "/assets/js/discovery-labels.js", `/assets/js/creator-profile-catalog-layout.js?v=${CREATOR_PROFILE_SHELF_CACHE_BUST}`, `/assets/js/creator-profile-shelf.js?v=${CREATOR_PROFILE_RENDERER_CACHE_BUST}`],
    extraStyles: [`/assets/css/creator-profile-shelf.css?v=${CREATOR_PROFILE_SHELF_CACHE_BUST}`],
    structuredData: [
      renderBreadcrumbSchema([
        { label: "Home", href: "/" },
        { label: "Creators", href: "/authors.html" },
        { label: author.name, href: author.url }
      ]),
      renderPersonSchema(author)
    ],
    content: `
      <main id="top">
        ${renderBreadcrumbs([
          { label: "Home", href: "/" },
          { label: "Creators", href: "/authors.html" },
          { label: author.name }
        ])}

        <section class="author-hero store-section" aria-labelledby="${escapeAttribute(author.slug)}-heading">
          <div class="author-hero__copy">
            <p class="section-heading__kicker">Creator</p>
            <h1 id="${escapeAttribute(author.slug)}-heading">${escapeHtml(author.name)}</h1>
            <div class="creator-reputation creator-reputation--profile" data-creator-reputation="${escapeAttribute(author.slug)}" data-reputation-view="profile" aria-live="polite"><p class="creator-rating">Creator reputation loading…</p></div>
            ${author.title ? `<p class="product-subtitle">${escapeHtml(author.title)}</p>` : ""}
            ${author.shortBio ? `<p class="hero__lead">${escapeHtml(author.shortBio)}</p>` : ""}
            ${author.links.length ? `<div class="author-link-list">${author.links.map(renderAuthorLink).join("")}</div>` : ""}
          </div>
          <aside class="author-hero__aside">
            <article class="note-card">
              <p class="note-card__label">Bookshelf and catalog</p>
              <h2>Books for the table.</h2>
              <p>Browse titles on the shelf or explore the full public catalog below.</p>
            </article>
            <article class="note-card">
              <p class="note-card__label">Workshop Notes</p>
              <h2>${author.blogPosts.length} published note${author.blogPosts.length === 1 ? "" : "s"}</h2>
              <p>Short field notes, essays, and workshop updates live here without pretending to be a full portal.</p>
            </article>
          </aside>
        </section>

        <section class="store-section" aria-labelledby="author-products-heading">
          <div class="section-heading">
            <p class="section-heading__kicker">Products</p>
            <h2 id="author-products-heading">Creator Bookstore</h2>
          </div>
          ${renderCreatorPublicBookshelf(author.slug)}
          ${renderPublicCreatorCatalog(author.slug)}
          ${renderCreatorProfileCatalogDesk()}
          <section class="creator-profile-public-info" data-public-creator-info aria-labelledby="author-bio-heading">
            <div class="section-heading"><p class="section-heading__kicker">Biography</p><h2 id="author-bio-heading">About <span data-creator-info-name>${escapeHtml(author.name)}</span></h2></div>
            <div class="creator-profile-public-info__identity">${author.profileImage || author.logo ? `<img data-creator-info-image src="${escapeAttribute(author.profileImage || author.logo)}" alt="${escapeAttribute(author.name)} profile image">` : `<img data-creator-info-image hidden>`}</div>
            <p data-creator-info-bio>${escapeHtml(author.longBio || author.shortBio || "")}</p><blockquote data-creator-info-message hidden></blockquote>
          </section>
        </section>

        <section class="store-section" aria-labelledby="author-posts-heading">
          <div class="section-heading">
            <p class="section-heading__kicker">News and Notes</p>
            <h2 id="author-posts-heading">Creator News and Workshop Posts</h2>
          </div>
          ${author.blogPosts.length ? `
            <div class="author-post-grid">
              ${author.blogPosts.map((post) => renderAuthorPost(post)).join("")}
            </div>
          ` : `
            <div class="about__panel">
              <p>Workshop notes will appear here when they are ready to be shared publicly.</p>
            </div>
          `}
        </section>

        <section class="store-section author-discussions" id="author-discussions" aria-labelledby="author-discussions-heading" data-author-discussions data-author-slug="${escapeAttribute(author.slug)}">
          <div class="section-heading">
            <p class="section-heading__kicker">Conversation</p>
            <h2 id="author-discussions-heading">Messages for ${escapeHtml(author.name)}</h2>
            <p>Start a public discussion or read the author’s responses. A valid email address and discussion notifications are required to participate; email addresses are never shown publicly.</p>
          </div>
          <form class="discussion-form" data-discussion-form>
            <div class="discussion-form__fields">
              <label>Display name<input class="dock-input" name="displayName" maxlength="60" autocomplete="name" required></label>
              <label>Email address<input class="dock-input" name="email" type="email" maxlength="254" autocomplete="email" required></label>
            </div>
            <label>Subject<input class="dock-input" name="subject" maxlength="120" required></label>
            <label>Message<textarea class="dock-input" name="message" rows="6" maxlength="4000" required></textarea></label>
            <label class="discussion-consent"><input name="notificationsAccepted" type="checkbox" required> I agree to receive required email notifications about this discussion. My message will not be recorded without this agreement.</label>
            <button class="button button--primary" type="submit">Verify Email and Post</button>
            <p class="discussion-status" data-discussion-status role="status" aria-live="polite"></p>
          </form>
          <div class="discussion-list" data-discussion-list><p>Loading discussions…</p></div>
        </section>
        <script src="/assets/js/storefront.js?v=${CACHE_BUST}" defer></script>
        <script src="/assets/js/author-discussions.js?v=${CACHE_BUST}" defer></script>
      </main>
    `
  });
}

function renderPublicLayout({
  pageTitle,
  description,
  canonicalPath,
  currentNav,
  structuredData,
  extraScripts = [],
  extraStyles = [],
  content
}) {
  const canonicalUrl = `${BASE_URL}${canonicalPath}`;
  const structuredDataBlocks = Array.isArray(structuredData)
    ? structuredData.filter(Boolean)
    : structuredData
      ? [structuredData]
      : [];

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(pageTitle)}</title>
  <meta name="description" content="${escapeAttribute(description)}">
  <link rel="canonical" href="${escapeAttribute(canonicalUrl)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${escapeAttribute(SITE_NAME)}">
  <meta property="og:title" content="${escapeAttribute(pageTitle)}">
  <meta property="og:description" content="${escapeAttribute(description)}">
  <meta property="og:url" content="${escapeAttribute(canonicalUrl)}">
  <meta property="og:image" content="${BASE_URL}/assets/logo.png">
  <meta name="theme-color" content="#120c08">
  <link rel="icon" type="image/png" href="/assets/logo.png?v=${CACHE_BUST}">
  <link rel="stylesheet" href="/styles.css?v=${CACHE_BUST}">
  ${extraStyles.map((href) => `<link rel="stylesheet" href="${escapeAttribute(href)}">`).join("\n  ")}
  ${structuredDataBlocks.map((block) => `<script type="application/ld+json">${block}</script>`).join("\n  ")}
  ${extraScripts.map((src) => `<script src="${escapeAttribute(src)}" defer></script>`).join("\n  ")}
</head>
<body class="view-section">
  <div class="page-shell">
    <header class="site-header">
      <a class="brand" href="/" aria-label="Tobacco Road Games home">
        <img class="brand__logo" src="/assets/logo.png?v=${CACHE_BUST}" alt="Tobacco Road Games logo">
        <div class="brand__copy">
          <span class="brand__name">Tobacco Road Games</span>
        </div>
      </a>

      ${renderPublicNav(currentNav)}
    </header>

    ${content}

    <footer class="site-footer">
      <a class="footer-mark" href="/ad-depot.html" title="Ad depot" aria-label="Ad depot">
        <img src="/assets/logo.png?v=${CACHE_BUST}" alt="">
      </a>
      <p>&copy; 2026 Tobacco Road Games.</p>
      <p>A marketplace for independent creators, operated by Tobacco Road Games.</p>
    </footer>
  </div>
</body>
</html>`.replace(/[ \t]+$/gm, "");
}

function renderAliasPage({
  pageTitle,
  description,
  canonicalPath,
  currentNav,
  targetPath,
  kicker,
  title,
  body
}) {
  return renderLayout({
    pageTitle,
    description,
    canonicalPath,
    ogImage: "/assets/logo.png",
    currentNav,
    content: `
      <main id="top">
        ${renderBreadcrumbs([
          { label: "Store", href: "/store/" },
          { label: title }
        ])}
        <section class="store-section" aria-labelledby="${slugify(title)}-heading">
          <div class="section-heading">
            <p class="section-heading__kicker">${escapeHtml(kicker)}</p>
            <h1 id="${slugify(title)}-heading">${escapeHtml(title)}</h1>
            <p>${escapeHtml(body)}</p>
          </div>
          <div class="hero__actions">
            <a class="button button--primary" href="${escapeAttribute(targetPath)}">Open Public Author Page</a>
            <a class="button button--secondary" href="/store/catalog/">Back to Catalog</a>
          </div>
        </section>
      </main>
    `
  });
}

function renderPublicNav(currentNav) {
  return renderSharedPublicNav(currentNav, "Primary");
}

function bookshelfDimensions(product) {
  const hash = [...String(product.slug || product.title || "book")].reduce((value, character) => ((value * 33) ^ character.charCodeAt(0)) >>> 0, 5381);
  const pageCount = Number(product.pageCount);
  const hasPageCount = Number.isFinite(pageCount) && pageCount > 0;
  const pageSignal = hasPageCount ? Math.log1p(Math.min(pageCount, 600)) / Math.log1p(600) : 0.48;
  const variation = ((hash % 1000) / 999 - 0.5) * (hasPageCount ? 5 : 10);
  const width = Math.round(Math.max(46, Math.min(78, 46 + pageSignal * 31 + variation)) * 10) / 10;
  const heightSignal = hasPageCount ? Math.min(18, Math.log1p(pageCount) * 3.2) : 9;
  const height = Math.round(Math.max(270, Math.min(332, 286 + heightSignal + (hash % 19) - 9)));
  return { width, height, source: hasPageCount ? "page-count" : "catalog-fallback" };
}

function renderCreatorProducts(creator) {
  if (!creator.products.length) {
    return `<div class="about__panel"><p>Public catalog titles will appear here as they are added to the marketplace.</p></div>`;
  }
  const products = sortProducts(creator.products, "title");
  if (creator.profileTemplate === "bookshelf") {
    return `<div class="bookshelf-stack author-product-bookshelf" data-creator-template="bookshelf">${renderBookshelfRows(products, (product, shelfIndex) => renderBookshelfBook(product, { edgeRight: shelfIndex >= 10 }))}</div>`;
  }
  return `<div class="product-card-grid" data-creator-template="catalog">${products.map((product) => renderProductCard(product)).join("")}</div>`;
}

function renderCreatorDirectoryAlias() {
  return renderAliasPage({
    pageTitle: "Creators | Tobacco Road Games",
    description: "Browse active creators publishing through Tobacco Road Games.",
    canonicalPath: "/authors.html",
    currentNav: "creators",
    targetPath: "/authors.html",
    kicker: "Creators",
    title: "The creator directory has moved.",
    body: "Continue to the public Tobacco Road Games creator directory. This alias prepares the marketplace for permanent creator URLs without breaking existing links."
  });
}

function renderCreatorProfileAlias(creator) {
  return renderAliasPage({
    pageTitle: `${creator.name} | Tobacco Road Games`,
    description: creator.shortBio || `Creator profile for ${creator.name}.`,
    canonicalPath: creator.url,
    currentNav: "creators",
    targetPath: creator.url,
    kicker: "Creator",
    title: creator.name,
    body: "Continue to this creator's established profile. The /creators/ address is a compatibility alias while public URLs transition safely."
  });
}

function renderSharedPublicNav(currentNav, ariaLabel, navItems = PUBLIC_NAV_ITEMS, progressiveNavigation = navItems === HOMEPAGE_NAV_ITEMS || navItems === GUEST_NAV_ITEMS) {
  const normalizedCurrent = ["authors", "author"].includes(currentNav)
    ? "creators"
    : ["store", "catalog", "sales", "product", "collection"].includes(currentNav)
      ? "explore"
      : currentNav;
  const progressiveAttribute = progressiveNavigation ? " data-progressive-navigation" : "";
  return `
    <nav class="site-nav" aria-label="${escapeAttribute(ariaLabel)}"${progressiveAttribute}>
      ${navItems.map((item) => `<a href="${item.href}"${normalizedCurrent === item.key ? ' aria-current="page"' : ""}>${item.label}</a>`).join("")}
    </nav>`;
}

function renderAuthorCard(author) {
  return `
    <article class="author-card">
      ${author.profileImage ? `<img class="author-card__image" src="${escapeAttribute(author.profileImage)}" alt="${escapeAttribute(author.name)} profile image">` : ""}
      <p class="note-card__label">Creator</p>
      <h2>${escapeHtml(author.name)}</h2>
      <div class="creator-reputation creator-reputation--directory" data-creator-reputation="${escapeAttribute(author.slug)}" data-reputation-view="directory" aria-live="polite"><p class="creator-rating">Creator reputation loading…</p></div>
      ${author.title ? `<p class="author-card__tagline">${escapeHtml(author.title)}</p>` : ""}
      ${author.shortBio ? `<p class="author-card__bio">${escapeHtml(author.shortBio)}</p>` : ""}
      <div class="author-card__meta">
        <span>${author.products.length} title${author.products.length === 1 ? "" : "s"}</span>
        <span>${author.blogPosts.length} note${author.blogPosts.length === 1 ? "" : "s"}</span>
      </div>
      <div class="hero__actions">
        <a class="button button--secondary" href="${author.url}">Open Profile</a>
      </div>
    </article>
  `;
}

function renderAuthorPost(post) {
  return `
    <article class="author-post" id="post-${escapeAttribute(post.slug)}">
      <p class="note-card__label">Workshop Note</p>
      <h3>${escapeHtml(post.title)}</h3>
      ${post.date ? `<p class="author-post__date">${escapeHtml(formatDateLabel(post.date))}</p>` : ""}
      ${post.excerpt ? `<p class="author-post__excerpt">${escapeHtml(post.excerpt)}</p>` : ""}
      ${post.body.length ? `
        <div class="author-post__body">
          ${post.body.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("")}
        </div>
      ` : ""}
      ${post.link ? `<div class="hero__actions"><a class="button button--secondary" href="${escapeAttribute(post.link)}">Read More</a></div>` : ""}
    </article>
  `;
}

function renderAuthorLink(link) {
  return `<a class="author-link-pill" href="${escapeAttribute(link.url)}">${escapeHtml(link.label)}</a>`;
}

function renderAuthorByline(product) {
  if (!product.authorLinks.length) {
    return "";
  }

  return `By ${product.authorLinks.map((author) => `<a class="author-link" href="${escapeAttribute(author.url)}">${escapeHtml(author.name)}</a>`).join(", ")}`;
}

function renderPreviewSection(product) {
  const previewFeature = product.assetSet.previewFeature;
  const previews = product.assetSet.previewImages.filter((preview) => preview !== previewFeature);
  const teaser = product.assetSet.teaserVideo;
  const sample = product.assetSet.previewPdf;
  const previewNotice = product.assetSet.previewNotice;

  if (!previewFeature && !previews.length && !teaser && !sample && !previewNotice) {
    return "";
  }

  return `
    <section class="store-section" aria-labelledby="preview-heading">
      <div class="section-heading">
        <p class="section-heading__kicker">Preview</p>
        <h2 id="preview-heading">Preview</h2>
      </div>
      <div class="preview-panel">
        ${previewFeature ? `
          <figure class="preview-feature">
            <img src="${escapeAttribute(previewFeature)}" alt="${escapeAttribute(product.title)} preview image">
          </figure>
        ` : ""}
        ${previewNotice ? `
          <article class="note-card preview-note">
            <p class="note-card__label">Preview Image</p>
            <p>${escapeHtml(previewNotice)}</p>
          </article>
        ` : ""}
        ${teaser ? `
          <div class="preview-video">
            <video controls preload="metadata" playsinline>
              <source src="${escapeAttribute(teaser)}" type="video/mp4">
              Your browser does not support embedded video.
            </video>
          </div>
        ` : ""}
        ${previews.length ? `
          <div class="preview-grid">
            ${previews.map((preview, index) => `
              <figure class="preview-figure">
                <img src="${escapeAttribute(preview)}" alt="${escapeAttribute(product.title)} preview page ${index + 1}">
              </figure>
            `).join("")}
          </div>
        ` : ""}
        ${sample ? `
          <div class="hero__actions">
            <a class="button button--secondary" href="${escapeAttribute(sample)}" target="_blank" rel="noopener noreferrer">Open Preview PDF</a>
          </div>
        ` : ""}
      </div>
    </section>
  `;
}

function renderBuyUi(product) {
  const active = isBuyModeActive(product.buyMode);
  const supportLink = `<a class="inline-link" href="${SUPPORT_URL}">Questions about an order? Contact Tobacco Road Games.</a>`;

  if (isFreeDownloadReady(product)) {
    return {
      primary: renderFreeDownloadButton(product, { className: "button button--primary" }),
      afterPurchase: `
        <article class="note-card">
          <p class="note-card__label">Free Download</p>
          <p>This PDF is delivered through a short-lived private download link. The permanent product file remains private.</p>
          <p>${supportLink}</p>
        </article>
      `,
      active: true
    };
  }

  if (isCartReady(product)) {
    return {
      primary: renderCartActionButton(product, {
        className: "button button--primary"
      }),
      afterPurchase: `
        <article class="note-card">
          <p class="note-card__label">Cart Notice</p>
          <p>This title can be saved to your Tobacco Road Games cart in this browser. Final product availability and pricing will be verified during checkout.</p>
          <p>${supportLink}</p>
        </article>
      `,
      active: true
    };
  }

  if (product.buyMode === "fixed-price" && product.buyUrl) {
    return {
      primary: `<a class="button button--primary" data-store-purchase href="${escapeAttribute(product.buyUrl)}" target="_blank" rel="noopener noreferrer">Buy Now</a>`,
      afterPurchase: `
        <article class="note-card">
          <p class="note-card__label">After Purchase</p>
          <p>Digital orders are currently fulfilled by email after payment confirmation. You will receive the listed files or download link at the email address associated with your order.</p>
          <p>${supportLink}</p>
        </article>
      `,
      active
    };
  }

  if (product.buyMode === "manual-invoice" && product.buyUrl) {
    return {
      primary: `<a class="button button--primary" data-store-purchase href="${escapeAttribute(product.buyUrl)}" target="_blank" rel="noopener noreferrer">Order Direct</a>`,
      afterPurchase: `
        <article class="note-card">
          <p class="note-card__label">After Purchase</p>
          <p>Digital orders are currently fulfilled by email after payment confirmation. You will receive the listed files or download link at the email address associated with your order.</p>
          <p>${escapeHtml(product.fulfillmentNote || "Manual fulfillment details will be confirmed when the order is received.")}</p>
          <p>${supportLink}</p>
        </article>
      `,
      active
    };
  }

  if (product.buyMode === "free-download" && product.buyUrl) {
    return {
      primary: renderFreeDownloadButton(product),
      afterPurchase: `
        <article class="note-card">
          <p class="note-card__label">After Purchase</p>
          <p>Your download should begin immediately from the product page or linked file. Version and update information remain listed here for future reference.</p>
          <p>${supportLink}</p>
        </article>
      `,
      active
    };
  }

  if (product.buyMode === "pay-what-you-want" && product.buyUrl) {
    const guidance = renderPayWhatYouWantGuidance(product);
    return {
      primary: `<a class="button button--primary" data-store-purchase href="${escapeAttribute(product.buyUrl)}" target="_blank" rel="noopener noreferrer">Pay What You Want</a>`,
      afterPurchase: `
        <article class="note-card">
          <p class="note-card__label">After Purchase</p>
          <p>Digital orders are currently fulfilled by email after payment confirmation. You will receive the listed files or download link at the email address associated with your order.</p>
          ${guidance ? `<p>${escapeHtml(guidance)}</p>` : ""}
          <p>${supportLink}</p>
        </article>
      `,
      active
    };
  }

  return {
    primary: `<span class="button button--secondary button--pending" aria-disabled="true">${escapeHtml(product.statusLabel)}</span>`,
    afterPurchase: "",
    active
  };
}

function renderIdentityItem(label, value) {
  return `
    <div class="identity-strip__item">
      <dt>${escapeHtml(label)}</dt>
      <dd>${escapeHtml(value)}</dd>
    </div>
  `;
}

function renderBreadcrumbs(items) {
  return `
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      ${items.map((item, index) => {
        const content = item.href
          ? `<a href="${item.href}">${escapeHtml(item.label)}</a>`
          : `<span aria-current="page">${escapeHtml(item.label)}</span>`;
        return `${content}${index < items.length - 1 ? '<span class="breadcrumbs__sep">/</span>' : ""}`;
      }).join("")}
    </nav>
  `;
}

function renderWebPageSchema({ name, description, url }) {
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebPage",
    name,
    description,
    url
  });
}

function renderBreadcrumbSchema(items) {
  const list = items.map((item, index) => ({
    "@type": "ListItem",
    position: index + 1,
    name: item.label,
    item: item.href ? `${BASE_URL}${item.href}` : undefined
  })).map((entry) => {
    if (!entry.item) {
      delete entry.item;
    }
    return entry;
  });

  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: list
  });
}

function renderProductSchema(product) {
  const imageList = [
    product.assetSet.cover,
    product.assetSet.previewFeature,
    ...product.assetSet.previewImages
  ].filter(Boolean).filter((sitePath, index, list) => list.indexOf(sitePath) === index).map((sitePath) => `${BASE_URL}${sitePath}`);

  const schema = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: product.shortDescription,
    image: imageList,
    brand: {
      "@type": "Brand",
      name: product.publisher
    },
    author: product.authorLinks.map((author) => ({
      "@type": "Person",
      name: author.name,
      url: `${BASE_URL}${author.url}`
    })),
    sku: product.slug,
    category: product.series || product.productLine || product.gameSystem,
    url: `${BASE_URL}${product.url}`
  };

  if (product.effectivePriceCents !== null && product.currency && product.buyUrl && isBuyModeActive(product.buyMode)) {
    schema.offers = {
      "@type": "Offer",
      price: centsToDecimal(product.effectivePriceCents),
      priceCurrency: product.currency,
      availability: product.status === "available-direct" ? "https://schema.org/InStock" : "https://schema.org/PreOrder",
      url: product.buyUrl
    };
  }

  return JSON.stringify(schema);
}

function renderStoreSitemap(products, indexes, bundleRules) {
  const urls = [
    "/store/",
    "/store/catalog/",
    "/store/open-rules-library/",
    "/store/cart/",
    ...products.map((product) => product.url),
    ...indexes.systems.map((system) => `/store/systems/${system.slug}/`),
    ...indexes.lines.map((line) => `/store/lines/${line.slug}/`),
    ...indexes.series.map((series) => `/store/series/${series.slug}/`),
    ...indexes.statuses.map((status) => `/store/status/${status.slug}/`)
  ];

  if (bundleRules.active) {
    urls.push("/store/bundles/bundle-what-you-want/");
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `  <url><loc>${BASE_URL}${url}</loc></url>`).join("\n")}
</urlset>`;
}

function renderRootSitemap(authors) {
  const urls = [
    "/",
    "/authors.html",
    ...authors.map((author) => author.url),
    "/support.html",
    "/store/",
    "/store/cart/"
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `  <url><loc>${BASE_URL}${url}</loc></url>`).join("\n")}
</urlset>`;
}

function resolveRelatedProducts(product, products) {
  const explicit = product.relatedProducts
    .map((slug) => products.find((candidate) => candidate.slug === slug))
    .filter(Boolean);

  if (explicit.length) {
    return explicit.slice(0, 3);
  }

  const sameSeries = product.seriesSlug
    ? products
      .filter((candidate) => candidate.slug !== product.slug)
      .filter((candidate) => candidate.seriesSlug === product.seriesSlug)
    : [];

  if (sameSeries.length) {
    return sameSeries.slice(0, 3);
  }

  return products
    .filter((candidate) => candidate.slug !== product.slug)
    .filter((candidate) =>
      candidate.gameSystemSlug === product.gameSystemSlug ||
      candidate.productLineSlug === product.productLineSlug
    )
    .slice(0, 3);
}

function chooseFeaturedProduct(products) {
  return chooseFeaturedProducts(products)[0]
    || products.find((product) => product.status === "available-direct")
    || products.find((product) => product.status === "preview-available")
    || sortProducts(products, "updated")[0]
    || null;
}

function chooseFeaturedProducts(products) {
  return sortProducts(products.filter((product) => product.featured), "title");
}

function chooseNewReleases(products) {
  return sortProducts(products, "newest").slice(0, 3);
}

function sortProducts(products, mode) {
  const list = [...products];

  if (mode === "newest") {
    return list.sort((a, b) => (b.releaseStamp || b.updatedStamp) - (a.releaseStamp || a.updatedStamp));
  }

  if (mode === "updated") {
    return list.sort((a, b) => b.updatedStamp - a.updatedStamp);
  }

  if (mode === "price-low") {
    return list.sort((a, b) => comparePriceCents(a.effectivePriceCents ?? a.priceCents, b.effectivePriceCents ?? b.priceCents));
  }

  if (mode === "price-high") {
    return list.sort((a, b) => comparePriceCents(b.effectivePriceCents ?? b.priceCents, a.effectivePriceCents ?? a.priceCents));
  }

  return list.sort((a, b) => a.title.localeCompare(b.title));
}

function buildTitleIndex(products) {
  const seen = new Set();
  const entries = [];
  for (const product of products) {
    const letter = product.title.charAt(0).toUpperCase();
    if (!seen.has(letter)) {
      seen.add(letter);
      entries.push({ letter, slug: product.slug });
    }
  }
  return entries;
}

function resolveProductAssets(product) {
  const canUseProductStorage = isCatalogBrowsable(product);
  const usable = (sitePath) => sitePath
    && (canUseProductStorage || !isR2BackedProductAssetPath(sitePath))
    && sitePathExists(sitePath);
  const pickUsable = (...pathsToTry) => pathsToTry.find(usable) || "";
  const coverSource = pickUsable(product.coverImage, product.frontCoverImage, product.thumbnailImage);
  const thumbSource = pickUsable(product.thumbnailImage, product.coverImage, product.frontCoverImage, coverSource);
  const previewImages = product.previewImages.filter(usable);
  const previewFeature = pickUsable(product.previewImage, previewImages[0]);
  const previewPdf = usable(product.previewPdf) ? product.previewPdf : "";
  const teaserVideo = usable(product.teaserVideo) ? product.teaserVideo : "";
  const coverAudit = !coverSource
    ? (product.coverImage ? `coverImage missing file ${product.coverImage}` : "coverImage field missing")
    : "";
  const previewAudit = buildPreviewAudit(product, previewFeature, previewImages, previewPdf, teaserVideo);
  const previewNotice = buildPreviewNotice(product, previewFeature, previewImages, previewPdf, teaserVideo);

  return {
    cover: coverSource || "/assets/logo.png",
    backCover: pickUsable(product.backCoverImage),
    spine: pickUsable(product.spineImage),
    thumb: thumbSource || coverSource || "/assets/logo.png",
    previewFeature: previewFeature || "",
    previewImages,
    previewPdf,
    teaserVideo,
    coverAudit,
    previewAudit,
    previewNotice
  };
}

function pickExistingPath(...pathsToTry) {
  for (const sitePath of pathsToTry) {
    if (sitePath && sitePathExists(sitePath)) {
      return sitePath;
    }
  }
  return "";
}

function sitePathExists(sitePath) {
  if (!sitePath) {
    return false;
  }
  if (isR2BackedProductAssetPath(sitePath)) {
    return true;
  }
  const localPath = path.join(ROOT, sitePath.replace(/^\/+/, ""));
  return fs.existsSync(localPath);
}

function isR2BackedProductAssetPath(sitePath) {
  return /^\/product-assets\/[a-z0-9-]+\/(?:cover|preview)\.webp$/i.test(sitePath);
}

function buildPreviewAudit(product, previewFeature, previewImages, previewPdf, teaserVideo) {
  if (product.previewImage && !sitePathExists(product.previewImage)) {
    return `previewImage missing file ${product.previewImage}`;
  }
  return "";
}

function buildPreviewNotice(product, previewFeature, previewImages, previewPdf, teaserVideo) {
  if (product.previewImage && !sitePathExists(product.previewImage)) {
    return previewImages.length
      ? "The dedicated back-cover preview image is still missing, so this page is showing the first available sample image instead."
      : "The dedicated back-cover preview image has not been added yet.";
  }
  return "";
}

function collectAssetWarnings(products) {
  return products.flatMap((product) => {
    const warnings = [];
    if (product.assetSet.coverAudit) {
      warnings.push(`${product.slug}: ${product.assetSet.coverAudit}`);
    }
    if (product.assetSet.previewAudit) {
      warnings.push(`${product.slug}: ${product.assetSet.previewAudit}`);
    }
    return warnings;
  });
}

function parseDate(value) {
  if (!value) {
    return 0;
  }
  const stamp = Date.parse(value);
  return Number.isNaN(stamp) ? 0 : stamp;
}

function formatPrice(product) {
  const displayPriceCents = product.effectivePriceCents ?? product.priceCents;
  if (displayPriceCents !== null) {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: product.currency || "USD"
    }).format(centsToDecimal(displayPriceCents));
  }

  if (product.price) {
    return product.price;
  }

  return "";
}

function renderCardPrice(product) {
  if (!isCatalogBrowsable(product)) {
    return product.statusLabel;
  }
  if (product.buyMode === "pay-what-you-want") {
    return "Pay What You Want";
  }
  if (product.buyMode === "free-download") {
    return "Free Download";
  }
  if (product.effectivePriceCents !== null || product.priceCents !== null) {
    return formatPrice(product);
  }
  return product.statusLabel;
}

function renderDisplayPrice(product) {
  if (!isCatalogBrowsable(product)) {
    return product.statusLabel;
  }
  if (product.buyMode === "pay-what-you-want") {
    const minimum = product.minimumPriceCents !== null ? `Minimum ${formatCents(product.minimumPriceCents, product.currency)}` : "";
    const suggested = product.suggestedPriceCents !== null ? `Suggested ${formatCents(product.suggestedPriceCents, product.currency)}` : "";
    return [product.statusLabel, minimum, suggested].filter(Boolean).join(" | ");
  }

  if (product.buyMode === "free-download") {
    return "Free Download";
  }

  if (product.effectivePriceCents !== null || product.priceCents !== null) {
    return formatPrice(product);
  }

  return product.statusLabel;
}

function renderDeliveryLabel(product) {
  if (product.buyMode === "free-download") {
    return "Direct download from the product page";
  }
  if (isCartReady(product)) {
    return "Email delivery after payment confirmation";
  }
  if (isBuyModeActive(product.buyMode)) {
    return "Email delivery after payment confirmation";
  }
  if (product.buyMode === "preview-only") {
    return "Preview only";
  }
  return "Not yet available for direct purchase";
}

function renderProductLineValue(product) {
  return product.productLine || "Not assigned";
}

function renderSeriesValue(product) {
  return product.series || "";
}

function renderCatalogMeta(product) {
  return [
    product.gameSystem,
    product.productLine,
    product.series && product.series !== product.productLine ? product.series : ""
  ].filter(Boolean).join(" | ") || product.gameSystem;
}

function renderDiscoveryFilter(label, attribute, values) {
  return `<label class="catalog-control"><span>${escapeHtml(label)}</span><select class="dock-input" data-filter-${attribute}><option value="">Any ${escapeHtml(label)}</option>${values.map((value) => `<option value="${value}">${escapeHtml(humanizeMetadata(value))}</option>`).join("")}</select></label>`;
}

function renderMarketplaceIdentityItems(product) {
  const players = product.playerCountMin && product.playerCountMax
    ? (product.playerCountMin === product.playerCountMax ? String(product.playerCountMin) : `${product.playerCountMin}–${product.playerCountMax}`) : "";
  return [
    players && renderIdentityItem("Players", players),
    product.genre && renderIdentityItem("Genre", humanizeMetadata(product.genre)),
    product.gmMode && renderIdentityItem("GM", humanizeMetadata(product.gmMode)),
    product.prepBurden && renderIdentityItem("Prep", humanizeMetadata(product.prepBurden)),
    product.playMode && renderIdentityItem("Play", humanizeMetadata(product.playMode)),
    product.rulesComplexity && renderIdentityItem("Complexity", humanizeMetadata(product.rulesComplexity)),
    product.mediaType && renderIdentityItem("Media", humanizeMetadata(product.mediaType))
  ].filter(Boolean).map((item) => item.trimEnd());
}

function humanizeMetadata(value) { return String(value || "").replace("gm-less", "GMless").replace("one-shot", "One-shot").replace(/-/g, " ").replace(/^./, (letter) => letter.toUpperCase()); }

function renderProductDatasetAttributes(product, searchText) {
  const resolvedSearchText = (searchText || [
    product.title,
    product.subtitle,
    product.authors.join(" "),
    product.gameSystem,
    product.productLine,
    product.series,
    product.tags.join(" "),
    product.statusLabel,
    product.priceTypeLabel
  ].join(" ")).toLowerCase();

  return [
    `data-product-card="true"`,
    `data-slug="${escapeAttribute(product.slug)}"`,
    `data-title="${escapeAttribute(product.title.toLowerCase())}"`,
    `data-author="${escapeAttribute(product.authorSlugs.join("|"))}"`,
    `data-system="${escapeAttribute(product.gameSystemSlug)}"`,
    `data-line="${escapeAttribute(product.productLineSlug)}"`,
    `data-series="${escapeAttribute(product.seriesSlug)}"`,
    `data-status="${escapeAttribute(product.status)}"`,
    `data-format="${escapeAttribute(product.format.map(slugify).join("|"))}"`,
    `data-price-type="${escapeAttribute(slugify(product.priceTypeLabel))}"`,
    `data-price-cents="${escapeAttribute(String(product.effectivePriceCents ?? product.priceCents ?? -1))}"`,
    `data-release="${escapeAttribute(String(product.releaseStamp))}"`,
    `data-updated="${escapeAttribute(String(product.updatedStamp))}"`,
    `data-sale-active="${product.saleActive ? "true" : "false"}"`,
    `data-genre="${escapeAttribute(product.genre || "")}"`,
    `data-player-count-min="${escapeAttribute(String(product.playerCountMin || ""))}"`,
    `data-player-count-max="${escapeAttribute(String(product.playerCountMax || ""))}"`,
    `data-gm-mode="${escapeAttribute(product.gmMode || "")}"`,
    `data-prep-burden="${escapeAttribute(product.prepBurden || "")}"`,
    `data-play-mode="${escapeAttribute(product.playMode || "")}"`,
    `data-rules-complexity="${escapeAttribute(product.rulesComplexity || "")}"`,
    `data-media-type="${escapeAttribute(product.mediaType || "")}"`,
    `data-search="${escapeAttribute(resolvedSearchText)}"`
  ].join(" ");
}

function renderFileListSummary(product) {
  if (!isCatalogBrowsable(product)) {
    return "No files are currently offered from this historical catalog record.";
  }
  if (product.buyMode === "preview-only") {
    const plannedFormat = product.format.length ? product.format.join(", ") : "digital file";
    return `No downloadable file is included on this preview page. Planned release format: ${plannedFormat}.`;
  }
  if (product.fileList.length) {
    return product.fileList.join(", ");
  }
  if (product.format.length) {
    return `Files will be listed with the final ${product.format.join(", ")} release.`;
  }
  return "File list will be posted with the final release.";
}

function renderPurchaseSummary(product) {
  if (!isCatalogBrowsable(product)) {
    return `${product.title} is retained as a historical catalog record and is not currently available for purchase.`;
  }
  if (product.buyMode === "preview-only") {
    return `${product.title} is currently presented as a preview page with artwork, product details, and preview assets only.`;
  }
  if (product.buyMode === "coming-soon") {
    return `${product.title} is listed here with current format, status, and update information while direct ordering is being prepared.`;
  }
  return `You are buying ${product.title} in the listed digital format${product.pageCount ? `, currently ${product.pageCount} pages` : ""}, for personal tabletop use.`;
}

function renderCartPage(products) {
  const cartCatalog = products
    .filter((product) => isCartReady(product))
    .map((product) => ({
      cover: product.assetSet.thumb || product.assetSet.cover,
      currency: product.currency,
      priceCents: resolveEstimatedCartPriceCents(product),
      priceDisplay: formatCents(resolveEstimatedCartPriceCents(product), product.currency),
      pricingModel: product.pricingModel || (product.status === "pay-what-you-want" ? "pwyw" : "fixed"),
      suggestedPriceCents: product.suggestedPriceCents,
      minimumPriceCents: product.minimumPriceCents,
      slug: product.slug,
      title: product.title,
      url: product.url
    }));
  const cartCatalogJson = escapeInlineJson(JSON.stringify(cartCatalog));

  return renderLayout({
    pageTitle: `Cart | ${STORE_TITLE}`,
    description: "Review the Tobacco Road Games browser cart before checkout is enabled.",
    canonicalPath: "/store/cart/",
    currentNav: "cart",
    extraScripts: ["/assets/js/creator-balance-checkout.js?v=20260907-identity-repair"],
    structuredData: renderWebPageSchema({
      name: `${STORE_TITLE} Cart`,
      description: "Review the Tobacco Road Games browser cart before checkout is enabled.",
      url: `${BASE_URL}/store/cart/`
    }),
    content: `
      <main id="top">
        ${renderBreadcrumbs([{ label: "Store", href: "/store/" }, { label: "Cart" }])}

        <section class="store-section" aria-labelledby="cart-heading">
          <div class="section-heading">
            <p class="section-heading__kicker">Cart</p>
            <h1 id="cart-heading">Your Tobacco Road Games cart.</h1>
            <p>Items saved here stay in this browser while you keep browsing. Final product availability and pricing will be verified during checkout.</p>
          </div>
          <div class="cart-layout" data-cart-page>
            <section class="cart-panel">
              <div class="initiative-empty" data-cart-empty>Your cart is empty. Add a product from the store to see it here.</div>
              <p class="cart-summary__status" data-cart-status aria-live="polite">Add a cart-ready product to load a verified quote.</p>
              <div class="cart-item-list" data-cart-items></div>
              <div class="cart-unavailable" data-cart-unavailable hidden></div>
            </section>
            <aside class="note-card cart-summary">
              <p class="note-card__label" data-cart-total-label>Estimated Total</p>
              <p class="cart-summary__total" data-cart-total>$0.00</p>
              <p class="cart-summary__copy" data-cart-note>Final product availability and pricing will be verified during checkout.</p>
              <form class="cart-checkout-form" data-cart-checkout-form novalidate>
                <label class="cart-checkout-form__field">
                  <span>Email</span>
                  <input type="email" name="email" autocomplete="email" inputmode="email" data-cart-email>
                </label>
                <label class="cart-checkout-form__field">
                  <span>Confirm Email</span>
                  <input type="email" name="emailConfirmation" autocomplete="email" inputmode="email" data-cart-email-confirmation>
                </label>
                <div data-cart-email-verification><button type="button" class="button button--secondary" data-cart-email-send>Send Verification Code</button><label class="cart-checkout-form__field"><span>Verification Code</span><input inputmode="numeric" autocomplete="one-time-code" maxlength="6" data-cart-email-code></label><button type="button" class="button button--secondary" data-cart-email-verify>Verify Email</button></div>
                <p class="cart-summary__copy">Every acquisition requires a verified email. An account is optional. Paid checkout opens securely on a Stripe-hosted page.</p>
                <p class="cart-checkout-form__feedback" data-cart-checkout-feedback aria-live="polite"></p>
                <button type="submit" class="button button--primary cart-summary__button" data-cart-checkout-submit disabled aria-disabled="true">Continue to Secure Checkout</button>
                <section class="creator-balance-checkout" data-creator-payment-identity hidden>
                  <label>
                    Creator identity for Creator Balance
                    <select data-creator-payment-identity-select></select>
                  </label>
                </section>
                <section class="creator-balance-checkout" data-creator-balance hidden>
                  <p class="note-card__label">Creator Balance</p>
                  <p data-creator-balance-status>Checking eligibility…</p>
                  <button type="button" class="button button--secondary cart-summary__button" data-creator-balance-submit disabled>Pay Entire Total with Creator Balance</button>
                  <p class="cart-checkout-form__feedback" data-creator-balance-feedback aria-live="polite"></p>
                </section>
              </form>
              <button type="button" class="button button--secondary cart-summary__button" data-cart-retry hidden>Retry Verified Quote</button>
              <button type="button" class="button button--secondary cart-summary__button" data-cart-clear>Clear Cart (Development)</button>
            </aside>
          </div>
        </section>
        <script id="trg-cart-catalog" type="application/json">${cartCatalogJson}</script>
      </main>
    `
  });
}

function renderFactCard(title, body) {
  return `
    <article class="note-card">
      <p class="note-card__label">${escapeHtml(title)}</p>
      <p>${escapeHtml(body)}</p>
    </article>
  `;
}

function renderDigitalPurchasePromise() {
  return `
    <article class="note-card">
      <p class="note-card__label">Digital Purchase Promise</p>
      <p>When you buy a digital title directly from Tobacco Road Games, you are buying access to the listed files for personal use at your table. If a file is updated, the product page will show the current version and update date.</p>
    </article>
  `;
}

function renderSupportCard() {
  return `
    <article class="note-card">
      <p class="note-card__label">Order Support</p>
      <p>If something goes wrong with delivery, contact Tobacco Road Games for help.</p>
      <p><a class="inline-link" href="${SUPPORT_URL}">Questions about an order? Contact Tobacco Road Games.</a></p>
    </article>
  `;
}

function renderRelatedProducts(products) {
  if (!products.length) {
    return `
      <div class="about__panel">
        <p>More related titles will appear here as the catalog grows.</p>
      </div>
    `;
  }

  return `
    <div class="product-card-grid">
      ${products.map((product) => renderProductCard(product)).join("")}
    </div>
  `;
}

function renderPayWhatYouWantGuidance(product) {
  const pieces = [];
  if (product.minimumPriceCents !== null) {
    pieces.push(`Minimum price ${formatCents(product.minimumPriceCents, product.currency)}`);
  }
  if (product.suggestedPriceCents !== null) {
    pieces.push(`Suggested price ${formatCents(product.suggestedPriceCents, product.currency)}`);
  }
  return pieces.join(". ");
}

function filterByStatus(products, status) {
  return products.filter((product) => product.status === status);
}

function collectIndex(map, slug, name, product, nameField = "name") {
  if (!slug || !name) {
    return;
  }
  if (!map.has(slug)) {
    map.set(slug, { slug, [nameField]: name, name, products: [] });
  }
  map.get(slug).products.push(product);
}

function resolvePriceType(product) {
  if (product.pricingModel === "pwyw" || product.status === "pay-what-you-want") {
    return "pay-what-you-want";
  }
  if (product.buyMode && PRICE_TYPE_LABELS[product.buyMode]) {
    return product.buyMode;
  }
  if (product.priceCents !== null) {
    return "fixed-price";
  }
  return product.status;
}

function isBuyModeActive(buyMode) {
  return ["cart", "fixed-price", "free-download", "pay-what-you-want", "manual-invoice"].includes(buyMode);
}

function isOpenRulesProduct(product) {
  return product?.openRulesEligible === true;
}

function selectNewThisWeek(products, nowMs = Date.now()) {
  const newestAllowed = Number(nowMs);
  const oldestAllowed = newestAllowed - (7 * 86400000);
  return sortProducts(products.filter((product) => {
    const released = Number(product?.releaseStamp || parseDate(product?.releaseDate || ""));
    return Number.isFinite(released) && released >= oldestAllowed && released <= newestAllowed;
  }), "newest");
}

function renderHomepagePreviewAttributes(product) {
  const creator = product.authors?.join(", ") || product.publisher || "Tobacco Road Games";
  const payload = JSON.stringify({
    slug: String(product.slug || ""),
    title: String(product.title || ""),
    creator,
    priceLabel: renderCardPrice(product),
    description: String(product.shortDescription || "Product details available on the full product page."),
    cover: String(product.assetSet?.cover || "/assets/tobacco-road-games-logo.png"),
    fullUrl: String(product.url || `/store/products/${product.slug}/`)
  });
  return ` data-guest-product-preview="${escapeAttribute(payload)}"`;
}

function isCatalogBrowsable(product) {
  return product.buyMode !== "retired"
    && product.status !== "retired"
    && product.status !== "legacy-not-for-sale";
}

function isCartReady(product) {
  if (product.buyMode !== "cart") return false;
  if (product.status === "pay-what-you-want" || product.pricingModel === "pwyw") {
    const suggested = product.suggestedPriceCents ?? product.priceCents;
    const minimum = product.minimumPriceCents ?? 0;
    return Number.isInteger(suggested) && suggested >= 0
      && Number.isInteger(minimum) && minimum >= 0
      && suggested >= minimum;
  }
  return product.status === "available-direct"
    && Number.isInteger(product.effectivePriceCents ?? product.priceCents)
    && (product.effectivePriceCents ?? product.priceCents) > 0;
}

function isFreeDownloadReady(product) {
  return product.status === "available-direct"
    && Number.isInteger(product.priceCents)
    && product.priceCents === 0;
}

function resolveEstimatedCartPriceCents(product) {
  if (product.pricingModel === "pwyw" || product.status === "pay-what-you-want") {
    return product.suggestedPriceCents ?? product.priceCents ?? product.minimumPriceCents ?? 0;
  }
  return product.effectivePriceCents ?? product.priceCents;
}

function inferBuyMode(product) {
  if (product.status === "available-direct" && product.buyUrl) {
    return "fixed-price";
  }
  if (product.status === "free-download") {
    return "free-download";
  }
  if (product.status === "pay-what-you-want") {
    return "pay-what-you-want";
  }
  if (product.status === "preview-available") {
    return "preview-only";
  }
  if (product.status === "retired" || product.status === "legacy-not-for-sale") {
    return "retired";
  }
  return "coming-soon";
}

function normalizeBuyMode(value) {
  if (!value) {
    return "coming-soon";
  }
  return LEGACY_BUY_MODE_MAP[value] || value;
}

function renderCartActionButton(product, options = {}) {
  if (!isCartReady(product)) {
    return "";
  }

  const className = options.className || "button button--primary";
  const pwyw = product.pricingModel === "pwyw" || product.status === "pay-what-you-want";
  if (pwyw) {
    const suggested = product.suggestedPriceCents ?? product.priceCents ?? 0;
    const minimum = product.minimumPriceCents ?? 0;
    const inputId = `pwyw-${product.slug}`;
    return `<div class="pwyw-purchase" data-pwyw-purchase="${escapeAttribute(product.slug)}">
      <label for="${escapeAttribute(inputId)}">Pay What You Want</label>
      <span>Suggested ${escapeHtml(formatCents(suggested, product.currency))}${minimum > 0 ? `; minimum ${escapeHtml(formatCents(minimum, product.currency))}` : "; $0 allowed"}</span>
      <input id="${escapeAttribute(inputId)}" class="dock-input" type="number" inputmode="decimal" min="${escapeAttribute((minimum / 100).toFixed(2))}" step="0.01" value="${escapeAttribute((suggested / 100).toFixed(2))}" data-pwyw-amount-for="${escapeAttribute(product.slug)}">
      <button type="button" class="${escapeAttribute(className)}" data-cart-add="${escapeAttribute(product.slug)}" data-pwyw-suggested-cents="${escapeAttribute(String(suggested))}" data-pwyw-minimum-cents="${escapeAttribute(String(minimum))}">Add Selected Amount</button>
    </div>`;
  }
  return `<button type="button" class="${escapeAttribute(className)}" data-cart-add="${escapeAttribute(product.slug)}">Add to Cart</button>`;
}

function renderFreeDownloadButton(product, options = {}) {
  if (!isFreeDownloadReady(product)) return "";
  const className = options.className || "button button--primary";
  return `<button type="button" class="${escapeAttribute(className)}" data-cart-add="${escapeAttribute(product.slug)}">Download Free PDF</button>`;
}

function renderDirectActionButton(product, options = {}) {
  return renderFreeDownloadButton(product, options) || renderCartActionButton(product, options);
}

function isBundleEligible(product, bundleRules) {
  if (!bundleRules.active && !product.allowSeasonalBundle) {
    return false;
  }
  if (!product.bundleEligible || product.excludeFromBundles) {
    return false;
  }
  if (!product.allowSeasonalBundle) {
    return false;
  }
  if (bundleRules.excludedStatuses.includes(product.status)) {
    return false;
  }
  if (product.priceCents === null) {
    return false;
  }
  return product.priceCents >= bundleRules.minimumEligiblePriceCents;
}

function comparePriceCents(left, right) {
  const leftValue = left === null ? Number.POSITIVE_INFINITY : left;
  const rightValue = right === null ? Number.POSITIVE_INFINITY : right;
  return leftValue - rightValue;
}

function formatCents(cents, currency = "USD") {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency
  }).format(centsToDecimal(cents));
}

function escapeInlineJson(value) {
  return String(value || "")
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

function centsToDecimal(cents) {
  return Number(cents) / 100;
}

function normalizeCents(centsValue, priceValue) {
  if (Number.isInteger(centsValue)) {
    return centsValue;
  }
  if (typeof centsValue === "string" && centsValue.trim() !== "") {
    const asInt = Number.parseInt(centsValue, 10);
    if (!Number.isNaN(asInt)) {
      return asInt;
    }
  }
  if (typeof priceValue === "string" && priceValue.trim() !== "") {
    const asNumber = Number(priceValue);
    if (!Number.isNaN(asNumber)) {
      return Math.round(asNumber * 100);
    }
  }
  return null;
}

function normalizeInteger(value, fallback) {
  if (Number.isInteger(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number.parseInt(value, 10);
    if (!Number.isNaN(parsed)) {
      return parsed;
    }
  }
  return fallback;
}

function ensureArray(value) {
  if (Array.isArray(value)) {
    return value;
  }
  if (value === undefined || value === null || value === "") {
    return [];
  }
  return [value];
}

function sortByName(list, field = "name") {
  return [...list].sort((a, b) => a[field].localeCompare(b[field]));
}

function requireFresh(modulePath) {
  delete require.cache[require.resolve(modulePath)];
  return require(modulePath);
}

function resolveProductAuthorSlugs(product) {
  const explicit = ensureArray(product.authorSlugs).map((value) => slugify(value)).filter(Boolean);
  if (explicit.length) {
    return explicit;
  }
  return ensureArray(product.authors).map((author) => slugify(author)).filter(Boolean);
}

function resolveProductAuthorNames(product, authorSlugs, authorLookup) {
  if (authorSlugs.length) {
    const resolved = authorSlugs.map((slug) => authorLookup.get(slug)?.name).filter(Boolean);
    if (resolved.length === authorSlugs.length) {
      return resolved;
    }
  }
  return ensureArray(product.authors);
}

function renderPersonSchema(author) {
  const schema = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: author.name,
    description: author.shortBio || author.longBio,
    url: `${BASE_URL}${author.url}`
  };

  if (author.title) {
    schema.jobTitle = author.title;
  }

  return JSON.stringify(schema);
}

function formatDateLabel(value) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-").map((part) => Number(part));
    return new Intl.DateTimeFormat("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric"
    }).format(new Date(year, month - 1, day));
  }

  const stamp = parseDate(value);
  if (!stamp) {
    return value;
  }

  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric"
  }).format(stamp);
}

function slugify(value) {
  return String(value)
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeAttribute(value) {
  return escapeHtml(value);
}

function writeFile(relativePath, contents) {
  const filePath = path.join(ROOT, relativePath);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, contents);
}

function writeHomepageProductCatalog(products) {
  const entries = [...products]
    .map((product) => ({
      slug: String(product.slug || ""),
      title: String(product.title || ""),
      creator: product.authors.join(", ") || product.publisher || "Tobacco Road Games",
      priceLabel: renderCardPrice(product),
      description: String(product.shortDescription || "Product details available on the full product page."),
      cover: String(product.assetSet?.cover || "/assets/tobacco-road-games-logo.png"),
      fullUrl: String(product.url || `/store/products/${product.slug}/`),
      status: String(product.status || ""),
      buyMode: String(product.buyMode || "")
    }))
    .sort((left, right) => left.slug.localeCompare(right.slug));

  writeFile(
    "shared/homepage-product-catalog.mjs",
    `// Generated from data/products.json by scripts/build-store.js.
// Do not hand-edit this file.

export const HOMEPAGE_PRODUCTS = Object.freeze(${JSON.stringify(entries, null, 2)});
`
  );
}

function buildRuntimeCatalog() {
  const scriptPath = path.join(ROOT, "scripts", "build-runtime-catalog.mjs");
  const result = spawnSync(process.execPath, [scriptPath], {
    cwd: ROOT,
    encoding: "utf8"
  });

  if (result.status !== 0) {
    const message = (result.stderr || result.stdout || "Unknown runtime catalog build error.").trim();
    throw new Error(`Runtime catalog build failed. ${message}`);
  }
}

if (require.main === module) {
  if (process.argv.includes("--advertising-creator-profiles-only")) {
    buildAdvertisingCreatorProfilePages();
    console.log("Built Creator, Founding-25, and Premium Creator Profiles only.");
  } else if (process.argv.includes("--creator-shelf-profiles-only")) {
    buildAdvertisingCreatorProfilePages();
    buildCreatorPublicProfilePages();
    console.log("Built Creator tier Profiles and public Creator shelf pages only.");
  } else if (process.argv.includes("--customer-profile-only")) {
    buildCustomerProfilePage();
    console.log("Built Customer Profile only.");
  } else if (process.argv.includes("--creator-public-profiles-only")) {
    buildCreatorPublicProfilePages();
    console.log("Built public Creator Profiles only.");
  } else if (process.argv.includes("--homepage-only")) {
    const products = loadProducts(buildAuthorLookup(loadAuthors()));
    writeHomepageProductCatalog(products);
    buildHomepage(products.filter(isCatalogBrowsable));
    console.log("Built homepage only.");
  } else {
    main();
  }
}

function buildFocusedPages(publicCatalogProducts = loadProducts(buildAuthorLookup(loadAuthors())).filter(isCatalogBrowsable)) {
  buildHomepage(publicCatalogProducts);
  const guestLandingPage = buildGuestLandingPage(publicCatalogProducts);
  for (const profile of MEMBER_PROFILE_ROUTES) {
    const output = profile.route === "/creator/"
      ? "creator/index.html"
      : `${profile.route.slice(1)}index.html`;
    writeFile(output, renderMemberProfilePage(guestLandingPage, {
      canonicalPath: profile.route,
      creatorCatalogRotation: profile.accountClass === "creator",
      creatorShelfProfile: ["creator", "founding25", "premiumCreator"].includes(profile.accountClass),
    }));
  }
  writeFile("dashboard/index.html", renderMemberProfilePage(guestLandingPage, {
    canonicalPath: "/dashboard/",
    dashboardEnabled: true,
  }));
}

function buildCustomerProfilePage() {
  const guestLandingPage = fs.readFileSync(path.join(ROOT, "guest/index.html"), "utf8");
  writeFile("customer-profile/index.html", renderMemberProfilePage(guestLandingPage, {
    canonicalPath: "/customer-profile/",
  }));
}

function buildAdvertisingCreatorProfilePages() {
  const guestLandingPage = fs.readFileSync(path.join(ROOT, "guest/index.html"), "utf8");
  for (const profile of MEMBER_PROFILE_ROUTES.filter(({ accountClass }) => ["creator", "founding25", "premiumCreator"].includes(accountClass))) {
    const output = profile.route === "/creator/"
      ? "creator/index.html"
      : `${profile.route.slice(1)}index.html`;
    writeFile(output, renderMemberProfilePage(guestLandingPage, {
      canonicalPath: profile.route,
      creatorCatalogRotation: profile.accountClass === "creator",
      creatorShelfProfile: true,
    }));
  }
}

function buildCreatorPublicProfilePages() {
  const authors = loadAuthors();
  const authorLookup = buildAuthorLookup(authors);
  const products = loadProducts(authorLookup).filter(isCatalogBrowsable);
  const activeAuthors = authors.filter((creator) => creator.marketplaceStatus === "active");
  for (const author of buildIndexes(products, activeAuthors).authors) {
    writeFile(`authors/${author.slug}/index.html`, renderAuthorProfilePage(author));
  }
}

module.exports = { buildFocusedPages, buildCustomerProfilePage, buildAdvertisingCreatorProfilePages, buildCreatorPublicProfilePages, addGuestLoginPopup, selectHomepageShelfBooks, selectNewThisWeek, renderHomepageMerchandisingBooks, renderHomepageProductBay, renderGuestLandingShopWallMain, renderStorefrontUpperCabinet, renderGuestLibraryBay, renderGuestOpenRulesBay, renderHomepageIdentityBay, renderCustomerLandingPage, renderStorefrontBackRoom, renderMemberProfilePage, isOpenRulesProduct, loadProducts, loadAuthors, buildAuthorLookup, renderCreatorIdentityPanel, memberProfileRoutes: MEMBER_PROFILE_ROUTES };
