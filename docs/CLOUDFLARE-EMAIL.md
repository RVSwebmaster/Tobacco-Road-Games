# Cloudflare email sending

The website sends transactional mail through Cloudflare Email Sending. Configure these server-side values in each environment that sends mail:

- `CLOUDFLARE_ACCOUNT_ID` — the Cloudflare account ID.
- `CLOUDFLARE_EMAIL_API_TOKEN` — a token scoped to Email Sending: Edit for that account. Store it as a secret.
- `EMAIL_REPLY_TO` — the public support address, such as support@tobaccoroadgames.com.

Keep the token in the environment's secret store and out of Git. Verify that tobaccoroadgames.com is enabled for Email Sending. The sender addresses are account, noreply, orders, support and rv at tobaccoroadgames.com.

Order notifications remain governed by `EMAIL_DELIVERY_ENABLED`. Production is currently disabled. Migration 086 expands the outbox provider constraint and preserves historical records. Review any pending legacy messages before enabling delivery. They are never silently resubmitted through Cloudflare.

Cloudflare acceptance is recorded as accepted. Later delivery and bounce events are not connected to the site yet. Uncertain sends stop for review to avoid duplicate mail. Cloudflare Email Routing can forward incoming mail to Gmail; it does not provide a hosted inbox.
