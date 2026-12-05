const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { pathToFileURL } = require("node:url");

const ROOT = path.resolve(__dirname, "..");
const NOW = "2026-12-05T12:00:00.000Z";

async function main() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  const migrationDirectory = path.join(ROOT, "migrations");
  const canonical = fs.readdirSync(migrationDirectory)
    .filter((name) => /^\d+_.+\.sql$/.test(name) && Number(name.slice(0, 3)) <= 73)
    .sort();
  assert.ok(canonical.length > 0, "The canonical numbered baseline migrations must be present.");
  for (const name of canonical) {
    raw.exec(fs.readFileSync(path.join(migrationDirectory, name), "utf8"));
  }
  raw.exec(fs.readFileSync(path.join(ROOT, "ops/releases/account-profile-072/account-profile-072.sql"), "utf8"));

  for (const name of ["stripe_order_fee_allocations", "stripe_order_fee_reconciliations"]) {
    assert.equal(raw.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name), undefined);
  }
  assert.equal(raw.prepare("SELECT 1 FROM pragma_table_info('creator_sale_snapshots') WHERE name='account_category'").get(), undefined);
  assert.equal(raw.prepare("SELECT 1 FROM pragma_table_info('order_items') WHERE name='creator_fee_basis_points_snapshot'").get(), undefined);

  raw.prepare("INSERT INTO users(id,email_normalized,created_at,updated_at) VALUES('finance-migration-user','finance-migration@example.test',?,?)").run(NOW, NOW);
  raw.prepare("INSERT INTO marketplace_creators(id,slug,display_name,created_at,updated_at) VALUES('finance-migration-creator','finance-migration-creator','Migration Creator',?,?)").run(NOW, NOW);
  const orderId = raw.prepare(`INSERT INTO orders(public_id,customer_email,customer_email_normalized,customer_email_hash,currency,
    subtotal_cents,total_cents,payment_status,fulfillment_status,email_status,created_at)
    VALUES('FINANCE-MIGRATION','buyer@example.test','buyer@example.test','migration-hash','USD',2500,2500,'paid','ready','sent',?)`).run(NOW).lastInsertRowid;
  const itemId = raw.prepare(`INSERT INTO order_items(order_id,product_slug,product_title_snapshot,primary_author_slug,author_slugs_json,
    quantity,list_price_cents,effective_unit_price_cents,line_total_cents,currency,version_snapshot,last_updated_snapshot,created_at)
    VALUES(?,'migration-product','Migration Product','migration-creator','[]',1,2500,2500,2500,'USD','1','2026-12-05',?)`).run(orderId, NOW).lastInsertRowid;
  raw.prepare(`INSERT INTO creator_sale_snapshots(order_id,order_item_id,creator_id,product_slug,product_title,unit_list_price_cents,
    unit_price_paid_cents,quantity,discount_cents,gross_cents,fee_basis_points,fixed_fee_cents,marketplace_fee_cents,
    creator_net_cents,currency,sold_at) VALUES(?,?,?,?,?,2500,2500,1,0,2500,1000,0,250,2250,'USD',?)`)
    .run(orderId, itemId, "finance-migration-creator", "migration-product", "Migration Product", NOW);

  const migrationPath = path.join(ROOT, "ops/releases/creator-finance-schema-086/creator-finance-schema-086.sql");
  raw.exec(fs.readFileSync(migrationPath, "utf8"));

  const sale = raw.prepare("SELECT * FROM creator_sale_snapshots WHERE order_item_id=?").get(itemId);
  assert.equal(sale.gross_cents, 2500);
  assert.equal(sale.creator_net_cents, 2250);
  assert.equal(sale.account_category, "standard");
  assert.equal(sale.account_category_verified, 0, "Historical categories must not become verified by the default.");
  const item = raw.prepare("SELECT * FROM order_items WHERE id=?").get(itemId);
  assert.equal(item.line_total_cents, 2500);
  assert.equal(item.creator_fee_basis_points_snapshot, null, "Historical orders must not receive invented fee snapshots.");
  assert.equal(raw.prepare("SELECT COUNT(*) count FROM orders").get().count, 1);
  assert.equal(raw.prepare("SELECT COUNT(*) count FROM order_items").get().count, 1);
  assert.equal(raw.prepare("SELECT COUNT(*) count FROM creator_sale_snapshots").get().count, 1);
  assert.deepEqual(raw.prepare("PRAGMA foreign_key_check").all(), []);

  const finance = await import(pathToFileURL(path.join(ROOT, "functions/_lib/creator-finance.mjs")).href + `?${Math.random()}`);
  const result = await finance.getCreatorFinance(d1(raw), "finance-migration-creator", { nowMs: Date.parse(NOW) });
  assert.ok(result.summary, "The current Creator finance read path must execute on the migrated schema.");
  assert.equal(result.summary.grossSalesCents, 2500);

  const manifest = require("../ops/release/migrations.json");
  const entry = manifest.migrations.find((migration) => migration.id === "creator-finance-schema-086");
  assert.ok(entry, "The focused migration must be in the release ledger.");
  const releasePipeline = await import(pathToFileURL(path.join(ROOT, "scripts/release-pipeline.mjs")).href + `?${Math.random()}`);
  assert.equal(releasePipeline.migrationSqlHashMatches(fs.readFileSync(migrationPath, "utf8"), entry.sha256), true,
    "The release ledger must bind the exact migration SQL across Windows line endings.");
  console.log("Creator finance schema migration tests passed.");
}

function d1(raw) {
  return {
    prepare(sql) {
      let values = [];
      return {
        bind(...next) { values = next; return this; },
        async first() { return raw.prepare(sql).get(...values) || null; },
        async all() { return { results: raw.prepare(sql).all(...values) }; },
        async run() {
          const result = raw.prepare(sql).run(...values);
          return { meta: { changes: Number(result.changes) } };
        }
      };
    },
    async batch(statements) {
      raw.exec("BEGIN");
      try {
        for (const statement of statements) await statement.run();
        raw.exec("COMMIT");
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    }
  };
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
