import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name('verify-d1-export.py')

class RestoreVerifierTests(unittest.TestCase):
    def run_verifier(self, sql, counts=None, required=None):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            dump = root / 'backup.sql'
            dump.write_text(sql, encoding='utf-8')
            command = [sys.executable, str(SCRIPT), str(dump)]
            if counts is not None:
                manifest = root / 'expected.json'
                manifest.write_text(json.dumps(counts))
                command += ['--count-manifest', str(manifest)]
            for table in required or []:
                command += ['--require-table', table]
            return subprocess.run(command, text=True, capture_output=True)

    def test_valid_export_restores_and_checks_counts(self):
        dump = """CREATE TABLE users (id INTEGER PRIMARY KEY);
CREATE TABLE orders (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id));
INSERT INTO users VALUES (1);
INSERT INTO orders VALUES (4, 1);"""
        result = self.run_verifier(dump, {'users': 1, 'orders': 1}, ['users', 'orders'])
        self.assertEqual(result.returncode, 0, result.stderr)
        parsed = json.loads(result.stdout)
        self.assertEqual(parsed['checked_row_counts']['orders'], 1)
        self.assertEqual(parsed['foreign_key_violations'], 0)

    def test_missing_table_fails(self):
        result = self.run_verifier('CREATE TABLE users(id INTEGER);', required=['orders'])
        self.assertEqual(result.returncode, 1)
        self.assertIn('Required tables missing', result.stderr)

    def test_row_count_mismatch_fails(self):
        result = self.run_verifier('CREATE TABLE users(id INTEGER);', counts={'users': 2})
        self.assertEqual(result.returncode, 1)
        self.assertIn('Count mismatch', result.stderr)

    def test_foreign_key_mismatch_fails(self):
        result = self.run_verifier('CREATE TABLE users(id INTEGER PRIMARY KEY); CREATE TABLE orders(id INTEGER, user_id INTEGER REFERENCES users(id)); INSERT INTO orders VALUES(1,100);')
        self.assertEqual(result.returncode, 1)
        self.assertIn('Foreign-key violations', result.stderr)

    def test_invalid_sql_fails(self):
        result = self.run_verifier('THIS IS NOT VALID SQL;')
        self.assertEqual(result.returncode, 1)

if __name__ == '__main__':
    unittest.main()
