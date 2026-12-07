# Tobacco Road Games clean-foundation reset

Owner direction, 2026-12-07: start again from the working visual storefront and the established account hierarchy. This branch is isolated from Production; it is not permission to erase live records.

## Preserve without redesign

- The full current storefront presentation and navigation: shelves, cabinets, book/product visuals, rotating previews, profile routes, dashboards, CSS, JS, images and other website assets that produce those pages.
- The **account hierarchy and intended permissions**: Guest, Customer, Creator, Founding-25, Admin, Owner. Privileges accumulate upward. Owner is the final authority. Preserve the explicit one-Owner policy.
- Marketplace rules and product type distinctions needed to make the existing frontend meaningful (including Creator tiers/capacities, free/PWYW/paid products, buying-is-owning library behavior). These are contracts, not permission to keep the old backend implementations.
- Cloudflare Pages frontend hosting and the already-used file/database services, unless a tested simpler implementation proves otherwise.
- The original repository and its history, the r8 release records, and current Production deployment as rollback references.

## Remove from the new *isolated branch* once an accurate file inventory and preserved frontend dependencies are established

- The accumulated custom backend implementations, disconnected legacy paths, redundant publication/checkout/auth flows, and bespoke deployment/release wrappers.
- Obsolete fixtures, migrations, scripts and tests coupled only to the removed backend. Replace them with small tests for the surviving frontend, role model, and new implementation.
- Do not copy over the historical bug backlog as a feature backlog. Each new backend function must serve a concrete working user flow.

## Rebuild in small slices

1. Freeze the exact frontend output and key page/navigation snapshots.
2. Preserve the role matrix as a plain, testable contract, with a single Owner identity.
3. Build a minimal read-only catalog and book-delivery path that maps onto the existing visual pages.
4. Add account/library functions; verify access boundaries.
5. Add Creator submission/publication and marketplace finance only when the simpler foundation passes.
6. Use native Cloudflare deployment facilities and maintained libraries where appropriate, avoiding a new bespoke release framework.

## Safety boundary

- No Production or Staging deletion, account demotion/deletion, D1 drop, R2 object removal, Stripe action, domain or Cloudflare configuration change.
- No changes to `main`, `development`, or draft PR #9 during the reset.
- Never push this experimental branch to Production until the replacement application passes agreed acceptance checks.
- Archive or preserve actual data and original records before any future data migration. The instruction to reset code is not authorization to destroy customer or product records.
- No guessed frontend keep-list: identify the full transitive dependency set before removing files; a visually unchanged page that silently loses its scripts is not preserved.

## Current status

The isolated branch exists. This document records the reset scope; **the code deletion and rebuild are not yet complete**.
