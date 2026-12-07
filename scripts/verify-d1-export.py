#!/usr/bin/env python3
"""Verify a trusted Cloudflare D1 SQL export by restoring it to disposable SQLite.

This program never connects to Cloudflare and never modifies the source export.
Do not use on untrusted SQL: SQLite executes the contents of the supplied dump.
"""
import argparse
import hashlib
import json
import sqlite3
import sys
import tempfile
from pathlib import Path


def identifier(name):
    return '"' + name.replace('"', '""') + '"'


def verify(export, expected_tables, expected_counts):
    if not export.is_file():
        raise ValueError('SQL export file not found')
    h = hashlib.sha256()
    with export.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(chunk)
    with tempfile.TemporaryDirectory(prefix='trg-d1-restore-') as temp:
        db = sqlite3.connect(str(Path(temp) / 'restored.sqlite'))
        try:
            db.execute('PRAGMA foreign_keys = OFF')
            with export.open('r', encoding='utf-8-sig') as stream:
                db.executescript(stream.read())
            check = db.execute('PRAGMA integrity_check').fetchall()
            if check != [('ok',)]:
                raise ValueError('SQLite integrity_check failed')
            fk = db.execute('PRAGMA foreign_key_check').fetchall()
            if fk:
                raise ValueError(f'Foreign-key violations: {len(fk)}')
            tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")}
            absent = sorted((set(expected_tables) | set(expected_counts)) - tables)
            if absent:
                raise ValueError('Required tables missing: ' + ', '.join(absent))
            counts = {}
            for name, desired in expected_counts.items():
                actual = db.execute(f'SELECT COUNT(*) FROM {identifier(name)}').fetchone()[0]
                counts[name] = actual
                if actual != desired:
                    raise ValueError(f'Count mismatch in {name}: expected {desired}, found {actual}')
            return {'verified': True, 'export_sha256': h.hexdigest(), 'tables_found': len(tables),
                    'integrity_check': 'ok', 'foreign_key_violations': 0, 'checked_row_counts': counts}
        finally:
            db.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sql_export', type=Path)
    parser.add_argument('--require-table', action='append', default=[], help='Required table; repeat for each')
    parser.add_argument('--count-manifest', type=Path,
                        help='JSON object mapping exact table names to expected nonnegative row counts')
    args = parser.parse_args()
    try:
        counts = json.loads(args.count_manifest.read_text(encoding='utf-8')) if args.count_manifest else {}
        if not isinstance(counts, dict) or any(not isinstance(k, str) or not k or type(v) is not int or v < 0 for k, v in counts.items()):
            raise ValueError('Count manifest must be a JSON object of table: nonnegative integer')
        result = verify(args.sql_export, args.require_table, counts)
        print(json.dumps(result, sort_keys=True))
    except (OSError, ValueError, sqlite3.Error, UnicodeError, json.JSONDecodeError) as exc:
        print(f'D1 export restore verification FAILED: {exc}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
