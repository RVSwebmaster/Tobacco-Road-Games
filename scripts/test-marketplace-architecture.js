const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");

function main() {
  const build = read("scripts/build-store.js");
  const creators = require(path.join(ROOT, "data/authors.js"));
  const directory = read("authors.html");
  const homepage = read("index.html");
  const profile = read("authors/rv-sawyer/index.html");
  const alias = read("creators/rv-sawyer/index.html");
  const account = read("account.html");
  const forumNavigation = read("functions/_lib/public-navigation.mjs");

  assert.match(build, /const PUBLIC_NAV_ITEMS = Object\.freeze/, "Static public pages must share one generator-owned navigation definition.");
  const staticNav = build.match(/const PUBLIC_NAV_ITEMS = Object\.freeze\(\[([\s\S]*?)\]\);/);
  const functionNav = forumNavigation.match(/export const PUBLIC_NAV_ITEMS = Object\.freeze\(\[([\s\S]*?)\]\);/);
  assert.ok(staticNav, "Static pages must expose their canonical public navigation list.");
  assert.ok(functionNav, "Function pages must expose their canonical public navigation list.");
  for (const [sourceName, nav] of [["static", staticNav[1]], ["Function", functionNav[1]]]) {
    assert.match(nav, /key: "explore", href: "\/store\/catalog\/", label: "Explore"/);
    assert.match(nav, sourceName === "static"
      ? /key: "support", href: SUPPORT_URL, label: "Support"/
      : /key: "support", href: "\/support\.html", label: "Support"/);
    assert.match(nav, /key: "account", href: "\/account\.html", label: "Login\/Signup"/);
    assert.match(nav, /key: "cart", href: "\/store\/cart\//);
    assert.equal((nav.match(/\{ key:/g) || []).length, 4, `${sourceName} public navigation must contain exactly the four approved items.`);
    assert.doesNotMatch(nav, /forum|creator login|join \/ sign in/i, `${sourceName} public navigation must preserve the approved labels.`);
  }

  assert.equal(creators[0].profileTemplate, "bookshelf", "RV Sawyer must retain the bookshelf creator template.");
  assert.equal(creators[0].marketplaceStatus, "active", "RV Sawyer must be an active marketplace creator.");
  assert.match(profile, /data-public-creator-catalog="rv-sawyer"/, "RV Sawyer's generated profile must include its public catalog.");
  assert.match(profile, /data-public-creator-catalog-cards/, "The public catalog must provide a container for runtime-loaded products.");
  assert.match(profile, /data-public-creator-catalog-empty hidden/, "The public catalog must include an initially hidden empty state.");
  assert.match(read("assets/js/creator-profile-shelf.js"), /empty\.hidden = visible\.length > 0/,
    "The public catalog empty state must reflect the runtime catalog results.");
  assert.match(build, /data-creator-template="catalog"/, "The catalog creator template must remain available.");
  assert.match(directory, /Explore creators publishing through the Tobacco Road Games marketplace/, "The creator directory must be marketplace-facing.");
  assert.match(alias, /compatibility alias/, "The creators URL must remain a safe compatibility alias.");
  assert.match(build, /renderIdentityItem\("Creator", product\.authors\.join/, "The product-page generator must render Creator separately.");
  assert.match(build, /renderIdentityItem\("Publisher \/ Imprint", product\.publisher\)/, "The product-page generator must render Publisher / Imprint separately.");
  assert.match(account, /id="signin-form"/, "The existing native sign-in form must remain available.");
  assert.match(account, /id="register-form"/, "The existing native registration form must remain available.");
  assert.doesNotMatch(account, /Account \/ My Library/, "A superseded account-page presentation must not be treated as required current behavior.");
  assert.doesNotMatch(account, />Authors<\/a>/, "Public navigation must not expose Author terminology.");
  assert.match(build, /function renderAiPolicyPage\(/, "The generated AI Policy route must remain generator-owned.");
  assert.match(read("ai-policy.html"), /id="ai-policy-heading"/, "The generated AI Policy page must retain its accessible heading.");
  assert.match(homepage, /homepage-shop-wall/, "The homepage must render the upper shop wall.");
  assert.doesNotMatch(homepage, /homepage-clear-deck/, "The homepage must not render the temporary clear-deck marker.");
  assert.doesNotMatch(homepage, /Tobacco Road Games storefront redesign in progress\./, "The homepage must remove the modest staging marker.");
  assert.doesNotMatch(homepage, /<footer class="site-footer">/, "The homepage must not render the shared footer in the upper shop wall stage.");
  for (const shelfLabel of ["YOUR LIBRARY", "Tobacco Road", "Games", "OPEN RULES LIBRARY", "NEW THIS WEEK", "BEST SELLERS", "FREE &amp; PWYW"]) {
    assert.match(homepage, new RegExp(shelfLabel), `The homepage shop wall must render ${shelfLabel}.`);
  }
  assert.match(homepage, /\/assets\/js\/storefront\.js\?v=/, "The homepage shop wall must load the storefront interaction script.");
  for (const removedCopy of [
    "Find your next game",
    "Know who made the game",
    "Browse your way",
    "Meet marketplace creators",
    "Fresh from the creators",
    "Every Book Must Have a Soul",
    "Tobacco Road Games operates the road",
    "The marketplace is growing"
  ]) {
    assert.equal(homepage.includes(removedCopy), false, `Cleared homepage must not render old marketing copy: ${removedCopy}`);
  }

  console.log("Marketplace architecture tests passed.");
}

main();
