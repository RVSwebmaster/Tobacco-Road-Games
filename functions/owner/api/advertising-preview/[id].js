export async function onRequest({ request, env, params }) {
  const ad = await env.TRG_ORDERS.prepare(
    "SELECT staging_key,public_object_key,content_type,state FROM creator_plateboard_ads WHERE id=?",
  ).bind(String(params.id || "")).first();
  if (!ad || ["removed", "superseded"].includes(ad.state)) return new Response("Not found.", { status: 404 });
  const key = ad.state === "approved" ? ad.public_object_key : ad.staging_key;
  const object = key ? await env.TRG_PRODUCTS.get(key) : null;
  if (!object) return new Response("Not found.", { status: 404 });
  return new Response(object.body, { headers: {
    "cache-control": "private, no-store",
    "content-type": ad.content_type,
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
  } });
}
