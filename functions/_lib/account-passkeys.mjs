import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse
} from "@simplewebauthn/server";
import {
  buildSessionCookieHeaders,
  createSession,
  getSessionFromRequest,
  allowRateLimit,
  hashToken,
  randomToken,
  validateSessionCsrf,
  validateSameOriginRequest,
  verifyPassword
} from "./account-auth.mjs";

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const JSON_HEADERS = { "cache-control": "no-store", "content-type": "application/json; charset=utf-8" };

export async function handlePasskeyRequest(request, env, options = {}) {
  if (request.method !== "POST" || !validateSameOriginRequest(request)) return response({ error: { code: "request_rejected" } }, 403);
  const sessionResult = await getSessionFromRequest(request, env, options);
  const db = env.TRG_ORDERS;
  if (!db?.prepare) return response({ error: { code: "unavailable" } }, 503);
  const action = new URL(request.url).pathname.split("/").filter(Boolean).at(-1);

  if (action === "login-options") {
    if (!(await allowRateLimit(db, request, "passkey_login", null, options))) return response({ error: { code: "rate_limited", message: "Too many passkey attempts. Please wait and try again." } }, 429);
    return loginOptions(db, request, env, options);
  }
  const parsed = await readBody(request);
  if (!parsed) return response({ error: { code: "invalid_request" } }, 400);

  if (action === "login") {
    const credentialId = bounded(parsed.credential?.id, 2048) || null;
    if (!(await allowRateLimit(db, request, "passkey_login", credentialId, options))) return response({ error: { code: "rate_limited", message: "Too many passkey attempts. Please wait and try again." } }, 429);
    return login(db, request, parsed, options);
  }
  if (!sessionResult.valid) return response({ error: { code: "sign_in_required" } }, 401);
  if (!(await validateSessionCsrf(request, sessionResult)).valid) return response({ error: { code: "csrf_rejected" } }, 403);

  if (action === "registration-options" || action === "register") {
    if (!(await allowRateLimit(db, request, "passkey_registration", sessionResult.user.id, options))) return response({ error: { code: "rate_limited", message: "Too many passkey registration attempts. Please wait and try again." } }, 429);
  }
  if (action === "registration-options") return registrationOptions(db, sessionResult, parsed, request, env, options);
  if (action === "register") return register(db, sessionResult, parsed, request, env, options);
  if (action === "remove") return remove(db, sessionResult, parsed);
  if (action === "list") return list(db, sessionResult);
  return response({ error: { code: "not_found" } }, 404);
}

async function registrationOptions(db, session, body, request, env, options) {
  const password = bounded(body.password, 256);
  const storedPassword = await db.prepare("SELECT password_hash FROM password_credentials WHERE user_id=?").bind(session.user.id).first();
  if (!password || !storedPassword || !(await verifyPassword(password, storedPassword.password_hash))) {
    return response({ error: { code: "reauthentication_required", message: "Confirm your account password to add a passkey." } }, 403);
  }
  const user = session.user;
  const excluded = await db.prepare("SELECT credential_id, transports FROM account_passkeys WHERE user_id=?").bind(user.id).all();
  const rpID = getRelyingPartyId(request, env);
  const generated = await generateRegistrationOptions({
    rpName: "Tobacco Road Games",
    rpID,
    userID: new TextEncoder().encode(user.id),
    userName: user.email_normalized,
    attestationType: "none",
    excludeCredentials: (excluded.results || []).map((row) => ({ id: row.credential_id, transports: parseTransports(row.transports) })),
    authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "required", userVerification: "required" },
    supportedAlgorithmIDs: [-7, -257]
  });
  return saveChallenge(db, user.id, "registration", generated, options);
}

async function register(db, session, body, request, env, options) {
  const challengeId = bounded(body.challengeId, 80);
  if (!challengeId) return response({ error: { code: "invalid_request" } }, 400);
  const challenge = await consumeChallenge(db, challengeId, session.user.id, "registration", options);
  if (!challenge) return response({ error: { code: "challenge_expired" } }, 400);
  try {
    const verification = await verifyRegistrationResponse({
      response: body.credential,
      expectedChallenge: challenge.challenge,
      expectedOrigin: new URL(request.url).origin,
      expectedRPID: getRelyingPartyId(request, env),
      requireUserVerification: true
    });
    const info = verification.registrationInfo;
    if (!verification.verified || body.credential.authenticatorAttachment !== "platform" || !info || info.credentialDeviceType !== "singleDevice" || info.credentialBackedUp) {
      return response({ error: { code: "device_bound_passkey_required", message: "This passkey is synced across devices. Register a passkey stored on this device." } }, 400);
    }
    const credential = info.credential;
    await db.prepare(`INSERT INTO account_passkeys (credential_id,user_id,public_key,sign_count,transports,display_name,created_at)
      VALUES (?,?,?,?,?,?,?)`).bind(credential.id, session.user.id, toBase64Url(credential.publicKey), credential.counter, JSON.stringify(credential.transports || []), bounded(body.name,60) || "This device", nowIso(options)).run();
    return response({ ok: true });
  } catch {
    return response({ error: { code: "passkey_registration_failed", message: "Passkey registration could not be verified." } }, 400);
  }
}

async function loginOptions(db, request, env, options) {
  const generated = await generateAuthenticationOptions({
    rpID: getRelyingPartyId(request, env),
    userVerification: "required",
    allowCredentials: []
  });
  return saveChallenge(db, null, "authentication", generated, options);
}

async function login(db, request, body, env, options) {
  const challengeId = bounded(body.challengeId, 80);
  const credentialId = bounded(body.credential?.id, 2048);
  if (!challengeId || !credentialId) return response({ error: { code: "invalid_request" } }, 400);
  const challenge = await consumeChallenge(db, challengeId, null, "authentication", options);
  if (!challenge) return response({ error: { code: "sign_in_failed", message: "This passkey sign-in could not be completed." } }, 400);
  const row = await db.prepare(`SELECT p.*,u.email_normalized,u.status,u.role,u.email_verified,u.email_verified_at,u.created_at AS user_created_at,u.updated_at AS user_updated_at
    FROM account_passkeys p JOIN users u ON u.id=p.user_id WHERE p.credential_id=?`).bind(credentialId).first();
  if (!row || row.status !== "active") return response({ error: { code: "sign_in_failed", message: "This passkey sign-in could not be completed." } }, 401);
  try {
    const result = await verifyAuthenticationResponse({
      response: body.credential,
      expectedChallenge: challenge.challenge,
      expectedOrigin: new URL(request.url).origin,
      expectedRPID: getRelyingPartyId(request, env),
      credential: { id: row.credential_id, publicKey: fromBase64Url(row.public_key), counter: row.sign_count, transports: parseTransports(row.transports) },
      requireUserVerification: true
    });
    const info = result.authenticationInfo;
    if (!result.verified || info.credentialDeviceType !== "singleDevice" || info.credentialBackedUp) return response({ error: { code: "device_bound_passkey_required" } }, 401);
    await db.prepare("UPDATE account_passkeys SET sign_count=?,last_used_at=? WHERE credential_id=?").bind(info.newCounter, nowIso(options), row.credential_id).run();
    const user = { id: row.user_id, email_normalized: row.email_normalized, email_verified: row.email_verified, email_verified_at: row.email_verified_at, status: row.status, role: row.role, created_at: row.user_created_at, updated_at: row.user_updated_at };
    const session = await createSession(db, user, options);
    return response({ ok: true, user: { id: user.id, email: user.email_normalized, role: user.role } }, 200, { "set-cookie": buildSessionCookieHeaders(session.sessionToken, session.csrfToken) });
  } catch {
    return response({ error: { code: "sign_in_failed", message: "This passkey sign-in could not be completed." } }, 401);
  }
}

async function list(db, session) {
  const result = await db.prepare("SELECT credential_id,display_name,created_at,last_used_at FROM account_passkeys WHERE user_id=? ORDER BY created_at").bind(session.user.id).all();
  return response({ passkeys: result.results || [] });
}

async function remove(db, session, body) {
  const id = bounded(body.credentialId, 2048);
  const password = bounded(body.password, 256);
  if (!id || !password) return response({ error: { code: "invalid_request", message: "Enter your password to remove a passkey." } }, 400);
  const stored = await db.prepare("SELECT password_hash FROM password_credentials WHERE user_id=?").bind(session.user.id).first();
  if (!stored || !(await verifyPassword(password, stored.password_hash))) return response({ error: { code: "password_incorrect", message: "Your password was not correct." } }, 403);
  await db.prepare("DELETE FROM account_passkeys WHERE credential_id=? AND user_id=?").bind(id, session.user.id).run();
  return response({ ok: true });
}

async function saveChallenge(db, userId, purpose, generated, options) {
  const id = randomToken();
  const now = nowMs(options);
  await db.prepare("INSERT INTO account_passkey_challenges (challenge_id,user_id,challenge,purpose,created_at,expires_at) VALUES (?,?,?,?,?,?)")
    .bind(await hashToken(id), userId, generated.challenge, purpose, new Date(now).toISOString(), new Date(now + CHALLENGE_TTL_MS).toISOString()).run();
  return response({ options: generated, challengeId: id });
}

async function consumeChallenge(db, id, userId, purpose, options) {
  const hash = await hashToken(id);
  const now = nowIso(options);
  const found = await db.prepare("SELECT challenge FROM account_passkey_challenges WHERE challenge_id=? AND user_id IS ? AND purpose=? AND used_at IS NULL AND expires_at>? ").bind(hash, userId, purpose, now).first();
  if (!found) return null;
  const claimed = await db.prepare("UPDATE account_passkey_challenges SET used_at=? WHERE challenge_id=? AND used_at IS NULL AND expires_at>?").bind(now, hash, now).run();
  return claimed.meta?.changes === 1 ? found : null;
}

async function readBody(request) {
  if (Number(request.headers.get("content-length") || 0) > 24_000) return null;
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).length > 24_000) return null;
    const body = JSON.parse(text);
    return body && typeof body === "object" && !Array.isArray(body) ? body : null;
  } catch { return null; }
}
function response(body, status=200, extra={}) { return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...extra } }); }
function bounded(value, max) { return typeof value === "string" && value.length > 0 && value.length <= max ? value : ""; }
function parseTransports(value) { try { const result = JSON.parse(value || "[]"); return Array.isArray(result) ? result : []; } catch { return []; } }
function toBase64Url(bytes) { let binary=""; for (const byte of bytes) binary+=String.fromCharCode(byte); return btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,""); }
function fromBase64Url(value) { const binary=atob(value.replace(/-/g,"+").replace(/_/g,"/")+"===".slice((value.length+3)%4)); return Uint8Array.from(binary, (character)=>character.charCodeAt(0)); }
function nowMs(options={}) { return Number.isFinite(options.nowMs) ? Number(options.nowMs) : Date.now(); }
function nowIso(options={}) { return new Date(nowMs(options)).toISOString(); }
function getRelyingPartyId(request, env = {}) {
  const requestHost = new URL(request.url).hostname.toLowerCase();
  const configuredOrigin = String(env.PUBLIC_SITE_ORIGIN || "").trim();
  if (!configuredOrigin) return requestHost;
  let configured;
  try { configured = new URL(configuredOrigin); }
  catch { throw new Error("PUBLIC_SITE_ORIGIN is not a valid relying-party origin."); }
  const rpID = configured.hostname.toLowerCase();
  if (configured.protocol !== "https:" || configured.username || configured.password || (requestHost !== rpID && !requestHost.endsWith(`.${rpID}`))) {
    throw new Error("The request host is outside the configured relying-party domain.");
  }
  return rpID;
}
