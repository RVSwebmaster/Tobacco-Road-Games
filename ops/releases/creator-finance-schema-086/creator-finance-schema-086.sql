-- Focused forward repair for the currently deployed Creator finance readers.
-- This intentionally does not replay 074-079: the live databases already have
-- overlapping focused overlays, and historical files contain conflicting DDL.
-- Existing order and sale rows are preserved. Historical account categories
-- remain unverified until supported by an explicit order-item snapshot.

ALTER TABLE order_items ADD COLUMN creator_first_published_at_snapshot TEXT;
ALTER TABLE order_items ADD COLUMN creator_fee_basis_points_snapshot INTEGER
  CHECK (creator_fee_basis_points_snapshot IS NULL OR
    (typeof(creator_fee_basis_points_snapshot)='integer' AND creator_fee_basis_points_snapshot BETWEEN 0 AND 10000));
ALTER TABLE order_items ADD COLUMN creator_fixed_fee_cents_snapshot INTEGER
  CHECK (creator_fixed_fee_cents_snapshot IS NULL OR
    (typeof(creator_fixed_fee_cents_snapshot)='integer' AND creator_fixed_fee_cents_snapshot >= 0));
ALTER TABLE order_items ADD COLUMN creator_reserve_days_snapshot INTEGER
  CHECK (creator_reserve_days_snapshot IS NULL OR
    (typeof(creator_reserve_days_snapshot)='integer' AND creator_reserve_days_snapshot BETWEEN 0 AND 365));
ALTER TABLE order_items ADD COLUMN creator_fee_policy_reason_snapshot TEXT;
ALTER TABLE order_items ADD COLUMN creator_fee_policy_id_snapshot INTEGER;
ALTER TABLE order_items ADD COLUMN creator_fee_policy_effective_at_snapshot TEXT;
ALTER TABLE order_items ADD COLUMN creator_commission_category_snapshot TEXT
  CHECK(creator_commission_category_snapshot IS NULL OR creator_commission_category_snapshot IN ('standard','founding25','premier','owner','admin'));
ALTER TABLE order_items ADD COLUMN creator_commission_policy_version_snapshot TEXT;

ALTER TABLE creator_sale_snapshots ADD COLUMN account_category TEXT NOT NULL DEFAULT 'standard'
  CHECK(account_category IN ('standard','founding25','premier','owner','admin'));
ALTER TABLE creator_sale_snapshots ADD COLUMN account_category_verified INTEGER NOT NULL DEFAULT 0
  CHECK(account_category_verified IN (0,1));

CREATE TABLE stripe_order_fee_reconciliations (
  order_id INTEGER PRIMARY KEY REFERENCES orders(id) ON DELETE RESTRICT,
  payment_intent_id TEXT NOT NULL,
  charge_id TEXT,
  balance_transaction_id TEXT UNIQUE,
  transaction_amount_cents INTEGER NOT NULL CHECK(typeof(transaction_amount_cents)='integer' AND transaction_amount_cents>=0),
  currency TEXT NOT NULL CHECK(length(currency)=3),
  total_fee_cents INTEGER,
  processing_fee_cents INTEGER,
  non_processing_fee_cents INTEGER,
  non_product_amount_cents INTEGER NOT NULL DEFAULT 0 CHECK(typeof(non_product_amount_cents)='integer' AND non_product_amount_cents>=0),
  non_product_processing_fee_cents INTEGER,
  tax_amount_cents INTEGER NOT NULL DEFAULT 0 CHECK(typeof(tax_amount_cents)='integer' AND tax_amount_cents>=0),
  other_non_product_amount_cents INTEGER NOT NULL DEFAULT 0 CHECK(typeof(other_non_product_amount_cents)='integer' AND other_non_product_amount_cents>=0),
  tax_processing_fee_cents INTEGER,
  other_non_product_processing_fee_cents INTEGER,
  status TEXT NOT NULL CHECK(status IN ('pending','reconciled','needs_review')),
  provider_event_id TEXT,
  details_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(details_json)),
  created_at TEXT NOT NULL,
  reconciled_at TEXT,
  CHECK((status='pending' AND processing_fee_cents IS NULL AND balance_transaction_id IS NULL)
    OR (status='reconciled' AND processing_fee_cents IS NOT NULL AND balance_transaction_id IS NOT NULL)
    OR status='needs_review')
);

CREATE TABLE stripe_order_fee_allocations (
  order_item_id INTEGER PRIMARY KEY REFERENCES order_items(id) ON DELETE RESTRICT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  account_category TEXT NOT NULL CHECK(account_category IN ('standard','founding25','premier','owner','admin')),
  item_amount_cents INTEGER NOT NULL CHECK(typeof(item_amount_cents)='integer' AND item_amount_cents>=0),
  processing_fee_cents INTEGER NOT NULL CHECK(typeof(processing_fee_cents)='integer' AND processing_fee_cents>=0),
  creator_absorbed_fee_cents INTEGER NOT NULL CHECK(typeof(creator_absorbed_fee_cents)='integer' AND creator_absorbed_fee_cents>=0),
  trg_absorbed_fee_cents INTEGER NOT NULL CHECK(typeof(trg_absorbed_fee_cents)='integer' AND trg_absorbed_fee_cents>=0),
  balance_transaction_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  CHECK(creator_absorbed_fee_cents+trg_absorbed_fee_cents=processing_fee_cents)
);
CREATE INDEX idx_stripe_order_fee_allocations_order ON stripe_order_fee_allocations(order_id);
