import {
  getSessionFromRequest,
  validateSameOriginRequest,
  validateSessionCsrf,
} from "./account-auth.mjs";
import { resolveCreatorMembershipIdentity } from "./creator-identity-selection.mjs";
import {
  getCreatorPlateboardAds,
  getCreatorPlateboardIntervalSeconds,
  getCreatorPlateboardVisualTestAdKeys,
} from "./creator-plateboard.mjs";
import { buildCreatorPlateboardSchedule } from "../../assets/js/creator-plateboard-schedule.mjs";

export const PLATEBOARD_AD_SPEC = Object.freeze({
  width: 1200,
  height: 300,
  aspectRatio: "4:1",
  maxBytes: 2 * 1024 * 1024,
  acceptedTypes: ["image/png", "image/jpeg", "image/webp"],
  recommendedSafeMargin: 30,
  animation: "static",
});

export async function handleCreatorPlateboardAdvertisingRequest(request, env = {}, options = {}) {
  const database = options.database || env.TRG_ORDERS;
  const session = await (options.getSession || ((req, bindings) => getSessionFromRequest(req, bindings)))(request, env);
  if (!session.valid) return json({ error: { message: "Sign in to manage Creator advertising." } }, 401);

  const requestedCreator = new URL(request.url).searchParams.get("creator") || "";
  const selection = await resolveCreatorMembershipIdentity(database, {
    userId: session.user.id,
    requestedCreator,
  });
  const creator = selection.creator;
  if (!creator) return json({ error: { message: selection.ambiguous ? "Choose the Creator identity you want to manage." : "Creator advertising access is unavailable." } }, selection.ambiguous ? 409 : 403);
  if (creator.marketplace_status !== "approved") return json({ error: { message: "Only approved Creator identities can submit plateboard advertisements." } }, 403);

  if (["restricted", "suspended"].includes(creator.registration_status) || (creator.closure_state && creator.closure_state !== "active")) {
    return json({ error: { message: "Creator advertising is unavailable while this Creator account is restricted, suspended, or closed." } }, 403);
  }

  if (request.method === "GET") return json(await getCreatorPlateboardAdvertising(database, creator.id, env, options));
  if (!validateSameOriginRequest(request) || !(await validateSessionCsrf(request, session)).valid) {
    return json({ error: { message: "The advertising request could not be verified." } }, 403);
  }

  try {
    if (request.headers.get("content-type")?.includes("multipart/form-data")) {
      const result = await uploadPlateboardAd(request, database, env.TRG_PRODUCTS, creator, session, options);
      return json(result, 201);
    }
    const body = await request.json();
    if (body.action === "submit") return json(await submitPlateboardAd(database, creator.id, body.adId, { ...options, actorId: session.user.id }));
    if (body.action === "remove") return json(await removePlateboardAd(database, creator.id, body.adId, { ...options, actorId: session.user.id }));
    return json({ error: { message: "Advertising action is invalid." } }, 400);
  } catch (error) {
    return json({ error: { message: error.message || "The advertising request could not be completed." } }, 409);
  }
}

export async function handleCreatorPlateboardAdvertisingPreviewRequest(request, env = {}, options = {}) {
  const database = options.database || env.TRG_ORDERS;
  const session = await (options.getSession || ((req, bindings) => getSessionFromRequest(req, bindings)))(request, env);
  if (!session.valid) return new Response("Sign in required.", { status: 401 });
  const requestedCreator = new URL(request.url).searchParams.get("creator") || "";
  const selection = await resolveCreatorMembershipIdentity(database, { userId: session.user.id, requestedCreator });
  if (!selection.creator) return new Response("Creator access is unavailable.", { status: selection.ambiguous ? 409 : 403 });
  const ad = await database.prepare("SELECT staging_key,public_object_key,content_type,state FROM creator_plateboard_ads WHERE id=? AND creator_id=?").bind(String(options.adId || ""), selection.creator.id).first();
  if (!ad || ["removed", "superseded"].includes(ad.state)) return new Response("Not found.", { status: 404 });
  const key = ad.state === "approved" ? ad.public_object_key : ad.staging_key;
  if (!key) return new Response("Not found.", { status: 404 });
  const object = await env.TRG_PRODUCTS?.get(key);
  if (!object) return new Response("Not found.", { status: 404 });
  return new Response(object.body, { headers: {
    "cache-control": "private, no-store",
    "content-type": ad.content_type,
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
  } });
}

export async function getCreatorPlateboardAdvertising(database, creatorId, env = {}, options = {}) {
  const ads = await rows(database.prepare("SELECT id,creator_id,replaces_ad_id,alt_text,original_filename,normalized_filename,content_type,width,height,size_bytes,state,created_at,updated_at,submitted_at,validated_at,removed_at FROM creator_plateboard_ads WHERE creator_id=? AND state<>'superseded' ORDER BY created_at DESC LIMIT 10").bind(creatorId));
  const feed = await getCreatorPlateboardAds(database);
  const visualTestAdKeys = await getCreatorPlateboardVisualTestAdKeys(database, feed);
  const configuredInterval = getCreatorPlateboardIntervalSeconds(env.CREATOR_PLATEBOARD_ENTRY_INTERVAL_SECONDS);
  const regularAdsCount = feed.length - visualTestAdKeys.length;
  const intervalSeconds = regularAdsCount
    ? Math.min(configuredInterval, Math.max(1, Math.floor(12 * 60 * 60 / regularAdsCount)))
    : configuredInterval;
  const date = new Date(options.nowMs || Date.now());
  const daily = buildCreatorPlateboardSchedule(feed, { date, intervalSeconds, visualTestAdKeys });
  const schedule = daily.schedule.filter(item => item.creatorId === creatorId).map(item => ({
    appearance: item.appearance,
    startsAt: new Date(item.startsAtMs).toISOString(),
  }));
  return {
    spec: PLATEBOARD_AD_SPEC,
    creatorId,
    date: daily.date,
    intervalSeconds,
    capacityExceeded: daily.capacityExceeded,
    ads: ads.map(ad => ({
      ...ad,
      previewUrl: `/api/creator/plateboard-advertising-preview/${encodeURIComponent(ad.id)}?creator=${encodeURIComponent(creatorId)}`,
    })),
    schedule,
  };
}

export async function uploadPlateboardAd(request, database, bucket, creator, session, options = {}) {
  if (!bucket?.put) throw new Error("Private Creator storage is unavailable.");
  const form = await request.formData();
  const file = form.get("file");
  const altText = String(form.get("altText") || "").trim().slice(0, 300);
  if (!(file instanceof File) || file.size < 1 || file.size > PLATEBOARD_AD_SPEC.maxBytes) throw new Error("Choose a static PNG, JPG, or WebP advertisement no larger than 2 MB.");
  if (!altText) throw new Error("Add alternative text for members who use screen readers.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const image = inspectStaticImage(bytes);
  if (!image || image.type !== file.type) throw new Error("The file contents must match a static PNG, JPG, or WebP image.");
  if (image.width !== PLATEBOARD_AD_SPEC.width || image.height !== PLATEBOARD_AD_SPEC.height) throw new Error("Creator advertisements must be exactly 1200 × 300 pixels (4:1). The image will not be cropped or stretched.");

  const open = await database.prepare("SELECT id,state FROM creator_plateboard_ads WHERE creator_id=? AND state IN ('draft','pending') ORDER BY created_at DESC LIMIT 1").bind(creator.id).first();
  if (open?.state === "pending") throw new Error("An advertisement is already awaiting approval. Remove it from review before uploading a replacement.");
  const current = await database.prepare("SELECT id FROM creator_plateboard_ads WHERE creator_id=? AND state='approved' ORDER BY validated_at DESC LIMIT 1").bind(creator.id).first();
  const id = crypto.randomUUID();
  const normalizedFilename = normalizeFilename(file.name, image.type);
  const stagingKey = `creator-plateboard-staging/${creator.id}/${id}/${normalizedFilename}`;
  const now = new Date(options.nowMs || Date.now()).toISOString();
  await bucket.put(stagingKey, bytes, {
    httpMetadata: { contentType: image.type },
    customMetadata: { creatorId: creator.id, adId: id, scanState: "pending" },
  });
  try {
    await database.batch([
      database.prepare("UPDATE creator_plateboard_ads SET state='superseded',updated_at=? WHERE creator_id=? AND state='draft'").bind(now, creator.id),
      database.prepare("INSERT INTO creator_plateboard_ads(id,creator_id,replaces_ad_id,alt_text,original_filename,normalized_filename,content_type,width,height,size_bytes,staging_key,state,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,'draft',?,?)").bind(id, creator.id, current?.id || open?.id || null, altText, String(file.name).slice(0, 255), normalizedFilename, image.type, image.width, image.height, file.size, stagingKey, now, now),
      auditStatement(database, { creatorId: creator.id, adId: id, actorId: session.user.id, action: "plateboard_ad_uploaded", context: { contentType: image.type, width: image.width, height: image.height, sizeBytes: file.size }, now }),
    ]);
  } catch (error) {
    try { await bucket.delete?.(stagingKey); } catch {}
    throw error;
  }
  return { ok: true, id, state: "draft", previewUrl: `/api/creator/plateboard-advertising-preview/${encodeURIComponent(id)}?creator=${encodeURIComponent(creator.id)}` };
}

export async function submitPlateboardAd(database, creatorId, adId, options = {}) {
  const now = new Date(options.nowMs || Date.now()).toISOString();
  const ad = await database.prepare("SELECT id FROM creator_plateboard_ads WHERE id=? AND creator_id=? AND state='draft'").bind(String(adId || ""), creatorId).first();
  if (!ad) throw new Error("Upload a valid advertisement preview before submitting it.");
  await database.batch([
    database.prepare("UPDATE creator_plateboard_ads SET state='pending',submitted_at=?,updated_at=? WHERE id=? AND creator_id=? AND state='draft'").bind(now, now, ad.id, creatorId),
    auditStatement(database, { creatorId, adId: ad.id, actorId: options.actorId || "", action: "plateboard_ad_submitted", context: {}, now }),
  ]);
  return { ok: true, state: "pending" };
}

export async function removePlateboardAd(database, creatorId, adId, options = {}) {
  const ad = await database.prepare("SELECT id,state FROM creator_plateboard_ads WHERE id=? AND creator_id=? AND state IN ('draft','pending','approved')").bind(String(adId || ""), creatorId).first();
  if (!ad) throw new Error("This advertisement is no longer active.");
  const now = new Date(options.nowMs || Date.now()).toISOString();
  await database.batch([
    database.prepare("UPDATE creator_plateboard_ads SET state='removed',removed_at=?,updated_at=? WHERE id=? AND creator_id=? AND state IN ('draft','pending','approved')").bind(now, now, ad.id, creatorId),
    auditStatement(database, { creatorId, adId: ad.id, actorId: options.actorId || "", action: "plateboard_ad_removed", context: { priorState: ad.state }, now }),
  ]);
  return { ok: true, state: "removed" };
}

export async function approvePlateboardAd(database, bucket, adId, { actorId = "owner", nowMs = Date.now() } = {}) {
  const ad = await database.prepare("SELECT * FROM creator_plateboard_ads WHERE id=? AND state='pending'").bind(String(adId)).first();
  if (!ad) throw new Error("Advertisement is not awaiting approval.");
  const object = await bucket?.get(ad.staging_key);
  if (!object) throw new Error("The private staged advertisement is missing.");
  const key = `creator-plateboard-ads/${ad.creator_id}/${ad.id}/${ad.normalized_filename}`;
  await bucket.put(key, object.body, { httpMetadata: { contentType: ad.content_type, cacheControl: "public, max-age=3600" }, customMetadata: { creatorId: ad.creator_id, adId: ad.id } });
  const now = new Date(nowMs).toISOString();
  await database.batch([
    database.prepare("UPDATE creator_plateboard_ads SET state='superseded',updated_at=? WHERE creator_id=? AND state='approved' AND id<>?").bind(now, ad.creator_id, ad.id),
    database.prepare("UPDATE creator_plateboard_ads SET state='approved',public_object_key=?,validated_at=?,updated_at=? WHERE id=? AND state='pending'").bind(key, now, now, ad.id),
    auditStatement(database, { creatorId: ad.creator_id, adId: ad.id, actorId, actorType: "operator", action: "plateboard_ad_approved", context: {}, now }),
  ]);
  return { ok: true, state: "approved" };
}

export async function rejectPlateboardAd(database, adId, { actorId = "owner", nowMs = Date.now() } = {}) {
  const ad = await database.prepare("SELECT id,creator_id FROM creator_plateboard_ads WHERE id=? AND state='pending'").bind(String(adId)).first();
  if (!ad) throw new Error("Advertisement is not awaiting approval.");
  const now = new Date(nowMs).toISOString();
  await database.batch([
    database.prepare("UPDATE creator_plateboard_ads SET state='rejected',validated_at=?,updated_at=? WHERE id=? AND state='pending'").bind(now, now, ad.id),
    auditStatement(database, { creatorId: ad.creator_id, adId: ad.id, actorId, actorType: "operator", action: "plateboard_ad_rejected", context: {}, now }),
  ]);
  return { ok: true, state: "rejected" };
}

export function inspectStaticImage(bytes) {
  const png = [137,80,78,71,13,10,26,10].every((value, index) => bytes[index] === value);
  if (png) return inspectPng(bytes);
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return inspectJpeg(bytes);
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return inspectWebp(bytes);
  return null;
}

function inspectPng(bytes) {
  let offset = 8, width = 0, height = 0, hasData = false, hasEnd = false;
  while (offset + 12 <= bytes.length) {
    const length = readU32(bytes, offset);
    const type = ascii(bytes, offset + 4, offset + 8);
    if (length > bytes.length - offset - 12) return null;
    if (["acTL", "fcTL", "fdAT"].includes(type)) return null;
    if (type === "IHDR") {
      if (length !== 13 || width) return null;
      width = readU32(bytes, offset + 8);
      height = readU32(bytes, offset + 12);
    }
    if (type === "IDAT") hasData = true;
    offset += length + 12;
    if (type === "IEND") { hasEnd = length === 0; break; }
  }
  return hasEnd && hasData && offset === bytes.length && width && height ? { type: "image/png", width, height } : null;
}

function inspectJpeg(bytes) {
  let offset = 2, dimensions = null, hasScan = false;
  while (offset + 2 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xd9) return hasScan && dimensions && offset === bytes.length ? { type: "image/jpeg", ...dimensions } : null;
    if (marker === 0xda) {
      if (offset + 2 > bytes.length) return null;
      const length = (bytes[offset] << 8) | bytes[offset + 1];
      if (length < 2 || offset + length > bytes.length || !dimensions) return null;
      offset += length;
      hasScan = true;
      while (offset + 1 < bytes.length) {
        if (bytes[offset] !== 0xff) { offset++; continue; }
        let markerOffset = offset + 1;
        while (bytes[markerOffset] === 0xff) markerOffset++;
        const scanMarker = bytes[markerOffset];
        if (scanMarker === 0x00 || (scanMarker >= 0xd0 && scanMarker <= 0xd7)) { offset = markerOffset + 1; continue; }
        offset = markerOffset - 1;
        break;
      }
      continue;
    }
    if (marker === 0x00 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.length) return null;
    const length = (bytes[offset] << 8) | bytes[offset + 1];
    if (length < 2 || offset + length > bytes.length) return null;
    if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)) {
      if (length < 8) return null;
      dimensions = { height: (bytes[offset + 3] << 8) | bytes[offset + 4], width: (bytes[offset + 5] << 8) | bytes[offset + 6] };
    }
    offset += length;
  }
  return null;
}

function inspectWebp(bytes) {
  let offset = 12, dimensions = null;
  while (offset + 8 <= bytes.length) {
    const type = ascii(bytes, offset, offset + 4), length = readU32le(bytes, offset + 4), start = offset + 8;
    if (length > bytes.length - start) return null;
    if (type === "ANIM" || type === "ANMF") return null;
    if (type === "VP8X") {
      if (length < 10 || (bytes[start] & 0x02)) return null;
      dimensions = { width: 1 + readU24le(bytes, start + 4), height: 1 + readU24le(bytes, start + 7) };
    } else if (type === "VP8 ") {
      if (length < 10 || bytes[start + 3] !== 0x9d || bytes[start + 4] !== 0x01 || bytes[start + 5] !== 0x2a) return null;
      dimensions = { width: readU16le(bytes, start + 6) & 0x3fff, height: readU16le(bytes, start + 8) & 0x3fff };
    } else if (type === "VP8L") {
      if (length < 5 || bytes[start] !== 0x2f) return null;
      dimensions = { width: 1 + bytes[start + 1] + ((bytes[start + 2] & 0x3f) << 8), height: 1 + (bytes[start + 2] >> 6) + (bytes[start + 3] << 2) + ((bytes[start + 4] & 0x0f) << 10) };
    }
    offset = start + length + (length & 1);
  }
  return offset === bytes.length && dimensions ? { type: "image/webp", ...dimensions } : null;
}

function normalizeFilename(filename, type) {
  const extension = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }[type];
  const base = String(filename || "advertisement").replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "advertisement";
  return `${base}.${extension}`;
}

function auditStatement(database, { creatorId, adId, actorId, actorType = "creator", action, context, now }) {
  return database.prepare("INSERT INTO advertising_audit(creator_id,creative_id,actor_type,actor_id,action,context_json,created_at) VALUES(?,?,?,?,?,?,?)")
    .bind(creatorId, adId, actorType, actorId, action, JSON.stringify(context), now);
}

function readU32(bytes, offset) { return bytes[offset] * 0x1000000 + (bytes[offset + 1] << 16) + (bytes[offset + 2] << 8) + bytes[offset + 3]; }
function readU32le(bytes, offset) { return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24); }
function readU24le(bytes, offset) { return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16); }
function readU16le(bytes, offset) { return bytes[offset] | (bytes[offset + 1] << 8); }
function ascii(bytes, start, end) { return String.fromCharCode(...bytes.subarray(start, end)); }
async function rows(statement) { const result = await statement.all(); return result.results || []; }
function json(value, status = 200) { return Response.json(value, { status, headers: { "cache-control": "private, no-store" } }); }
