# Dot skill setup: untangle-codebase

Vendored from https://github.com/caldoai/skills/tree/main/skills/untangle-codebase
Source Git blob SHA: `102ff57803e504876f6eb9b412e4eb0f6c576350`.
MIT license and copyright notice are preserved alongside the skill.

Path: `.agents/skills/untangle-codebase/SKILL.md`.

The upstream skill says `disable-model-invocation: true`. It **must not activate automatically**. It is an aggressive whole-codebase refactor skill, and its full autonomous instructions conflict with the Owner's phased reset if invoked prematurely.

## Activation for Dot

1. Refresh the isolated checkout of `reset/frontend-account-types-foundation-2026-12-07`.
2. Verify that the skill and license exist. If the agent supports project-local skills from `.agents/skills`, list the available skills and confirm `untangle-codebase` is discovered.
3. If this environment does not support project-local skills, report that limitation. Do not claim installation in Dot's runtime; don't install globally or change machines without another authorization.
4. For the **current** work order, use the skill as a *read-only analysis method only*: report hidden links, needless links, surplus and special cases, using exact file paths in the three authorized reset documents. This is not permission to invoke its whole-repository refactoring steps.
5. A future, separate bounded work order must specify exact files, behavior constraints, tests, and approval before using its automated refactor functionality.

The working storefront and entire account hierarchy are preserved. Nothing here authorizes modifying Production, Staging, Cloudflare, Stripe, D1, R2, Owner accounts, other branches, or PR #9.
