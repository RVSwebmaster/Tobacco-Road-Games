# TRG Remediation Register

Last verified: 2026-12-07. This is the single active register for the frozen TRG repair effort. “Pending approval” and “verification gap” are not recorded as product defects.

## Resolved repairs

| ID | Issue and evidence | Root cause / repair | Verification and deployment | Status |
|---|---|---|---|---|
| REL-01 | The 404 Production release appeared to fail a source-SHA/release-marker comparison on retry. | The comparison was correct: both identify `eedf9ea1bc3be47815f6115b7dd71d7c99181ea3`. The failure was retry logic comparing the live candidate marker with the original baseline. Commit `078192170260885a08db1864f34f180147a67974` added a narrowly guarded completed-release no-op check requiring the exact committed record, public marker, artifact/manifest identity, and successful matching Cloudflare deployment. The normal rollback baseline protection remains strict. | Regression tests in `scripts/test-release-rollback-marker.ps1`; release pipeline and verification passed. Production deployment `573d2004-a0c6-421f-be86-82a33849dd2a` (custom-domain alias) and latest successful Git deployment `809460ad-bcd6-45aa-afb7-944d1c12a41c` both report source `eedf9ea1bc3be47815f6115b7dd71d7c99181ea3`. Public `/trg-release.json` reports that same commit, release `404-home-2026-12-07`, and source-output SHA `59087af16160bb327afab2a7ba480a63c50b9d72674130875e76382014df8c67`. Live 404 content checks passed; Production D1 is CLOSED. | CLOSED |
| REL-02 | Preview release left a generated Wrangler config in the workspace. | Temporary config lifecycle was structurally wrapped in cleanup, including handled failures, while preserving refusal on unexpected pre-existing files. Commit `3a17c91432b15b28623775b79b6967228004d964`. | Focused lifecycle, release pipeline, release verification, PowerShell parser, and whitespace tests passed. | CLOSED |
| REL-03 | Release tooling dependency audit found vulnerable Wrangler transitive development dependencies. | Updated Wrangler to `4.171.1` in commit `e45280f36dd86fb38e7ca130ef1cb1b1312309ef`. | `npm audit` and `npm audit --omit=dev`: zero advisories; full `npm test`, `npm run release:verify`, Owner route authorization, release marker and config lifecycle tests, and `git diff --check` passed. | CLOSED |
| CRE-01 | Creator Publish could omit the publication timestamp. | Fixed the publication transition in `4bd48eb` (included in Staging candidate `483086ceb84662bd0771462038941c7d0adc76dd`). | Remote Staging Publish, D1 state/timestamp, storefront visibility, pause/edit/re-publish, and disposable-record/R2 cleanup passed. | FIXED AND VERIFIED IN STAGING; Production release pending (see REL-04). |
| AUTH-01 | Authentication/passkey and Owner authorization repairs were pending integration. | Integrated into the reviewed application candidate on the development/release line. | Auth, passkey, Owner/Admin/Creator/Customer authorization, CSRF and release checks passed locally; remote Staging gate accepted as closed. Production still runs the 404-only release. | FIXED AND VERIFIED IN STAGING; Production release pending (see REL-04). |
| TEST-01 | Historical marketplace tests had partial/outdated schema fixtures and stale assertions; statement CSV export called an undefined mapper. | Fixtures now use canonical migrations; stale assertions and fixture setup were narrowly corrected; CSV export uses proper escaping and has field/financial-value regression coverage. | Full `npm test`, release verification, Owner authorization test, and whitespace checks passed on the current development line. | CLOSED |

## Open defects and release dependencies

| ID | Issue and evidence | Required action / gate | Status |
|---|---|---|---|
| REL-04 | Production custom-domain deployment `573d2004-a0c6-421f-be86-82a33849dd2a` remains at 404-only commit `eedf9ea1bc3be47815f6115b7dd71d7c99181ea3`. Staging candidate `483086ceb84662bd0771462038941c7d0adc76dd` contains the verified authentication/authorization and Creator repairs. | Prepare a new immutable candidate from the current integrated development line, then promote through the established Preview/Acceptance and Staging checks. Production app promotion requires separate Owner release approval. Do not bundle unrelated feature work. | BLOCKED ON OWNER PRODUCTION RELEASE APPROVAL; Staging gates already passed for 483. |
| DB-01 | Production D1 `7e2cd675-a6f1-4fac-bbc9-03485a806c26` contains `creator_sale_snapshots` but lacks `account_category`, `stripe_order_fee_allocations`, and `stripe_order_fee_reconciliations`. Staging has the finance schema. Forward-only migration 086 is in the release plan and was applied/verified on Staging; historical 074–079 are incompatible and must not be replayed. | Review and approve the exact forward-only Production migration together with the compatible application release. No Production migration has been run. | BLOCKED ON OWNER MIGRATION APPROVAL. |
| ENV-01 | Acceptance Preview Owner login previously failed at Cloudflare callback with `invalid state` for both Cloudflare and email providers. Production Owner login in normal Chrome and protected Owner API checks were accepted as complete. | Preserve as an Acceptance/Preview environment authentication defect/limitation. Diagnose only in that isolated environment; never weaken Production auth or use the Preview sandbox for the Owner’s login. | OPEN; does not invalidate Production authentication verification. |

## Verification gaps and intentionally disabled capabilities

| ID | Current evidence | Classification / next gate |
|---|---|---|
| PAY-01 | Isolated checkout, idempotency, webhook replay/forgery, refund/chargeback allocation, entitlement and delivery tests pass. Production store is CLOSED; live checkout is disabled and no real payment cycle was run. | LIVE PAYMENT BEHAVIOR UNVERIFIED BY DESIGN. Keep disabled; perform an authorized controlled live-payment test only after required Production release and launch approvals. |
| AUTH-02 | Password-reset response resistance and auth throttling have automated coverage; Production `RESEND_DELIVERY_ENABLED=false`. The accepted Staging auth gate passed, but independent multi-egress/IP-rotation testing was not performed. | MAIL DELIVERY UNAVAILABLE IN PRODUCTION by configuration; rate-limit multi-egress is a verification gap, not a confirmed bypass. |
| DR-01 | This reconciliation has no current evidence of a recent end-to-end backup restore or disaster-recovery exercise. | VERIFICATION GAP. Schedule and execute a documented, isolated restore drill before relying on recovery assumptions. |
| ENV-02 | Current bindings are isolated: Production D1 `7e2cd675-a6f1-4fac-bbc9-03485a806c26` / R2 `trg-products`; Staging D1 `d92594e8-a45c-4f84-8f48-7c3aeba17f29` / R2 `trg-products-staging`; Acceptance D1 `2fff6e72-4e41-47e7-b497-992dadcab3d6` / R2 `trg-products-acceptance`. Acceptance/Staging Stripe credentials are test credentials and intentionally left unchanged. | ISOLATION VERIFIED from current bindings. A Preview manifest-vs-test-secret discrepancy is recorded, not treated as a live-transaction vulnerability; no secrets were read or exposed. |
| OPS-01 | News Workers have hourly schedules. Marketplace scheduler activation is documented as deferred. | DEFERRED CAPABILITY, not a repair defect. |
| OPS-02 | The Windows-host offline kill-switch workflow was explicitly deferred by the Owner until security closeout and has not been tested or changed in this reconciliation. | DEFERRED BY OWNER. |

## Recovery branches and stashes

- `codex/production-release-resume-2026-12-07` is integrated into `development`; it contains the safe completed-release retry guard and Wrangler security update.
- `codex/release-wrangler-config-cleanup` contains the separate generated-config lifecycle fix, already integrated into `development`.
- The unmerged `fix/open-rules-explicit-eligibility` branch contains explicit per-title Open Rules eligibility work and temporary verification workflow history. This is marketplace/product behavior, not required for the completed 404 or security fixes; leave it unmerged under the feature freeze unless a specific defect is confirmed.
- Remaining feature, recovery, diagnostic, and older `fix/owner-intake-*` branches were inventoried. No branch was merged during this reconciliation. They are not presumed defects solely from branch names.
- Stashes `stash@{0}` through `stash@{4}` remain preserved and untouched. They contain broad WIP/recovery changes; none was applied or dropped. `stash@{1}` in particular includes auth, finance/refund, publication, UI and test changes that do not form a reviewed atomic repair and must not be applied wholesale.

## Current release state

- Production: 404-only release `404-home-2026-12-07`, commit `eedf9ea1bc3be47815f6115b7dd71d7c99181ea3`, manifest SHA-256 `fd418a15b53731c100a53815bcd10dcf9bf767c5168e4ef427455ec0f7061b7c`; custom-domain deployment `573d2004-a0c6-421f-be86-82a33849dd2a`; store CLOSED.
- Staging: Creator/security candidate `483086ceb84662bd0771462038941c7d0adc76dd`; deployment `3f5c3054-a2cc-45ba-b966-9b98859f7cbe`; auth/authorization and Creator gates accepted as closed. Finance schema is present.
- Acceptance: Preview deployment is isolated. Owner callback `invalid state` remains unresolved; no Preview Owner login was attempted in this reconciliation.
- No Production application promotion, migration, credential change, Cloudflare policy change, or store/payment activation was performed.
