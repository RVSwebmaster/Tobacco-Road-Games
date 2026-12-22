# Membership tier visual assets

This is the runtime home for reusable static artwork associated with each account tier. The browser loads the existing image file; pages do not recreate tier artwork.

## Structure

```text
membership-tiers/
  customer/{default,fantasy,horror,sci-fi}/
  creator/{default,fantasy,horror,sci-fi}/
  founding-25/{default,fantasy,horror,sci-fi}/
  premium-creator/{default,fantasy,horror,sci-fi}/
  admin/{default,fantasy,horror,sci-fi}/
  owner/{default,fantasy,horror,sci-fi}/
```

Each theme directory reserves `badge.webp` for the display asset and `badge.png` for its lossless source/compatibility copy. The existing badges are stored under each tier's `default/` folder; the other theme folders contain `.gitkeep` placeholders until those assets are created. Profile pages point directly to their tier's default badge. The shared dashboard maps account class names to the same default badge paths in `assets/js/member-identity-board.js`.

Add future approved, tier-specific artwork to the relevant folder with a descriptive stable filename (for example `profile-background.webp` or `avatar-frame.webp`). Keep shared artwork outside these tier folders.

The former flat `assets/images/member-tier-badges/` files are retained for compatibility with historical release tooling. Current profile pages use this directory hierarchy. Cloudflare Pages applies a one-week browser cache policy to this directory, with stale-while-revalidate.
