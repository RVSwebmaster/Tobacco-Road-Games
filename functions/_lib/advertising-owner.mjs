import { OWNER_ACTOR_ID } from "./owner-runtime.mjs";
import { approvePlateboardAd, rejectPlateboardAd } from "./creator-plateboard-advertising.mjs";

export async function handleAdvertisingOwner(request, env = {}, options = {}) {
  const db = options.database || env.TRG_ORDERS;
  if (request.method === "GET") {
    return json({
      creatives: await rows(db.prepare("SELECT c.*,l.title product_title,m.display_name creator_name FROM creator_ad_creatives c JOIN creator_listings l ON l.id=c.listing_id JOIN marketplace_creators m ON m.id=c.creator_id ORDER BY c.created_at DESC")),
      plateboardAds: await rows(db.prepare("SELECT a.*,m.display_name creator_name FROM creator_plateboard_ads a JOIN marketplace_creators m ON m.id=a.creator_id ORDER BY a.created_at DESC")),
      marketplaceAds: await rows(db.prepare("SELECT * FROM marketplace_ads ORDER BY created_at DESC")),
    });
  }

  let body = {};
  try { body = await request.json(); } catch {}
  const now = new Date(options.nowMs || Date.now()).toISOString();
  try {
    if (body.action === "accept_creative") {
      const creative = await db.prepare("SELECT * FROM creator_ad_creatives WHERE id=? AND validation_state='uploaded'").bind(String(body.creativeId)).first();
      if (!creative) throw new Error("Creative is not awaiting validation.");
      const object = await env.TRG_PRODUCTS.get(creative.staging_key);
      if (!object) throw new Error("Staged creative is missing.");
      const key = `creator-ads/${creative.creator_id}/${creative.id}/${creative.normalized_filename}`;
      await env.TRG_PRODUCTS.put(key, object.body, { httpMetadata: { contentType: creative.content_type, cacheControl: "public, max-age=3600" } });
      await db.batch([
        db.prepare("UPDATE creator_ad_creatives SET validation_state='accepted',public_object_key=?,validated_at=? WHERE id=?").bind(key, now, creative.id),
        audit(db, "creative_accepted", { creativeId: creative.id }, now),
      ]);
      return json({ ok: true });
    }
    if (body.action === "reject_creative") {
      await db.batch([
        db.prepare("UPDATE creator_ad_creatives SET validation_state='rejected',validated_at=? WHERE id=?").bind(now, String(body.creativeId)),
        audit(db, "creative_rejected", { creativeId: body.creativeId }, now),
      ]);
      return json({ ok: true });
    }
    if (body.action === "approve_plateboard_ad") return json(await approvePlateboardAd(db, env.TRG_PRODUCTS, body.adId, { actorId: OWNER_ACTOR_ID, nowMs: options.nowMs }));
    if (body.action === "reject_plateboard_ad") return json(await rejectPlateboardAd(db, body.adId, { actorId: OWNER_ACTOR_ID, nowMs: options.nowMs }));
    if (body.action === "save_marketplace_ad") return saveMarketplaceAd(db, body, now);
    throw new Error("Advertising action is invalid.");
  } catch (error) {
    return json({ error: error.message || "Advertising action failed." }, 409);
  }
}

async function saveMarketplaceAd(db, body, now) {
  const pool = String(body.pool), allowed = ["house", "event", "vendor_sponsor", "preferred_notice"];
  if (!allowed.includes(pool) || !body.title || !body.altText || !safeUrl(body.creativeUrl) || !safeUrl(body.destinationUrl)) throw new Error("Marketplace ad fields are invalid.");
  const id = String(body.id || crypto.randomUUID()), status = body.status === "active" ? "active" : "draft", approval = body.approvalState === "approved" ? "approved" : "pending", weight = Math.max(1, Math.min(5, Number(body.allocationWeight) || 1));
  await db.batch([
    db.prepare(`INSERT INTO marketplace_ads(id,pool,sponsor_name,title,alt_text,creative_url,destination_url,status,approval_state,starts_at,ends_at,allocation_weight,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET pool=excluded.pool,sponsor_name=excluded.sponsor_name,title=excluded.title,alt_text=excluded.alt_text,creative_url=excluded.creative_url,destination_url=excluded.destination_url,status=excluded.status,approval_state=excluded.approval_state,starts_at=excluded.starts_at,ends_at=excluded.ends_at,allocation_weight=excluded.allocation_weight,updated_at=excluded.updated_at`).bind(id, pool, String(body.sponsorName || "").slice(0, 120), String(body.title).slice(0, 160), String(body.altText).slice(0, 300), body.creativeUrl, body.destinationUrl, status, approval, body.startsAt || null, body.endsAt || null, weight, now, now),
    audit(db, "marketplace_ad_saved", { id, pool, status, approval }, now),
  ]);
  return json({ ok: true, id });
}

function audit(db, action, context, now) {
  return db.prepare("INSERT INTO advertising_audit(actor_type,actor_id,action,context_json,created_at) VALUES('operator',?,?,?,?)").bind(OWNER_ACTOR_ID, action, JSON.stringify(context), now);
}
function safeUrl(value) { try { return ["https:", "http:"].includes(new URL(String(value)).protocol); } catch { return String(value || "").startsWith("/"); } }
async function rows(statement) { const result = await statement.all(); return result.results || []; }
function json(value, status = 200) { return new Response(JSON.stringify(value), { status, headers: { "cache-control": "no-store", "content-type": "application/json" } }); }
