export const EMAIL_SENDERS = Object.freeze({
  account: "account@tobaccoroadgames.com",
  noreply: "noreply@tobaccoroadgames.com",
  orders: "orders@tobaccoroadgames.com",
  support: "support@tobaccoroadgames.com",
  rv: "rv@tobaccoroadgames.com"
});

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

export function withEmailStationery(message, sender) {
  // Existing order templates contain a complete document and a single main element.
  const html = String(message.html || "");
  const content = /^\s*<!doctype html>/i.test(html)
    ? html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]
    : html;
  if (content == null) throw new Error("Unsupported email document.");
  const address = escapeHtml(sender);
  return {
    ...message,
    html: `<!doctype html>
<html lang="en"><body style="margin:0;padding:20px 8px;background:#e9e5de;color:#302319;font-family:Arial,sans-serif">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse"><tr><td align="center">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="640" style="width:100%;max-width:640px;border-collapse:collapse">
<tr><td style="background:#1e1410;border-bottom:4px solid #a63228;padding:14px 20px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="72" style="padding-right:14px;vertical-align:middle"><img src="https://tobaccoroadgames.com/assets/email/tobacco-road-games-logo.png" width="72" height="72" alt="Tobacco Road Games lantern logo" style="display:block;border:0;border-radius:50%"></td>
<td style="vertical-align:middle;color:#fce8bb"><strong style="font: bold 24px Georgia,serif;color:#fff0d2">Tobacco Road Games</strong><br><span style="font:15px Arial,sans-serif;color:#fce8bb">${address}</span></td>
</tr></table></td></tr>
<tr><td style="background:#fbf5e9;padding:28px 24px;color:#302319;font:16px/1.55 Arial,sans-serif">${content}</td></tr>
<tr><td style="background:#2b1a13;border-top:2px solid #a63228;padding:14px 20px;color:#f6e1ba;font:13px Arial,sans-serif">Tobacco Road Games &nbsp;·&nbsp; <a href="https://tobaccoroadgames.com" style="color:#f6e1ba">tobaccoroadgames.com</a></td></tr>
</table></td></tr></table></body></html>`
  };
}
