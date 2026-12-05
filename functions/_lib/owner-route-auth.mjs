import {
  establishAccessOwnerSession,
  getSessionFromRequest,
  validateSameOriginRequest,
  validateSessionCsrf,
} from "./account-auth.mjs";
import { verifyOwnerAccessIdentity } from "./owner-access-identity.mjs";

const ADMIN_ALLOWED_ROUTES = new Set([
  "/owner/api/catalog-publication",
  "/owner/api/creator-finance",
  "/owner/api/creator-publication",
  "/owner/api/creator-reviews",
  "/owner/api/finance",
  "/owner/api/homepage",
  "/owner/api/pricing",
]);

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export async function authorizeOwnerAdministrationRequest(request, env = {}, options = {}) {
  const url = new URL(request.url);
  if (!isOwnerAdministrationPath(url.pathname)) return { applies: false };

  const apiRequest = isOwnerApiPath(url.pathname);
  if (!apiRequest && !["GET", "HEAD"].includes(request.method.toUpperCase())) {
    return rejected(request, apiRequest, 405, "method_not_allowed", "Owner pages accept GET and HEAD requests.");
  }

  let session;
  let cookieHeaders = [];
  try {
    const getSession = options.getSession || getSessionFromRequest;
    session = await getSession(request, env, { touchSession: false });

    if (!session?.valid) {
      const verifyAccess = options.verifyAccess || verifyOwnerAccessIdentity;
      const identity = await verifyAccess(request, env, options);
      if (identity?.valid && identity.email) {
        const establishSession = options.establishSession || establishAccessOwnerSession;
        const established = await establishSession(env, identity.email, options);
        cookieHeaders = established?.cookieHeaders || [];
        const sessionRequest = requestWithIssuedCookies(request, cookieHeaders);
        session = await getSession(sessionRequest, env, { touchSession: false });
      }
    }
  } catch {
    return rejected(request, apiRequest, 503, "owner_auth_unavailable", "Owner authorization could not be verified.");
  }

  if (!session?.valid || session.user?.status !== "active") {
    return rejected(request, apiRequest, 401, "authentication_required", "Sign in with an active Owner account.");
  }

  const role = session.user.role;
  if (role !== "owner" && !(role === "admin" && apiRequest && ADMIN_ALLOWED_ROUTES.has(url.pathname))) {
    return rejected(request, apiRequest, 403, "owner_required", "This Owner operation is not available to this account.");
  }

  if (apiRequest && MUTATING_METHODS.has(request.method.toUpperCase())) {
    const validateOrigin = options.validateOrigin || validateSameOriginRequest;
    const validateCsrf = options.validateCsrf || validateSessionCsrf;
    if (!validateOrigin(request) || !(await validateCsrf(request, session))?.valid) {
      return rejected(request, true, 403, "csrf_rejected", "The Owner request could not be verified.");
    }
  }

  return { applies: true, session, cookieHeaders };
}

export function isOwnerAdministrationPath(pathname) {
  return pathname === "/owner" || pathname.startsWith("/owner/");
}

function isOwnerApiPath(pathname) {
  return pathname === "/owner/api" || pathname.startsWith("/owner/api/");
}

function requestWithIssuedCookies(request, cookieHeaders) {
  if (!cookieHeaders.length) return request;
  const cookies = new Map();
  for (const part of String(request.headers.get("cookie") || "").split(";")) {
    const separator = part.indexOf("=");
    if (separator > 0) cookies.set(part.slice(0, separator).trim(), part.slice(separator + 1).trim());
  }
  for (const header of cookieHeaders) {
    const pair = String(header).split(";", 1)[0];
    const separator = pair.indexOf("=");
    if (separator > 0) cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
  }
  const headers = new Headers({ cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; ") });
  return new Request(request.url, { method: "GET", headers });
}

function rejected(request, api, status, code, message) {
  const headers = new Headers({ "cache-control": "no-store" });
  if (api) {
    headers.set("content-type", "application/json; charset=utf-8");
    return {
      applies: true,
      response: new Response(JSON.stringify({ error: { code, message } }), { status, headers }),
    };
  }
  headers.set("content-type", "text/plain; charset=utf-8");
  return { applies: true, response: new Response(message, { status, headers }) };
}
