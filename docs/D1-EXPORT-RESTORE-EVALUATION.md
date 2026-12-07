# D1 SQL export restore verification — isolated evaluation

This is an **offline rehearsal tool**, not a production backup scheduler, a remote D1 restore, or a verified disaster-recovery system.

It accepts an existing, trusted Cloudflare D1 SQL export, restores the SQL into a disposable local SQLite database, runs `PRAGMA integrity_check` and `PRAGMA foreign_key_check`, and optionally verifies required tables and expected row counts. It prints only metadata and checksums, not customer rows. The temporary restored database is deleted after the test.

## Run

```sh
python scripts/verify-d1-export.py /private/path/to/d1-export.sql \
  --require-table users --require-table orders \
  --count-manifest /private/path/to/expected-counts.json
python scripts/test-verify-d1-export.py -v
```

Example count manifest: `{"users": 2, "orders": 0}`. Values must be obtained from an independent, authorized snapshot of the same database state. Do not infer correctness from a table merely existing.

## Hard boundaries

- The SQL dump can contain customer identities and financial records. Never commit, print, or share the dump or its expected-counts manifest.
- Use only trusted exports; the tool executes their SQL as code inside local SQLite.
- The tool does **not** contact Cloudflare, create a backup, create or modify any D1 database, change R2, test a remote restore, or verify object-file recovery.
- Do not interpret successful local SQLite import as proof of Cloudflare D1 restore compatibility. A separate disposable D1 import and endpoint-level consistency test is required.
- R2 PDFs and cover objects require an independently verified R2 inventory and restore procedure. A D1 export alone cannot recover them.
- Use official Cloudflare D1 export/Time Travel procedures for collecting a backup. Cloudflare warns that a large export can temporarily make D1 unavailable; perform any Production export only under an approved operational plan.

Official references: https://developers.cloudflare.com/d1/best-practices/import-export-data/ and https://developers.cloudflare.com/workflows/examples/backup-d1/
