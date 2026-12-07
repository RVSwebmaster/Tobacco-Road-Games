const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const html = readFileSync(join(__dirname, "../404.html"), "utf8");
const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? "";
assert.match(html, /<title>Page Not Found \| Tobacco Road Games<\/title>/);
assert.match(main, /<h1>Page Not Found<\/h1>/);
assert.match(main, /<a class="button button--primary" href="\/store\/">Return to the Marketplace<\/a>/);
assert.match(html, /<a class="brand" href="\/"[^>]*>\s*<img class="brand__logo" src="\/assets\/logo\.png[^"]*"/);
assert.match(main, /<a class="button" href="\/">Home<\/a>/, "Missing the visible Home recovery link");
console.log("404 page navigation checks passed.");
