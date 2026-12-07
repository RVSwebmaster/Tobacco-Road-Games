# Dot work order — Tobacco Road Games clean foundation reset
**Issued:** 2026-12-07
**Owner:** RV Sawyer
**Executor:** Dot
**Workstream:** New frontend-preserving backend reset
**Source:** GitHub `RVSwebmaster/Tobacco-Road-Games`, branch `reset/frontend-account-types-foundation-2026-12-07`
**Project specification:** `docs/CLEAN-FOUNDATION-RESET.md`

## Mission
Rebuild the Tobacco Road Games backend on a simple maintainable foundation while retaining the entire approved visual storefront and the intended account hierarchy. Treat this as a clean-foundation project, not an excuse to continue repairing the old release system.

The Owner's Windows checkout is **not** assumed to be available to Dot. Work from an isolated checkout of the named GitHub branch; do not access or edit the Owner's local Windows working tree.

## Hard preservation contract
1. Preserve the existing visible site and behavior: wooden cabinets/bookshelves, cover art and rotating 3D book previews, homepage and catalog, product pages, navigation, account/profile/Creator/Owner/Admin pages and their styles, scripts, assets and interactive elements. Do not redesign.
2. Preserve progressive account types: Guest → Customer → Creator → Founding-25 → Admin → Owner. These are privilege levels with cumulative capability, as far as permitted by the Owner-approved account model. Founding-25 has distinct commercial privileges; Admin and Owner responsibilities must remain explicit. A single active Owner identity is intended; **do not delete or modify any existing live account**.
3. Preserve the business rules the frontend needs to present: a Customer Library and purchase ownership, Creator catalog and shelf allocation, Premier and Founding-25 distinctions, free/paid/PWYW products, and CLOSED store status unless Owner separately authorizes a change.
4. Preserve published source, release evidence, product assets and financial/account records as historical/rollback material. Never confuse deleting old backend *code from an isolated replacement branch* with deleting customer data or existing R2 books.

## First bounded assignment — inventory and minimal cut plan, without code deletion
Using read-only inspection of source on this isolated branch:
- Produce a **concrete keep-list** of all frontend routes, templates, styles, scripts, images, 3D-book components, build steps, and transitive dependencies that are necessary to reproduce the approved website. Don't assume everything under `scripts/` or `functions/` is removable; some scripts build the frontend.
- Produce a **backend responsibility map**: which current files implement sign-in, account/role enforcement, catalog, publication, Library/entitlements, delivery, checkout/Stripe, Creator finance, file storage and release tooling. Distinguish browser code from server code, and current code from legacy.
- Identify the **minimal severance boundary**: what can be safely removed or replaced *without breaking the preserved frontend*, with file-level evidence. Mark ambiguous dependencies unresolved instead of guessing.
- Specify the smallest runnable replacement foundation, including a build command and smoke tests that prove the existing frontend renders unchanged and the role contract stays enforced once backend functions are introduced.
- Report a reversible sequence of deletion/replacement steps. The initial deliverable is **a plan and manifest** on this branch, not an implementation or deployment.

## Allowed first-task modifications
Create or edit **only**:
- `docs/reset/DOT-FRONTEND-KEEP-MANIFEST.md`
- `docs/reset/DOT-BACKEND-BOUNDARY.md`
- `docs/reset/DOT-RESET-SEQUENCE.md`

You may run read-only commands and local tests in your isolated checkout. No `npm install`, migrations, networked configuration changes, or external authentication. No code deletion or restructuring on the first assignment.

## Acceptance criteria
- Every route and significant frontend entrypoint in the existing Pages output builder is accounted for.
- Every browser script or asset that a preserved page depends on is either in the keep-list or flagged for investigation.
- Exact source paths back up each remove/replace proposal.
- The hierarchy and special Creator tiers are captured as a testable permission contract; avoid guessing missing privilege rules.
- The next step is small, independently testable, and reversible.
- No modifications outside the three permitted documentation paths.

## Non-negotiable restrictions
No changes to `main`, `development`, or PR #9. No commits to any shared branch outside this reset branch. No deployments or changes to Cloudflare, D1, R2, Stripe, live accounts, store state, or production listings. Do not wipe data, remove Owner access, or alter the approved UI. Do not import Gobot's release fixes into this reset as a default design. Do not broaden scope when a test fails.

## Handoff / stop point
Commit the three documentation deliverables to the isolated reset branch, report the commit SHA, inspected reference, exact files changed, commands and test results, uncertainties, and one bounded implementation task to perform next. **Stop after reporting.**

## Team separation
Dot owns the new TRG reset branch. Gobot is assigned copyright/IP work separately and is not authorized by this order to modify, merge, deploy, or otherwise interfere with Dot's reset.
