const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { pathToFileURL } = require("node:url");

const ROOT = path.resolve(__dirname, "..");
const MIGRATIONS = ["001_direct_storefront.sql", "003_checkout_attempt_idempotency.sql", "004_verified_stripe_webhooks.sql", "005_secure_download_entitlements.sql", "006_customer_delivery_owner_controls.sql", "086_cloudflare_email_outbox.sql", "007_shared_accounts.sql", "016_order_account_ownership.sql"]
  .map((name) => path.join(ROOT, "migrations", name));
const NOW = Date.parse("2026-07-14T20:00:00.000Z");
const ACCESS_SECRET = "order-access-signing-secret-at-least-thirty-two-bytes";
const DOWNLOAD_SECRET = "download-signing-secret-at-least-thirty-two-bytes";
const FIXTURE_PRODUCT = Object.freeze({
  contentType: "application/pdf",
  customerFilename: "Customer Delivery Fixture.pdf",
  productSlug: "customer-delivery-fixture",
  r2ObjectKey: "test-fixtures/customer-delivery-fixture/product.pdf"
});
const DELIVERY_PRODUCTS = Object.freeze({ [FIXTURE_PRODUCT.productSlug]: FIXTURE_PRODUCT });
const PDF = new TextEncoder().encode("%PDF-1.7\nCustomer delivery fixture\n%%EOF\n");
let sequence = 0;

async function main() {
  const modules = {
    access: await load("functions/_lib/order-access.mjs"),
    accessPage: await load("functions/_lib/order-access-page.mjs"),
    delivery: await load("functions/_lib/order-delivery.mjs"),
    download: await load("functions/_lib/download-route.mjs"),
    fulfillment: await load("functions/_lib/order-fulfillment.mjs"),
    orders: await load("functions/_lib/orders-d1.mjs"),
    ownerOrders: await load("functions/_lib/owner-orders.mjs"),
    stripeWebhook: await load("functions/_lib/stripe-webhook.mjs")
  };
  testMigration();
  await testOutboxAndProviderRetries(modules);
  await testLegacyStationeryOutbox(modules);
  await testOrderAccessAndDownloads(modules);
  await testOwnerControlsAndAudit(modules);
  await testDuplicateStripeDelivery(modules);
  console.log("Customer delivery, recovery, and owner control tests passed.");
}

async function testLegacyStationeryOutbox(modules) {
  const { createHash } = require("node:crypto");
  for (const originalReference of [false, true]) {
    const fixture = await paidReadyFixture(modules);
    const env = deliveryEnv(fixture.d1);
    const prepared = await modules.delivery.ensureOrderDeliveryMessage(fixture.d1, env, fixture.order.id, { nowMs: NOW });
    const legacy = modules.delivery.buildOrderEmail({
      accessToken: new URL(prepared.message.accessUrl).searchParams.get("credential"),
      items: await modules.orders.getOrderItems(fixture.d1, fixture.order.id),
      order: prepared.order, origin: env.PUBLIC_SITE_ORIGIN, supportEmail: env.EMAIL_REPLY_TO,
      stationery: false, originalReference
    });
    const hash = createHash("sha256").update(JSON.stringify({
      html: legacy.html, subject: legacy.subject, tags: legacy.tags, text: legacy.text, to: legacy.to
    })).digest("hex");
    await fixture.d1.prepare("UPDATE email_outbox SET payload_hash=? WHERE id=?").bind(hash, prepared.outbox.id).run();
    let sent;
    const result = await modules.delivery.dispatchOrderEmail(fixture.d1, env, prepared.outbox.id, {
      nowMs: NOW,
      fetchImpl: async (_url, init) => { sent = JSON.parse(init.body); return Response.json({ success: true, result: { message_id: "legacy_email", queued: ["buyer@example.com"] } }); }
    });
    assert.equal(result.outbox.status, "accepted");
    assert.equal(sent.html, legacy.html);
    assert.equal(sent.subject, legacy.subject);
  }
}

function testMigration() {
  const { raw } = createDatabase();
  // Upgrade populated historical records without losing IDs or webhook references.
  const legacy = new DatabaseSync(":memory:");
  legacy.exec("PRAGMA foreign_keys=ON; CREATE TABLE orders(id INTEGER PRIMARY KEY);");
  legacy.exec(fs.readFileSync(path.join(ROOT, "migrations", "006_customer_delivery_owner_controls.sql"), "utf8"));
  legacy.exec(`INSERT INTO orders(id) VALUES(1);
    INSERT INTO order_access_credentials(id,order_id,generation,token_nonce,token_hash,created_at)
    VALUES(1,1,1,printf('%032d',1),printf('%064d',1),'now');
    INSERT INTO email_outbox(id,order_id,order_access_credential_id,purpose,message_number,message_key,payload_hash,provider_idempotency_key,created_at,updated_at)
    VALUES(1,1,1,'delivery',1,'key',printf('%064d',1),'key','now','now');
    INSERT INTO email_webhook_events(id,provider_event_id,event_type,email_outbox_id,received_at)
    VALUES(1,'event','email.delivered',1,'now');`);
  legacy.exec(fs.readFileSync(path.join(ROOT, "migrations", "086_cloudflare_email_outbox.sql"), "utf8"));
  assert.equal(legacy.prepare("SELECT provider FROM email_outbox WHERE id=1").get().provider, "resend");
  assert.equal(legacy.prepare("SELECT email_outbox_id FROM email_webhook_events WHERE id=1").get().email_outbox_id, 1);
  assert.deepEqual(legacy.prepare("PRAGMA foreign_key_check").all(), []);
  legacy.close();
  const tables = raw.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((row) => row.name);
  for (const table of ["order_access_credentials", "email_outbox", "email_webhook_events", "owner_order_audit"]) {
    assert.ok(tables.includes(table), `${table} must exist.`);
  }
}

async function testOutboxAndProviderRetries(modules) {
  const fixture = await paidReadyFixture(modules);
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ body: init.body, url });
    return accepted("email_provider_one");
  };
  const env = deliveryEnv(fixture.d1);
  let result = await modules.delivery.deliverPaidOrderEmail(fixture.d1, env, fixture.order.id, { fetchImpl, nowMs: NOW });
  assert.equal(result.outbox.status, "accepted");
  result = await modules.delivery.deliverPaidOrderEmail(fixture.d1, env, fixture.order.id, { fetchImpl, nowMs: NOW + 1000 });
  assert.equal(result.duplicate, true, "A repeated logical delivery must return the existing message.");
  assert.equal(calls.length, 1, "An accepted message must not be submitted twice.");
  assert.equal(await count(fixture.d1, "email_outbox"), 1);
  const access = await fixture.d1.prepare("SELECT * FROM order_access_credentials").first();
  assert.match(access.token_hash, /^[a-f0-9]{64}$/);
  assert.equal(Object.values(access).some((value) => String(value).startsWith("oa1.")), false, "The raw order-access credential must not be stored.");
  const payload = JSON.parse(calls[0].body);
  assert.deepEqual(payload.from, { name: "Tobacco Road Games", address: "orders@tobaccoroadgames.com" });
  assert.equal(payload.reply_to, "support@example.com");
  assert.match(payload.text, /DELIVERY-/);
  for (const copy of [payload.subject, payload.text, payload.html]) {
    assert.doesNotMatch(copy, /\bTRG\b/i, "Customer correspondence must spell out Tobacco Road Games.");
  }
  assert.match(payload.text, /Customer Delivery Fixture/);
  assert.match(payload.text, /\$4\.00/);
  assert.match(payload.html, /Access your downloads/);
  assert.match(payload.html, /assets\/email\/tobacco-road-games-logo\.png/);
  assert.doesNotMatch(payload.html, /tracking|marketing/i);
  assert.equal((payload.html.match(/<img\b/gi) || []).length, 1);

  const retryFixture = await paidReadyFixture(modules);
  const retryCalls = [];
  let failFirst = true;
  const retryFetch = async (url, init) => {
    retryCalls.push({ body: init.body });
    if (failFirst) {
      failFirst = false;
      return json({ success: false }, 429);
    }
    return accepted("email_provider_retry_same_message");
  };
  result = await modules.delivery.deliverPaidOrderEmail(retryFixture.d1, deliveryEnv(retryFixture.d1), retryFixture.order.id, { fetchImpl: retryFetch, nowMs: NOW });
  assert.equal(result.retryable, true);
  assert.equal(result.outbox.status, "delayed");
  result = await modules.delivery.deliverPaidOrderEmail(retryFixture.d1, deliveryEnv(retryFixture.d1), retryFixture.order.id, { fetchImpl: retryFetch, nowMs: NOW + 1000 });
  assert.equal(result.outbox.status, "accepted");
  assert.equal(retryCalls.length, 2);
  assert.equal(retryCalls[0].body, retryCalls[1].body, "Retries must reuse the exact provider payload.");
  assert.equal(await count(retryFixture.d1, "email_outbox"), 1);

  const expiredFixture = await paidReadyFixture(modules);
  let expiredCalls = 0;
  const indeterminateFetch = async () => { expiredCalls += 1; throw new Error("connection lost"); };
  result = await modules.delivery.deliverPaidOrderEmail(expiredFixture.d1, deliveryEnv(expiredFixture.d1), expiredFixture.order.id, { fetchImpl: indeterminateFetch, nowMs: NOW });
  assert.equal(result.retryable, false);
  result = await modules.delivery.deliverPaidOrderEmail(expiredFixture.d1, deliveryEnv(expiredFixture.d1), expiredFixture.order.id, { fetchImpl: indeterminateFetch, nowMs: NOW + 23 * 60 * 60 * 1000 });
  assert.equal(result.outbox.status, "failed");
  assert.equal(expiredCalls, 1, "An uncertain send must never be automatically repeated.");

  const concurrent = await paidReadyFixture(modules);
  const prepared = await modules.delivery.ensureOrderDeliveryMessage(concurrent.d1, deliveryEnv(concurrent.d1), concurrent.order.id, { nowMs: NOW });
  let submissions = 0;
  const options = { nowMs: NOW, fetchImpl: async () => { submissions++; return accepted("concurrent"); } };
  await Promise.all([1, 2].map(() => modules.delivery.dispatchOrderEmail(concurrent.d1, deliveryEnv(concurrent.d1), prepared.outbox.id, options)));
  assert.equal(submissions, 1, "Concurrent dispatches must claim the outbox only once.");

  const legacy = await paidReadyFixture(modules);
  const old = await modules.delivery.ensureOrderDeliveryMessage(legacy.d1, deliveryEnv(legacy.d1), legacy.order.id, { nowMs: NOW });
  await legacy.d1.prepare("UPDATE email_outbox SET provider='resend' WHERE id=?").bind(old.outbox.id).run();
  const refused = await modules.delivery.dispatchOrderEmail(legacy.d1, deliveryEnv(legacy.d1), old.outbox.id, options);
  assert.equal(refused.errorCode, "legacy_provider_requires_review");
  assert.equal(submissions, 1, "Legacy messages must not be silently sent through Cloudflare.");
}

async function testOrderAccessAndDownloads(modules) {
  const fixture = await paidReadyFixture(modules);
  const access = await modules.access.ensureActiveOrderAccessCredential(fixture.d1, fixture.order, ACCESS_SECRET, { nowMs: NOW });
  const env = { ...deliveryEnv(fixture.d1), DOWNLOAD_SIGNING_SECRET: DOWNLOAD_SECRET };
  let response = await modules.accessPage.handleOrderAccessPage(
    new Request(`https://staging.example/store/order-access?credential=${encodeURIComponent(access.token)}`), env, { nowMs: NOW }
  );
  assert.equal(response.status, 200, "The emailed link must work without a checkout cookie.");
  assert.equal(response.headers.get("set-cookie"), null);
  const html = await response.text();
  assert.match(html, /Download Customer Delivery Fixture\.pdf/);
  const match = html.match(/\/store\/download\?credential=([^"&]+)/);
  assert.ok(match);
  response = await modules.download.handleAuthorizedDownload(
    new Request(`https://staging.example/store/download?credential=${match[1]}`),
    { DOWNLOAD_SIGNING_SECRET: DOWNLOAD_SECRET, TRG_ORDERS: fixture.d1, TRG_PRODUCTS: bucket() },
    { deliveryProducts: DELIVERY_PRODUCTS, nowMs: NOW + 1000 }
  );
  assert.equal(response.status, 200);
  const bytes = new Uint8Array(await response.arrayBuffer());
  assert.equal(bytes.length, PDF.length);
  assert.equal(new TextDecoder().decode(bytes.slice(0, 8)), "%PDF-1.7");

  const altered = `${access.token.slice(0, -1)}${access.token.endsWith("A") ? "B" : "A"}`;
  response = await modules.accessPage.handleOrderAccessPage(new Request(`https://staging.example/store/order-access?credential=${altered}`), env, { nowMs: NOW });
  assert.equal(response.status, 403);
  await modules.access.revokeOrderAccessCredentials(fixture.d1, fixture.order.id, { nowMs: NOW + 2000 });
  response = await modules.accessPage.handleOrderAccessPage(new Request(`https://staging.example/store/order-access?credential=${encodeURIComponent(access.token)}`), env, { nowMs: NOW + 3000 });
  assert.equal(response.status, 403, "Revoked order access must remain blocked.");
}

async function testOwnerControlsAndAudit(modules) {
  const fixture = await paidReadyFixture(modules);
  const env = { ...deliveryEnv(fixture.d1), DOWNLOAD_SIGNING_SECRET: DOWNLOAD_SECRET, TRG_PRODUCTS: bucket() };
  const ownerOptions = { deliveryProducts: DELIVERY_PRODUCTS, nowMs: NOW };
  await modules.delivery.deliverPaidOrderEmail(fixture.d1, env, fixture.order.id, { fetchImpl: async () => accepted("owner_initial"), nowMs: NOW });
  let response = await modules.ownerOrders.handleOwnerOrdersRequest(new Request(`https://staging.example/owner/api/orders?query=${fixture.order.public_id}`), env, ownerOptions);
  assert.equal(response.status, 200);
  let body = await response.json();
  assert.equal(body.orders[0].publicId, fixture.order.public_id);
  assert.equal(body.orders[0].paymentStatus, "paid");
  assert.equal(body.orders[0].entitlements.length, 1);

  const ownerFetch = async () => accepted("owner_intentional_resend");
  response = await ownerMutation(modules.ownerOrders, env, fixture.order.public_id, "resend_delivery", { ...ownerOptions, fetchImpl: ownerFetch });
  assert.equal(response.status, 200);
  assert.equal(await count(fixture.d1, "email_outbox"), 2, "An intentional owner resend creates exactly one new logical message.");
  response = await ownerMutation(modules.ownerOrders, env, fixture.order.public_id, "repair_fulfillment", ownerOptions);
  assert.equal(response.status, 200);
  response = await ownerMutation(modules.ownerOrders, env, fixture.order.public_id, "revoke_access", ownerOptions);
  assert.equal(response.status, 200);
  response = await ownerMutation(modules.ownerOrders, env, fixture.order.public_id, "regenerate_access", ownerOptions);
  assert.equal(response.status, 200);
  assert.ok(await count(fixture.d1, "owner_order_audit") >= 5, "Lookups and owner mutations must be audited.");

  const unpaid = await orderFixture(modules.orders, false);
  const unpaidEnv = { ...env, TRG_ORDERS: unpaid.d1 };
  response = await ownerMutation(modules.ownerOrders, unpaidEnv, unpaid.order.public_id, "repair_fulfillment", ownerOptions);
  assert.equal(response.status, 409, "Owner repair must reject an unpaid order.");
  assert.equal(await count(unpaid.d1, "download_entitlements"), 0);
  assert.equal((await unpaid.d1.prepare("SELECT outcome FROM owner_order_audit").first()).outcome, "rejected");
}

async function testDuplicateStripeDelivery(modules) {
  const fixture = await orderFixture(modules.orders, false);
  const event = stripeEvent(fixture.order);
  let providerCalls = 0;
  const env = {
    ...deliveryEnv(fixture.d1),
    PAYMENT_PIPELINE_STAGE: "staging",
    EMAIL_DELIVERY_ENABLED: "true",
    STRIPE_WEBHOOK_SECRET: "whsec_stripe_delivery_test",
    TRG_PRODUCTS: bucket()
  };
  const send = async () => {
    const raw = JSON.stringify(event);
    const timestamp = Math.floor(NOW / 1000);
    const signature = await stripeSignature(raw, env.STRIPE_WEBHOOK_SECRET, timestamp);
    return modules.stripeWebhook.handleStripeWebhookRequest(new Request("https://staging.example/api/stripe/webhook", {
      body: raw, headers: { "stripe-signature": signature }, method: "POST"
    }), env, {
      deliveryProducts: DELIVERY_PRODUCTS,
      deliveryFetchImpl: async () => { providerCalls += 1; return json({ id: "stripe_delivery_email" }, 200); },
      nowMs: NOW
    });
  };
  let response = await send();
  assert.equal(response.status, 200);
  response = await send();
  assert.equal(response.status, 200);
  assert.equal(providerCalls, 1, "Duplicate Stripe delivery must not create a duplicate provider message.");
  assert.equal(await count(fixture.d1, "email_outbox"), 1);
  assert.equal(await count(fixture.d1, "download_entitlements"), 1);
  assert.equal(await count(fixture.d1, "webhook_events"), 1);
}

async function paidReadyFixture(modules) {
  const fixture = await orderFixture(modules.orders, true);
  const repaired = await modules.fulfillment.repairPaidOrderFulfillment(fixture.d1, bucket(), fixture.order.id, { deliveryProducts: DELIVERY_PRODUCTS, nowMs: NOW });
  assert.equal(repaired.ready, true);
  fixture.order = repaired.order;
  return fixture;
}

async function orderFixture(orders, paid) {
  sequence += 1;
  const { d1 } = createDatabase();
  const suffix = String(sequence).padStart(4, "0");
  let order = await orders.createPendingOrder(d1, {
    checkoutAttemptId: `trgca_10000000-0000-4000-8000-${suffix.padStart(12, "0")}`,
    checkoutRequestHash: String(sequence).padStart(64, "0"), currency: "USD",
    customerEmail: "buyer@example.com", customerEmailHash: `hash-${suffix}`,
    customerEmailNormalized: "buyer@example.com", publicId: `TRG-DELIVERY-${suffix}`,
    subtotalCents: 400, totalCents: 400
  }, [{ authorSlugsJson: '["rv-sawyer"]', currency: "USD", effectiveUnitPriceCents: 400, lastUpdatedSnapshot: "2026-07-01", lineTotalCents: 400, listPriceCents: 400, primaryAuthorSlug: "rv-sawyer", productSlug: FIXTURE_PRODUCT.productSlug, productTitleSnapshot: "Customer Delivery Fixture", quantity: 1, versionSnapshot: "1.0" }]);
  order = await orders.attachStripeCheckoutSession(d1, order.id, { id: `cs_test_delivery_${suffix}`, url: `https://checkout.stripe.com/${suffix}` }, { updatedAt: new Date(NOW).toISOString() });
  if (paid) {
    order = await orders.updateOrderPaymentStatus(d1, order.id, { paidAt: new Date(NOW).toISOString(), paymentStatus: "paid", stripePaymentIntentId: `pi_test_delivery_${suffix}` });
  }
  return { d1, order };
}

function deliveryEnv(d1) {
  return { ORDER_ACCESS_SIGNING_SECRET: ACCESS_SECRET, PUBLIC_SITE_ORIGIN: "https://staging.example", CLOUDFLARE_ACCOUNT_ID: "0123456789abcdef0123456789abcdef", CLOUDFLARE_EMAIL_API_TOKEN: "re_test_delivery", EMAIL_REPLY_TO: "support@example.com", TRG_ORDERS: d1 };
}

function bucket() {
  return { async get(key) { return key === FIXTURE_PRODUCT.r2ObjectKey ? { body: PDF, size: PDF.length } : null; }, async head(key) { return key === FIXTURE_PRODUCT.r2ObjectKey ? { size: PDF.length } : null; } };
}

async function ownerMutation(handler, env, publicOrderId, action, options = {}) {
  return handler.handleOwnerOrdersRequest(new Request("https://staging.example/owner/api/orders", { body: JSON.stringify({ action, publicOrderId }), headers: { "content-type": "application/json", origin: "https://staging.example" }, method: "POST" }), env, {
    deliveryProducts: options.deliveryProducts,
    fetchImpl: options.fetchImpl,
    nowMs: NOW
  });
}

function stripeEvent(order) {
  return { api_version: "2026-06-24.dahlia", created: Math.floor(NOW / 1000), data: { object: { amount_total: 400, currency: "usd", id: order.stripe_checkout_session_id, livemode: false, metadata: { trg_checkout_attempt_id: order.checkout_attempt_id, trg_order_id: String(order.id), trg_order_public_id: order.public_id }, object: "checkout.session", payment_intent: "pi_test_stripe_delivery", payment_status: "paid", ui_mode: "hosted_page" } }, id: "evt_test_delivery_duplicate", livemode: false, object: "event", type: "checkout.session.completed" };
}

async function stripeSignature(raw, secret, timestamp) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { hash: "SHA-256", name: "HMAC" }, false, ["sign"]);
  const value = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${raw}`)));
  return `t=${timestamp},v1=${Buffer.from(value).toString("hex")}`;
}

function createDatabase() {
  const raw = new DatabaseSync(":memory:"); raw.exec("PRAGMA foreign_keys=ON;"); for (const migration of MIGRATIONS) raw.exec(fs.readFileSync(migration, "utf8")); return { d1: adapter(raw), raw };
}

function adapter(raw) {
  return { async batch(statements) { raw.exec("BEGIN IMMEDIATE"); try { const results=[]; for (const statement of statements) results.push(await statement.run()); raw.exec("COMMIT"); return results; } catch(error) { raw.exec("ROLLBACK"); throw error; } }, prepare(sql) { return prepared(raw.prepare(sql)); } };
}

function prepared(statement, values=[]) {
  return { all() { return Promise.resolve({ results: statement.all(...values) }); }, bind(...next) { return prepared(statement, next); }, first() { return Promise.resolve(statement.get(...values)||null); }, run() { const result=statement.run(...values); return Promise.resolve({ meta: { changes:Number(result.changes||0), last_row_id:Number(result.lastInsertRowid||0) } }); } };
}

async function count(d1, table) { return Number((await d1.prepare(`SELECT COUNT(*) AS count FROM ${table}`).first()).count); }
function accepted(id) { return json({ success: true, result: { message_id: id, queued: ["buyer@example.com"] } }, 200); }
function json(body, status) { return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" }, status }); }
function load(relative) { return import(pathToFileURL(path.join(ROOT, relative)).href); }

main().catch((error) => { console.error(error); process.exitCode = 1; });
