const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const dashboard = read("dashboard/index.html");
const customerProfile = read("customer-profile/index.html");
const runtime = read("assets/js/customer-membership-dashboard.js");
const creatorRuntime = read("assets/js/creator-dashboard.js");
const css = read("assets/css/customer-membership-dashboard.css");
const middleware = read("functions/_middleware.js");
const navigation = read("assets/js/progressive-navigation.js");
const builder = read("scripts/build-store.js");
const functionRoutes = JSON.parse(read("_routes.json"));
const pageNames = [
  "personal-information", "account-security", "purchase-history", "personal-library",
  "favorite-creators", "customer-support", "preferences", "membership-information", "trg-announcements"
];
const membershipPageStart = dashboard.indexOf('<section class="customer-membership-dashboard"');
const creatorWorkspaceStart = dashboard.indexOf('<section class="customer-membership-ledger creator-tools-ledger"');
const membershipPage = membershipPageStart >= 0 && creatorWorkspaceStart > membershipPageStart
  ? dashboard.slice(membershipPageStart, creatorWorkspaceStart)
  : "";

assert.ok(membershipPage, "The shared Dashboard route contains the reusable Membership workspace.");
assert.match(dashboard, /customer-membership-dashboard\.css\?v=customer-membership-dashboard5/);
assert.match(dashboard, /customer-membership-dashboard\.js\?v=customer-membership-dashboard5/);
assert.match(dashboard, /data-member-dashboard-page/);
assert.match(dashboard, /data-member-identity-board/);
assert.match(dashboard, /data-member-tier-badge/);
assert.match(dashboard, /upper-cabinet-creator-desktop\.png\?v=creator-title-board3/);
assert.match(dashboard, /upper-cabinet-creator-tablet\.png\?v=creator-title-board3/);
assert.match(dashboard, /upper-cabinet-creator-mobile\.png\?v=creator-title-board3/);
assert.equal((dashboard.match(/data-dashboard-advertising hidden/g) || []).length, 2,
  "The Dashboard plateboard and external advertiser carousel both start hidden until membership resolves.");
assert.equal((dashboard.match(/data-creator-plateboard/g) || []).length, 1,
  "The shared Dashboard reuses exactly one Creator plateboard.");
assert.equal((dashboard.match(/class="storefront-ad-marquee"/g) || []).length, 1,
  "The shared Dashboard reuses exactly one external advertiser carousel.");
assert.ok(dashboard.indexOf("data-fixed-cabinet") < dashboard.indexOf("data-creator-plateboard"),
  "Dashboard advertising follows the fixed identity cabinet.");
assert.ok(dashboard.indexOf("data-creator-plateboard") < dashboard.indexOf('class="storefront-ad-marquee"'),
  "The external advertiser carousel immediately follows the Creator plateboard.");
assert.ok(dashboard.indexOf('class="storefront-ad-marquee"') < dashboard.indexOf('data-customer-membership'),
  "Both advertising displays remain above and outside the tabbed Dashboard workspace.");
assert.match(dashboard, /creator-plateboard\.css\?v=20261128-complete-artwork1/);
assert.match(dashboard, /creator-plateboard\.js\?v=20261128-complete-artwork1/);
assert.match(membershipPage, /data-dashboard-tab="membership"/);
assert.equal((membershipPage.match(/aria-current="page"/g) || []).length, 1, "Membership is the sole server-rendered default tab before tier state loads.");
for (const section of pageNames) assert.match(membershipPage, new RegExp(`id="${section}"`), `Missing Customer Membership section ${section}.`);
for (const selector of [
  "[data-membership-display-name]", "[data-membership-real-name]", "[data-membership-email]",
  "[data-membership-billing-summary]", "[data-membership-avatar]", "[data-membership-status-value]",
  "[data-membership-joined]", "[data-membership-notices]", "[data-membership-library]"
]) assert.ok(membershipPage.includes(selector.replace(/[\[\]]/g, "")), `Missing data binding ${selector}.`);
assert.match(membershipPage, /data-membership-signout/);
assert.ok(membershipPage.indexOf('id="payment-methods"') < membershipPage.indexOf('id="purchase-history"'));
assert.match(membershipPage, /data-payment-method-portal="payment_methods"/);
assert.match(membershipPage, /data-payment-method-portal="billing_address"/);
assert.match(membershipPage, /Saving a payment method is optional/);
assert.match(membershipPage, /data-membership-profile-form/);
assert.doesNotMatch(membershipPage, /href="\/account\.html/);
assert.match(membershipPage, /Password changes are not available yet/);
assert.match(membershipPage, /Session management is not connected yet/);
assert.match(membershipPage, /transaction details, and receipts are not connected/);
assert.match(membershipPage, /Follow and unfollow controls are not connected yet/);
assert.match(membershipPage, /Accessibility preferences are not available yet/);
assert.match(membershipPage, /Member opinion requests are not connected yet/);
assert.doesNotMatch(membershipPage, /creator-dashboard|creator-analytics|owner-financial-controls|creator-listings|advertis(?:ing|ement)|publishing|earnings|admin(?:istration)? controls/i);
assert.match(runtime, /requestJson\("\/api\/account\/me"/);
assert.match(runtime, /requestJson\("\/api\/account\/profile"/);
assert.match(runtime, /requestJson\("\/api\/account\/library"/);
assert.match(runtime, /requestJson\("\/api\/account\/payment-methods"/);
assert.match(runtime, /history\.pushState/);
assert.match(runtime, /showWorkspace\(key, member, allowed, tabs\)/);
assert.match(dashboard, /data-dashboard-workspace="creator"/,
  "The Creator workspace is embedded in the shared ivory Dashboard.");
assert.match(dashboard, /id="creator-plateboard-ad-form"/,
  "The generated shared Dashboard includes Creator advertising management from the Creator workspace source.");
assert.match(dashboard, /1200 × 300 pixels[\s\S]*?Static artwork only/,
  "The generated Creator Dashboard displays the complete plateboard ad submission requirements.");
assert.ok(dashboard.indexOf('</section>', dashboard.indexOf('data-dashboard-workspace-placeholder'))
  < dashboard.indexOf('<section class="customer-membership-ledger creator-tools-ledger"'),
  "The Creator workspace is a sibling page rather than nested in the future-page placeholder.");
assert.match(dashboard, /creator-dashboard\.css\?v=20261128-plateboard-advertising/);
assert.match(builder, /renderCreatorDashboardWorkspace\(\)/,
  "The Dashboard reuses the existing Creator workspace source.");
assert.match(runtime, /creator-dashboard\.js\?v=20261128-plateboard-eligibility1/,
  "Existing Creator operations load inside the Dashboard workspace.");
assert.match(runtime, /loadCreatorWorkspace\(\)/,
  "Creator tools initialize when a member selects the Creator tab.");
assert.match(creatorRuntime, /#creator-plateboard-ad-form input, #creator-plateboard-ad-form button, #creator-plateboard-ad-submit[\s\S]*?control\.disabled = true/,
  "Creator advertising controls are disabled when the server rejects an ineligible identity.");
assert.doesNotMatch(dashboard, /data-creator-tools-link|Open Creator tools/,
  "The obsolete external Creator tools link is removed.");
assert.match(runtime, /\["creator", "premiumCreator", "founding25"\]\.includes\(member\.accountClass\)/,
  "Dashboard advertising is restricted to Creator, Premier Creator, and Founding-25 members.");
assert.match(runtime, /querySelectorAll\("\[data-dashboard-advertising\]"\)/,
  "The advertising furniture is toggled independently of the active Dashboard tab.");
assert.match(runtime, /Payment management is unavailable right now/);
assert.match(runtime, /data-payment-method-portal.*button\.disabled = true|button\.disabled = true/);
assert.match(runtime, /requestJson\("\/api\/auth\/logout"/);
assert.match(runtime, /item\.downloadUrl && item\.downloadAvailable/);
assert.match(runtime, /item\.currentLastUpdated !== item\.purchasedLastUpdated/);
assert.match(css, /background: #f5eedc/);
assert.match(css, /grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\)/);
assert.match(css, /@media \(max-width: 760px\)/);
assert.match(middleware, /dashboardTierAtLeast\(membership\.accountClass, pageTiers\[page\]\)/);
assert.match(middleware, /hideCreatorWorkspace = !dashboardTierAtLeast\(membership\.accountClass, "creator"\)/,
  "Customers are not served Creator workspace markup.");
assert.match(middleware, /section\[data-dashboard-workspace="creator"\][\s\S]*?element\.remove\(\)/,
  "The server removes Creator controls from below-Creator Dashboard responses.");
assert.match(middleware, /isLegacyCreatorDashboard\(pathname\)/);
assert.doesNotMatch(middleware, /isCreatorTools\(pathname\)/,
  "The old Creator Tools route is retired rather than serving a separate managed page.");
assert.ok(functionRoutes.include.includes("/customer-profile/*"), "Pages Functions must invoke access middleware for the Customer Profile workspace.");
assert.ok(functionRoutes.include.includes("/dashboard/*"), "Pages Functions must protect the shared Dashboard.");
assert.ok(functionRoutes.include.includes("/creator-dashboard/*"), "Pages Functions must intercept the retired Creator Dashboard route.");
assert.ok(!functionRoutes.include.includes("/creator-tools/*"), "Retired Creator tools route is no longer served by a protected standalone page.");
assert.match(navigation, /dashboard\.href = "\/dashboard\/"/);
assert.match(builder, /dashboardEnabled: true/);
assert.doesNotMatch(customerProfile, /data-customer-membership|customer-membership-dashboard/,
  "The membership Profile remains separate from the private Dashboard workspace.");
assert.doesNotMatch(customerProfile, /data-dashboard-advertising/,
  "Dashboard advertising does not alter the Customer Profile or other membership Profiles.");
for (const profileFile of ["customer-profile/index.html", "creator/index.html", "founding-25-profile/index.html", "premium-creator-profile/index.html", "owner-profile/index.html"]) {
  assert.match(read(profileFile), /data-member-dashboard-nav-link/, `${profileFile} links to the shared Dashboard from its menu bar.`);
}

for (const profileFile of ["creator/index.html", "founding-25-profile/index.html", "premium-creator-profile/index.html", "owner-profile/index.html", "admin-profile/index.html"]) {
  assert.doesNotMatch(read(profileFile), /data-customer-membership|customer-membership-dashboard/,
    `${profileFile} remains a membership Profile rather than a competing Dashboard.`);
}
const creatorDashboard = read("creator-dashboard/index.html");
assert.doesNotMatch(creatorDashboard, /data-customer-membership|customer-membership-dashboard/,
  "Creator Dashboard remains outside this Customer foundation change.");
console.log("Customer Profile Common Membership Dashboard checks passed.");
