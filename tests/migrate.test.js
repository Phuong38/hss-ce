import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { runMigrations, SCHEMA_VERSION } from '../src/migrate.js';

const tempDb = path.resolve('./temp_migrate.db');
if (fs.existsSync(tempDb)) fs.unlinkSync(tempDb);

try {
  const db = new DatabaseSync(tempDb);
  db.exec(`CREATE TABLE IF NOT EXISTS files (path TEXT PRIMARY KEY, hash TEXT);`);
  const version = runMigrations(db);
  assert.strictEqual(version, SCHEMA_VERSION);

  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name);
  assert.ok(tables.includes('schema_version'));
  assert.ok(tables.includes('graph_snapshots'));
  db.close();
  console.log('✅ migrate.test.js passed');
} finally {
  if (fs.existsSync(tempDb)) fs.unlinkSync(tempDb);
}
