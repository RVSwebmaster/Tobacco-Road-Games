const assert = require("node:assert/strict");
const accountId = "0123456789abcdef0123456789abcdef";
const env = { CLOUDFLARE_ACCOUNT_ID: accountId, CLOUDFLARE_EMAIL_API_TOKEN: "test-token", EMAIL_REPLY_TO: "support@example.com" };
const message = { html: "<p>Hello</p>", subject: "Provider test", text: "Hello", to: "recipient@example.com" };
(async () => {
  const { createEmailProvider, EmailProviderError, isEmailDeliveryConfigured } = await import("../functions/_lib/email-provider.mjs");
  assert.equal(isEmailDeliveryConfigured(env), true);
  assert.equal(isEmailDeliveryConfigured({ ...env, CLOUDFLARE_EMAIL_API_TOKEN: "" }), false);
  for (const sender of ["account", "noreply", "orders", "support", "rv"]) {
    const provider = createEmailProvider(env, { fetchImpl: async (url, init) => {
      assert.equal(url, `https://api.cloudflare.com/client/v4/accounts/${accountId}/email/sending/send`);
      assert.equal(init.headers.authorization, "Bearer test-token");
      const payload = JSON.parse(init.body);
      assert.deepEqual(payload.from, { address: `${sender}@tobaccoroadgames.com`, name: "Tobacco Road Games" });
      assert.equal(payload.reply_to, env.EMAIL_REPLY_TO);
      assert.equal(payload.to, message.to);
      assert.ok(payload.html.includes(message.html));
      assert.ok(payload.html.includes(payload.from.address));
      assert.equal(payload.text, message.text);
      return Response.json({ success: true, result: { message_id: "id", queued: [message.to] } });
    } });
    assert.deepEqual(await provider.send({ ...message, sender }), { id: "id", status: "accepted" });
  }
  for (const [fetchImpl, code, retryable] of [
    [async () => { throw Error("network"); }, "provider_acceptance_unknown", false],
    [async () => Response.json({ success: false }, { status: 500 }), "provider_acceptance_unknown", false],
    [async () => Response.json({ success: false }, { status: 429 }), "provider_rate_limited", true],
    [async () => Response.json({ success: false }, { status: 403 }), "provider_http_403", false],
    [async () => Response.json({ success: true, result: { message_id: "id", suppressed_recipients: [message.to] } }), "provider_suppressed", false]
  ]) {
    await assert.rejects(() => createEmailProvider(env, { fetchImpl }).send(message),
      error => error instanceof EmailProviderError && error.code === code && error.retryable === retryable);
  }
  console.log("Cloudflare email provider tests passed.");
})().catch(error => { console.error(error); process.exitCode = 1; });
