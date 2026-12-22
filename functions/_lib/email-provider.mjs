import { EMAIL_SENDERS, withEmailStationery } from "./email-stationery.mjs";

export const ORDER_EMAIL_FROM = `Tobacco Road Games <${EMAIL_SENDERS.orders}>`;

export class EmailProviderError extends Error {
  constructor(code, options = {}) {
    super("The email provider could not accept the message.");
    this.name = "EmailProviderError";
    this.code = code;
    this.httpStatus = options.httpStatus ?? null;
    this.retryable = Boolean(options.retryable);
    this.indeterminate = Boolean(options.indeterminate);
  }
}

export function createEmailProvider(env = {}, options = {}) {
  return new CloudflareEmailProvider({
    accountId: env.CLOUDFLARE_ACCOUNT_ID,
    apiToken: env.CLOUDFLARE_EMAIL_API_TOKEN,
    replyTo: env.EMAIL_REPLY_TO,
    fetchImpl: options.fetchImpl
  });
}

export function isEmailDeliveryConfigured(env = {}) {
  return /^[a-f0-9]{32}$/i.test(String(env.CLOUDFLARE_ACCOUNT_ID || "").trim())
    && Boolean(String(env.CLOUDFLARE_EMAIL_API_TOKEN || "").trim())
    && isEmailAddress(env.EMAIL_REPLY_TO);
}

export class CloudflareEmailProvider {
  constructor(options = {}) {
    this.accountId = String(options.accountId || "").trim();
    this.apiToken = String(options.apiToken || "").trim();
    this.replyTo = String(options.replyTo || "").trim().toLowerCase();
    this.fetchImpl = options.fetchImpl || ((...args) => fetch(...args));
  }

  async send(message, options = {}) {
    if (!/^[a-f0-9]{32}$/i.test(this.accountId) || !this.apiToken || !isEmailAddress(this.replyTo)) {
      throw new EmailProviderError("provider_not_configured");
    }
    const senderKey = message?.sender || "orders";
    if (!Object.hasOwn(EMAIL_SENDERS, senderKey)) throw new EmailProviderError("sender_invalid");
    const sender = EMAIL_SENDERS[senderKey];
    const html = requiredString(message?.html, "html_missing");
    const payload = {
      from: { address: sender, name: "Tobacco Road Games" },
      html: options.stationery === false ? html : withEmailStationery(message, sender).html,
      reply_to: this.replyTo,
      subject: requiredString(message?.subject, "subject_missing"),
      ...(message?.text ? { text: String(message.text) } : {}),
      to: requiredEmail(message?.to)
    };
    let response;
    try {
      response = await this.fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${this.accountId}/email/sending/send`, {
        method: "POST",
        headers: { authorization: `Bearer ${this.apiToken}`, "content-type": "application/json" },
        body: JSON.stringify(payload)
      });
    } catch {
      throw new EmailProviderError("provider_acceptance_unknown", { indeterminate: true });
    }
    let body;
    try { body = await response.json(); } catch { body = null; }
    const result = body?.result;
    if (response.ok && body?.success === true && typeof result?.message_id === "string" && result.message_id.trim()) {
      if (result.permanent_bounces?.length) throw new EmailProviderError("provider_bounced");
      if (result.suppressed_recipients?.length) throw new EmailProviderError("provider_suppressed");
      if (result.queued?.length || result.delivered?.length) return { id: result.message_id.trim(), status: "accepted" };
      throw new EmailProviderError("provider_acceptance_unknown", { indeterminate: true });
    }
    if ((response.status === 429 || response.status === 409) && body?.success === false) {
      throw new EmailProviderError(response.status === 429 ? "provider_rate_limited" : "provider_not_ready", {
        httpStatus: response.status, retryable: true
      });
    }
    if (response.status >= 500 || response.ok || !body) {
      throw new EmailProviderError("provider_acceptance_unknown", { httpStatus: response.status, indeterminate: true });
    }
    throw new EmailProviderError(`provider_http_${response.status}`, { httpStatus: response.status });
  }
}

function requiredString(value, code) {
  const normalized = String(value || "");
  if (!normalized.trim()) throw new EmailProviderError(code);
  return normalized;
}
function requiredEmail(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (!isEmailAddress(normalized)) throw new EmailProviderError("recipient_invalid");
  return normalized;
}
function isEmailAddress(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());
}
