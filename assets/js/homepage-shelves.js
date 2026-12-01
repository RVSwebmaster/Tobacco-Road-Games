(() => {
  const SHELVES = Object.freeze({
    featuredCreator: "featured-creator-wall-heading",
    newThisWeek: "new-this-week-wall-heading",
    bestSellers: "best-sellers-wall-heading",
    freePwyw: "free-pwyw-wall-heading"
  });

  const openRules = window.TRGOpenRulesLibrary;
  const originalProducts = new WeakMap();

  function createSpine(product) {
    const link = document.createElement("a");
    link.className = "shop-wall-sale-spine";
    link.href = product.fullUrl;
    link.dataset.productCard = "true";
    link.dataset.slug = product.slug;
    link.dataset.productId = product.id || product.slug;
    link.dataset.storefrontProductLink = "true";
    link.dataset.guestProductPreview = JSON.stringify(product);
    link.setAttribute("aria-label", `Open ${product.title} product page`);
    link.title = [product.title, product.creator, product.priceLabel].filter(Boolean).join(" · ");
    const label = document.createElement("span");
    label.setAttribute("aria-hidden", "true");
    label.textContent = product.title;
    link.append(label);
    return link;
  }

  function createHero(product) {
    const link = document.createElement("a");
    link.className = "shop-wall-hero-book";
    link.href = product.fullUrl;
    link.dataset.productCard = "true";
    link.dataset.slug = product.slug;
    link.dataset.productId = product.id || product.slug;
    link.dataset.storefrontProductLink = "true";
    link.dataset.guestProductPreview = JSON.stringify(product);
    link.setAttribute("aria-label", `Open ${product.title} product page`);
    link.title = [product.title, product.creator, product.priceLabel].filter(Boolean).join(" · ");
    const image = document.createElement("img");
    image.src = product.cover || "/assets/tobacco-road-games-logo.png";
    image.alt = `${product.title} cover`;
    image.loading = "lazy";
    image.decoding = "async";
    link.append(image);
    return link;
  }

  function createStockSpine() {
    const stock = document.createElement("figure");
    stock.className = "shop-wall-stock-spine";
    stock.dataset.decorativeStock = "";
    stock.setAttribute("aria-hidden", "true");
    return stock;
  }

  function createStockHero() {
    const stock = document.createElement("figure");
    stock.className = "shop-wall-hero-book shop-wall-hero-book--stock";
    stock.dataset.decorativeStock = "";
    stock.setAttribute("aria-hidden", "true");
    const cover = document.createElement("div");
    cover.className = "shop-wall-stock-cover";
    cover.setAttribute("aria-hidden", "true");
    const image = document.createElement("img");
    image.src = "/assets/tobacco-road-games-logo.png";
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    cover.append(image);
    stock.append(cover);
    return stock;
  }

  function buildOpenRulesShelfBooks(row, products) {
    const shelfProducts = products.slice(0, 18);
    const shelfWidth = Number(row.getBoundingClientRect?.().width) || 0;
    const viewportWidth = Number(window.innerWidth) || shelfWidth || 800;
    const preferredWidth = Math.min(22, Math.max(11, viewportWidth * 0.0135));
    const baseWidth = shelfWidth > 17 ? Math.min(preferredWidth, (shelfWidth - 17) / 18) : preferredWidth;
    return {
      baseWidth,
      books: shelfProducts.map((product, index) =>
        openRules.createOpenRulesShelfBook(product, index, baseWidth))
    };
  }

  function validOpenRulesShelf(payload) {
    return Boolean(payload && typeof payload === "object" && !Array.isArray(payload)
      && typeof payload.visible === "boolean"
      && typeof payload.managed === "boolean"
      && (!payload.managed || (Array.isArray(payload.products) && payload.products.every((product) =>
        product && typeof product === "object" && !Array.isArray(product)
        && typeof product.title === "string" && product.title.trim()
        && typeof product.slug === "string" && product.slug.trim()
        && typeof product.fullUrl === "string" && product.fullUrl.trim()))));
  }

  function hydrateOpenRulesLibrary(upperPayload, lowerPayload) {
    const bay = document.querySelector('[aria-labelledby="open-rules-library-heading"]');
    if (!bay) return false;
    if (!validOpenRulesShelf(upperPayload) || !validOpenRulesShelf(lowerPayload)) return false;
    const upperProducts = upperPayload.managed ? upperPayload.products.slice(0, 18) : [];
    const lowerProducts = lowerPayload.managed ? lowerPayload.products.slice(0, 18) : [];
    const visible = upperPayload.visible !== false || lowerPayload.visible !== false;
    const guestRows = Array.from(bay.querySelectorAll(".guest-open-rules-books"));
    const rows = guestRows.length === 2
      ? guestRows
      : Array.from(bay.querySelectorAll("[data-fill-library], [data-creator-open-rules-books]"));
    if (rows.length !== 2) return false;
    if (rows.some((row) => !row)) return false;
    let prepared;
    try {
      prepared = [[rows[0], upperPayload, upperProducts], [rows[1], lowerPayload, lowerProducts]]
        .filter(([, payload]) => payload.managed)
        .map(([row, payload, products]) => ({ row, payload, products, ...buildOpenRulesShelfBooks(row, products) }));
    } catch {
      return false;
    }
    bay.hidden = !visible;
    if (!visible) return true;
    for (const { row, baseWidth, books, products } of prepared) {
      row.style.setProperty("--guest-library-book-width", `${baseWidth}px`);
      row.style.setProperty("--shelf-items", "18");
      row.replaceChildren(...books);
      const render = () => {
        try {
          const updated = buildOpenRulesShelfBooks(row, products);
          row.style.setProperty("--guest-library-book-width", `${updated.baseWidth}px`);
          row.replaceChildren(...updated.books);
          document.dispatchEvent(new CustomEvent("trg:homepage-shelves-updated", {
            detail: { shelf: "openRulesLibrary", row, count: updated.books.length }
          }));
        } catch { /* Keep the last successfully rendered shelf on resize errors. */ }
      };
      if (typeof ResizeObserver === "function") new ResizeObserver(render).observe(row.parentElement);
      else window.addEventListener("resize", render);
    }
    for (const [shelfIndex, [shelf, products]] of [["openRulesLibraryUpper", upperProducts], ["openRulesLibraryLower", lowerProducts]].entries()) {
      document.dispatchEvent(new CustomEvent("trg:homepage-shelves-updated", { detail: { shelf, row: rows[shelfIndex], count: products.length } }));
    }
    return true;
  }

  function hydrateShelf(key, payload = {}) {
    const headingId = SHELVES[key];
    const bay = headingId ? document.querySelector(`[aria-labelledby="${headingId}"]`) : null;
    if (!bay) return false;
    bay.hidden = payload.visible === false;
    if (payload.visible === false || (!payload.managed && !originalProducts.has(bay))) return true;
    const row = bay.querySelector(".shop-wall-product-row--hero");
    const heroBay = row?.querySelector(".shop-wall-hero-bay");
    const leftRun = row?.querySelector('[data-spine-run="left"]');
    const rightRun = row?.querySelector('[data-spine-run="right"]');
    if (!heroBay || !leftRun || !rightRun) return false;

    const nativeProducts = Array.isArray(payload.products) ? payload.products : [];
    const nativeSlugs = new Set(nativeProducts.map((product) => product.slug));
    const suppressedSlugs = new Set(Array.isArray(payload.suppressedSlugs) ? payload.suppressedSlugs : []);
    if (!originalProducts.has(bay)) originalProducts.set(bay, readExistingProducts(row));
    const legacyProducts = originalProducts.get(bay).filter((product) =>
      !nativeSlugs.has(product.slug) && !suppressedSlugs.has(product.slug));
    const products = [...nativeProducts, ...legacyProducts].slice(0, 43);
    heroBay.replaceChildren(products[0] ? createHero(products[0]) : createStockHero());
    const spines = products.slice(1);
    replaceRun(leftRun, spines.slice(0, 21));
    replaceRun(rightRun, spines.slice(21, 42));
    document.dispatchEvent(new CustomEvent("trg:homepage-shelves-updated", {
      detail: { shelf: key, count: products.length }
    }));
    return true;
  }

  function readExistingProducts(row) {
    const products = [];
    const seen = new Set();
    for (const link of row.querySelectorAll('[data-product-card="true"], [data-product-card]')) {
      let preview = {};
      try { preview = JSON.parse(link.dataset.guestProductPreview || "{}"); } catch {}
      const slug = String(link.dataset.slug || preview.slug || "").trim().toLowerCase();
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
      products.push({
        id: String(link.dataset.productId || slug),
        slug,
        title: String(preview.title || link.title || slug),
        creator: String(preview.creator || "Tobacco Road Games"),
        priceLabel: String(preview.priceLabel || ""),
        description: String(preview.description || "Product details available on the full product page."),
        cover: String(preview.cover || link.querySelector("img")?.getAttribute("src") || "/assets/tobacco-road-games-logo.png"),
        fullUrl: String(preview.fullUrl || link.getAttribute("href") || `/store/products/${encodeURIComponent(slug)}/`)
      });
    }
    return products;
  }

  function replaceRun(run, products) {
    run.replaceChildren(...Array.from({ length: 21 }, (_, index) =>
      products[index] ? createSpine(products[index]) : createStockSpine()));
  }

  function hydrateBestSellers(products) {
    return hydrateShelf("bestSellers", { managed: Array.isArray(products) && products.length > 0, products, visible: true });
  }

  function hydratePayload(payload) {
    if (!payload || typeof payload !== "object" || payload.unavailable === true) return;
    if (payload?.shelves) {
      if (!validOpenRulesShelf(payload.shelves.openRulesLibraryUpper)
        || !validOpenRulesShelf(payload.shelves.openRulesLibraryLower)) return;
      hydrateOpenRulesLibrary(payload.shelves.openRulesLibraryUpper, payload.shelves.openRulesLibraryLower);
      for (const key of Object.keys(SHELVES)) hydrateShelf(key, payload.shelves[key]);
      return;
    }
    hydrateBestSellers(payload?.bestSellers || []);
  }

  window.TRGHomepageShelves = Object.freeze({ hydrateBestSellers, hydrateOpenRulesLibrary, hydratePayload, hydrateShelf });
  if (document.querySelector(".creator-dashboard-open-rules-bay")) return;
  fetch("/api/homepage-shelves", { cache: "default", credentials: "same-origin" })
    .then((response) => response.ok ? response.json() : { bestSellers: [] })
    .then(hydratePayload)
    .catch(() => {})
    .finally(() => { document.documentElement.dataset.homepageShelvesRuntime = "ready"; });
})();
