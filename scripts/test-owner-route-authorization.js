const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const ROOT = path.resolve(__dirname, "..");
const API_ROUTES = [
  "/owner/api/ads",
  "/owner/api/advertising",
  "/owner/api/advertising-preview/:id",
  "/owner/api/catalog-publication",
  "/owner/api/creator-balance",
  "/owner/api/creator-finance",
  "/owner/api/creator-publication",
  "/owner/api/creator-reputation",
  "/owner/api/creator-reviews",
  "/owner/api/curios",
  "/owner/api/discovery-labels",
  "/owner/api/discussions",
  "/owner/api/finance",
  "/owner/api/founding25",
  "/owner/api/homepage",
  "/owner/api/listing-files",
  "/owner/api/news",
  "/owner/api/orders",
  "/owner/api/pricing",
  "/owner/api/publish",
  "/owner/api/store-status",
];
const ADMIN_ALLOWED = new Set([
  "/owner/api/catalog-publication",
  "/owner/api/creator-finance",
  "/owner/api/creator-publication",
  "/owner/api/creator-reviews",
  "/owner/api/finance",
  "/owner/api/homepage",
  "/owner/api/pricing",
]);
const CSRF = "test-csrf-token";

async function main() {
  const [{ authorizeOwnerAdministrationRequest }, middlewareModule, { hashToken }] = await Promise.all([
    import(pathToFileURL(path.join(ROOT, "functions", "_lib", "owner-route-auth.mjs")).href),
    importMiddleware(),
    import(pathToFileURL(path.join(ROOT, "functions", "_lib", "account-auth.mjs")).href),
  ]);
  const { onRequest } = middlewareModule;

  const getSession = (role, status = "active", accountClass = null) => async () => role
    ? { valid: true, user: { id: role + "-user", role, status, accountClass }, csrfToken: CSRF, session: { csrf_token_hash: await hashToken(CSRF) } }
    : { valid: false };
  const request = (url, method = "GET", headers = {}) => new Request(url, { method, headers });
  const authorize = (url, role, method = "GET", headers = {}, status = "active", accountClass = null) => authorizeOwnerAdministrationRequest(
    request(url, method, headers), {}, { getSession: getSession(role, status, accountClass) },
  );
  const hosts = ["https://tobaccoroadgames.com", "https://tobacco-road-games.pages.dev"];

  for (const host of hosts) {
    for (const route of API_ROUTES) {
      const url = host + route.replace(":id", "sample-id");
      const denied = await authorize(url, null);
      assert.equal(denied.response.status, 401, "Anonymous access must fail at " + url + ".");
      const deniedBody = await denied.response.json();
      assert.deepEqual(Object.keys(deniedBody), ["error"], "Authorization failures must not contain protected records.");
      for (const accountClass of ["customer", "creator"]) {
        const unprivileged = await authorize(url, "user", "GET", {}, "active", accountClass);
        assert.equal(unprivileged.response.status, 403, accountClass + " access must fail at " + url + ".");
        assert.deepEqual(Object.keys(await unprivileged.response.json()), ["error"],
          accountClass + " denials must not contain protected records.");
      }
      const owner = await authorize(url, "owner");
      assert.equal(owner.response, undefined, "Owner access must pass at " + url + ".");
      const admin = await authorize(url, "admin");
      assert.equal(admin.response?.status, ADMIN_ALLOWED.has(route) ? undefined : 403,
        "Admin permission must be explicit for " + url + ".");
    }

    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      for (const route of API_ROUTES) {
        const url = host + route.replace(":id", "sample-id");
        const badCsrf = await authorize(url, "owner", method, { origin: host, cookie: "trg_account_csrf=" + CSRF });
        assert.equal(badCsrf.response.status, 403, method + " without CSRF must fail at " + url + ".");
      }
      const goodCsrf = await authorize(host + "/owner/api/finance", "admin", method, {
        origin: host,
        cookie: "trg_account_csrf=" + CSRF,
        "x-csrf-token": CSRF,
      });
      assert.equal(goodCsrf.response, undefined, method + " may pass the guard for an explicitly authorized Admin with CSRF.");
    }
  }

  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    let continued = false;
    const result = await onRequest({
      request: request("https://tobaccoroadgames.com/owner/api/advertising", method),
      env: {},
      next: async () => { continued = true; return new Response("operation reached"); },
    }, { ownerAuthOptions: { getSession: getSession(null) } });
    assert.equal(result.status, 401, "Unauthenticated " + method + " must be stopped by Pages middleware.");
    assert.equal(continued, false, "Unauthenticated " + method + " must not reach its route handler.");
  }

  let nextCount = 0;
  const ownerPage = await onRequest({
    request: request("https://tobacco-road-games.pages.dev/owner/", "GET", { accept: "text/html" }),
    env: {},
    next: async () => { nextCount++; return new Response("Owner page"); },
  }, { ownerAuthOptions: { getSession: getSession("user") } });
  assert.equal(ownerPage.status, 403, "A Customer/Creator session must not reach the Owner page.");
  assert.equal(nextCount, 0, "A denied Owner page must be rejected before its document is served.");

  const accessCookieHeaders = [
    "__Host-trg_session=issued-session; Path=/; Secure; HttpOnly; SameSite=Lax",
    "trg_account_csrf=" + CSRF + "; Path=/; Secure; SameSite=Lax",
  ];
  const accessOwnerSession = { valid: true, user: { id: "owner-user", role: "owner", status: "active" }, csrfToken: CSRF, session: { csrf_token_hash: await hashToken(CSRF) } };
  let sessionReads = 0;
  const accessResult = await authorizeOwnerAdministrationRequest(
    request("https://tobaccoroadgames.com/owner/api/finance"),
    {},
    {
      getSession: async (req) => {
        sessionReads++;
        return req.headers.get("cookie")?.includes("issued-session") ? accessOwnerSession : { valid: false };
      },
      verifyAccess: async () => ({ valid: true, email: "owner@example.test" }),
      establishSession: async () => ({ cookieHeaders: accessCookieHeaders }),
    },
  );
  assert.equal(accessResult.response, undefined, "A verified Access identity may bootstrap an authenticated Owner session.");
  assert.equal(accessResult.cookieHeaders.length, 2, "Access bootstrap cookies must be available for the middleware response.");
  assert.equal(sessionReads, 2, "The newly issued D1 session must be reloaded and role-checked before the handler runs.");

  const routesOnDisk = listFiles(path.join(ROOT, "functions", "owner", "api"))
    .filter((file) => file.endsWith(".js"))
    .map((file) => "/owner/api/" + path.relative(path.join(ROOT, "functions", "owner", "api"), file).replaceAll(path.sep, "/").replace(/\.js$/, "").replace(/\[([^\]]+)\]/g, ":$1"))
    .sort();
  assert.deepEqual(routesOnDisk, [...API_ROUTES].sort(), "Every discovered Owner API route, including dynamic routes, must be covered.");

  const middleware = fs.readFileSync(path.join(ROOT, "functions", "_middleware.js"), "utf8");
  assert.match(middleware, /authorizeOwnerAdministrationRequest\(context\.request/);
  assert.ok(middleware.indexOf("authorizeOwnerAdministrationRequest(context.request") < middleware.indexOf("await context.next()"),
    "The Owner authorization guard must run before Pages route handlers and static documents.");

  for (const publicPath of ["/", "/guest/", "/creator/"]) {
    const result = await authorize("https://tobaccoroadgames.com" + publicPath, null);
    assert.equal(result.applies, false, publicPath + " must remain outside the Owner authorization boundary.");
  }

  console.log("Owner route authorization and Pages middleware tests passed.");
}

function listFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolute = path.join(directory, entry.name);
    return entry.isDirectory() ? listFiles(absolute) : [absolute];
  });
}

async function importMiddleware() {
  const filename = path.join(ROOT, "functions", "_middleware.js");
  const source = fs.readFileSync(filename, "utf8").replace(
    /from \"(\.[^\"]+)\"/g,
    (_match, specifier) => "from \"" + pathToFileURL(path.resolve(path.dirname(filename), specifier)).href + "\"",
  );
  const url = "data:text/javascript;base64," + Buffer.from(source).toString("base64");
  return import(url);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
