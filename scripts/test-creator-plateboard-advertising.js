const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { deflateSync } = require("node:zlib");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..");
const migration = fs.readFileSync(path.join(root, "ops/releases/creator-plateboard-advertising-083/creator-plateboard-advertising-083.sql"), "utf8");
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buffer) { let c = 0xffffffff; for (const byte of buffer) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function pngChunk(type, data) { const name = Buffer.from(type), length = Buffer.alloc(4); length.writeUInt32BE(data.length); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([name, data]))); return Buffer.concat([length, name, data, crc]); }
function samplePng(width = 1200, height = 300) {
  const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 6;
  const raw = Buffer.alloc(height * (width * 4 + 1));
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), pngChunk("IHDR", header), pngChunk("IDAT", deflateSync(raw)), pngChunk("IEND", Buffer.alloc(0))]);
}
function sampleJpeg(width = 1200, height = 300) {
  const frame = Buffer.alloc(13); frame.writeUInt16BE(13, 0); frame[2] = 8; frame.writeUInt16BE(height, 3); frame.writeUInt16BE(width, 5); frame[7] = 1; frame[8] = 1; frame[9] = 0x11; frame[10] = 0;
  const scan = Buffer.from([0xff,0xda,0x00,0x08,1,1,0,0,63,0,0x35,0xff,0xd9]);
  return Buffer.concat([Buffer.from([0xff,0xd8,0xff,0xc0]), frame, scan]);
}
function sampleWebp(width = 1200, height = 300) {
  const bytes = Buffer.alloc(30); bytes.write("RIFF", 0); bytes.write("WEBP", 8); bytes.write("VP8X", 12); bytes.writeUInt32LE(10, 16);
  const w = width - 1, h = height - 1; bytes[24] = w & 255; bytes[25] = (w >> 8) & 255; bytes[26] = (w >> 16) & 255; bytes[27] = h & 255; bytes[28] = (h >> 8) & 255; bytes[29] = (h >> 16) & 255;
  return bytes;
}
function d1(db) {
  return {
    prepare(sql) {
      let values = [];
      const statement = { bind(...args) { values = args; return statement; }, first() { return db.prepare(sql).get(...values) || null; }, all() { return { results: db.prepare(sql).all(...values) }; }, run() { return db.prepare(sql).run(...values); } };
      return statement;
    },
    batch(statements) { db.exec("BEGIN"); try { const result = statements.map(s => s.run()); db.exec("COMMIT"); return result; } catch (error) { db.exec("ROLLBACK"); throw error; } },
  };
}
function memoryBucket() {
  const files = new Map();
  return { files, async put(key, body, metadata = {}) { const bytes = body instanceof Uint8Array ? new Uint8Array(body) : new Uint8Array(await new Response(body).arrayBuffer()); files.set(key, { bytes, metadata }); }, async get(key) { const entry = files.get(key); return entry ? { body: entry.bytes } : null; }, async delete(key) { files.delete(key); } };
}

(async () => {
  const helper = await import(pathToFileURL(path.join(root, "functions/_lib/creator-plateboard-advertising.mjs")).href);
  const feedHelper = await import(pathToFileURL(path.join(root, "functions/_lib/creator-plateboard.mjs")).href);
  const ownerHelper = await import(pathToFileURL(path.join(root, "functions/_lib/advertising-owner.mjs")).href);
  const mediaSource = fs.readFileSync(path.join(root, "functions/creator-ad-media/[id].js"));
  const mediaRoute = await import(`data:text/javascript;base64,${mediaSource.toString("base64")}`);
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE marketplace_creators(id TEXT PRIMARY KEY, display_name TEXT, marketplace_status TEXT); CREATE TABLE creator_memberships(user_id TEXT, creator_id TEXT, permission TEXT); CREATE TABLE advertising_audit(id INTEGER PRIMARY KEY AUTOINCREMENT, creator_id TEXT, creative_id TEXT, actor_type TEXT NOT NULL, actor_id TEXT NOT NULL, action TEXT NOT NULL, context_json TEXT NOT NULL, created_at TEXT NOT NULL); CREATE TABLE creator_ad_creatives(id TEXT, creator_id TEXT, listing_id TEXT, alt_text TEXT, original_filename TEXT, normalized_filename TEXT, content_type TEXT, public_object_key TEXT, validation_state TEXT, validated_at TEXT, created_at TEXT); CREATE TABLE creator_listings(id TEXT, creator_id TEXT, lifecycle_state TEXT, publication_state TEXT, inactivity_state TEXT, owner_review_hold INTEGER, public_product_slug TEXT, source_product_slug TEXT, title TEXT); CREATE TABLE marketplace_ads(id TEXT, pool TEXT, sponsor_name TEXT, title TEXT, alt_text TEXT, creative_url TEXT, destination_url TEXT, status TEXT, approval_state TEXT, starts_at TEXT, ends_at TEXT, allocation_weight INTEGER, created_at TEXT, updated_at TEXT);");
  db.exec(migration);
  db.prepare("INSERT INTO marketplace_creators VALUES('creator-a','Sample Creator','approved')").run();
  db.prepare("INSERT INTO creator_memberships VALUES('user-a','creator-a','owner')").run();
  const database = d1(db), bucket = memoryBucket(), creator = { id: "creator-a" }, session = { user: { id: "user-a" } };
  const image = samplePng();
  assert.deepEqual(helper.inspectStaticImage(image), { type: "image/png", width: 1200, height: 300 });
  assert.deepEqual(helper.inspectStaticImage(sampleJpeg()), { type: "image/jpeg", width: 1200, height: 300 });
  assert.deepEqual(helper.inspectStaticImage(sampleWebp()), { type: "image/webp", width: 1200, height: 300 });
  assert.equal(helper.inspectStaticImage(Buffer.concat([sampleJpeg().subarray(0, -2)])), null, "truncated JPEG without EOI is rejected");
  assert.deepEqual(helper.inspectStaticImage(samplePng(1200, 240)), { type: "image/png", width: 1200, height: 240 });
  const animated = Buffer.concat([image.subarray(0, 33), pngChunk("acTL", Buffer.alloc(8)), image.subarray(33)]);
  assert.equal(helper.inspectStaticImage(animated), null, "animated PNG is rejected");

  const form = new FormData(); form.set("altText", "Full finished ad"); form.set("file", new File([image], "complete-ad.png", { type: "image/png" }));
  const wrongSize = new FormData(); wrongSize.set("altText", "Wrong size"); wrongSize.set("file", new File([samplePng(1200, 240)], "wrong-size.png", { type: "image/png" }));
  await assert.rejects(() => helper.uploadPlateboardAd(new Request("https://trg.test", { method: "POST", body: wrongSize }), database, bucket, creator, session), /exactly 1200/);
  const uploaded = await helper.uploadPlateboardAd(new Request("https://trg.test", { method: "POST", body: form }), database, bucket, creator, session, { nowMs: Date.UTC(2026, 10, 28) });
  assert.equal(uploaded.state, "draft");
  assert.equal(bucket.files.size, 1, "draft image is stored privately");
  let ads = await feedHelper.getCreatorPlateboardAds(database);
  assert.equal(ads.length, 0, "draft is absent from the public plateboard feed");

  await helper.submitPlateboardAd(database, creator.id, uploaded.id, { actorId: session.user.id, nowMs: Date.UTC(2026, 10, 28) });
  ads = await feedHelper.getCreatorPlateboardAds(database);
  assert.equal(ads.length, 0, "pending review is absent from the public plateboard feed");
  assert.equal(db.prepare("SELECT state FROM creator_plateboard_ads WHERE id=?").get(uploaded.id).state, "pending");
  const publicImage = () => mediaRoute.onRequestGet({ env: { TRG_ORDERS: database, TRG_PRODUCTS: bucket }, params: { id: uploaded.id } });
  assert.equal((await publicImage()).status, 404, "pending artwork is private");

  const ownerResponse = await ownerHelper.handleAdvertisingOwner(new Request("https://trg.test/owner/api/advertising", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "approve_plateboard_ad", adId: uploaded.id }) }), { TRG_ORDERS: database, TRG_PRODUCTS: bucket }, { nowMs: Date.UTC(2026, 10, 28) });
  assert.equal(ownerResponse.status, 200, "Owner moderation endpoint accepts the pending advertisement");
  ads = await feedHelper.getCreatorPlateboardAds(database);
  assert.equal(ads.length, 1, "approved ad enters the existing feed");
  assert.equal(ads[0].completeArtwork, 1, "approved finished artwork suppresses generated text overlays");
  assert.equal(ads[0].creativeUrl, `/creator-ad-media/${uploaded.id}`);
  const published = await publicImage();
  assert.equal(published.status, 200);
  assert.deepEqual(Buffer.from(await published.arrayBuffer()), image);
  const schedule = (await helper.getCreatorPlateboardAdvertising(database, creator.id, { CREATOR_PLATEBOARD_ENTRY_INTERVAL_SECONDS: "60" }, { nowMs: Date.UTC(2026, 10, 28) })).schedule;
  assert.equal(schedule.length, 2);
  assert.equal(new Date(schedule[1].startsAt) - new Date(schedule[0].startsAt), 12 * 60 * 60 * 1000);
  const memberSession = async () => ({ valid: true, user: { id: "user-a" } });
  const previewResponse = await helper.handleCreatorPlateboardAdvertisingPreviewRequest(new Request(`https://trg.test/api/creator/plateboard-advertising-preview/${uploaded.id}?creator=creator-a`), { TRG_ORDERS: database, TRG_PRODUCTS: bucket }, { getSession: memberSession, adId: uploaded.id });
  assert.equal(previewResponse.status, 200, "Creator can preview the stored finished image");
  assert.deepEqual(Buffer.from(await previewResponse.arrayBuffer()), image);
  const dashboardResponse = await helper.handleCreatorPlateboardAdvertisingRequest(new Request("https://trg.test/api/creator/plateboard-advertising?creator=creator-a"), { TRG_ORDERS: database, TRG_PRODUCTS: bucket, CREATOR_PLATEBOARD_ENTRY_INTERVAL_SECONDS: "60" }, { getSession: memberSession, nowMs: Date.UTC(2026, 10, 28) });
  const dashboard = await dashboardResponse.json();
  assert.equal(dashboardResponse.status, 200);
  assert.equal(dashboard.ads[0].state, "approved");
  assert.equal(dashboard.schedule.length, 2, "Creator dashboard returns both scheduled daily appearances");
  assert.equal(bucket.files.size, 2, "approval publishes a public plate copy while the private draft remains available");

  console.log("Creator plateboard advertising upload, validation, private staging, moderation, feed integration, and two-slot scheduling tests passed.");
  db.close();
})().catch(error => { console.error(error); process.exitCode = 1; });
