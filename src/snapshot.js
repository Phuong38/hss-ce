import * as fs from 'node:fs';
import * as path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function getSnapshotsDir(rootDir) {
  return path.join(rootDir, '.hss-ce', 'snapshots');
}

export function createSnapshot(dbPath, rootDir, tag, checkpoint = null) {
  const snapshotsDir = getSnapshotsDir(rootDir);
  const tagDir = path.join(snapshotsDir, tag);
  if (!fs.existsSync(tagDir)) {
    fs.mkdirSync(tagDir, { recursive: true });
  }

  const destDb = path.join(tagDir, 'graph.db');

  try {
    const db = new DatabaseSync(dbPath);
    db.exec('PRAGMA wal_checkpoint(FULL);');
    db.exec(`
      CREATE TABLE IF NOT EXISTS graph_snapshots (
        tag TEXT PRIMARY KEY,
        checkpoint TEXT,
        created_at INTEGER NOT NULL,
        db_path TEXT NOT NULL
      );
    `);
    db.prepare(`
      INSERT INTO graph_snapshots (tag, checkpoint, created_at, db_path)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(tag) DO UPDATE SET
        checkpoint = excluded.checkpoint,
        created_at = excluded.created_at,
        db_path = excluded.db_path;
    `).run(tag, checkpoint, Date.now(), destDb);
    db.close();
  } catch (_) {}

  fs.copyFileSync(dbPath, destDb);
  for (const suffix of ['-wal', '-shm']) {
    const sidecar = dbPath + suffix;
    if (fs.existsSync(sidecar)) {
      try {
        fs.copyFileSync(sidecar, destDb + suffix);
      } catch (_) {}
    }
  }

  const meta = {
    tag,
    checkpoint,
    created_at: new Date().toISOString(),
    source_db: dbPath
  };
  fs.writeFileSync(path.join(tagDir, 'meta.json'), JSON.stringify(meta, null, 2));

  return { tag, path: destDb, checkpoint };
}

function openSnapshotDb(rootDir, tag) {
  const dbPath = path.join(getSnapshotsDir(rootDir), tag, 'graph.db');
  if (!fs.existsSync(dbPath)) {
    throw new Error(`Snapshot not found: ${tag}`);
  }
  return new DatabaseSync(dbPath);
}

export function diffSnapshots(rootDir, fromTag, toTag) {
  const fromDb = openSnapshotDb(rootDir, fromTag);
  const toDb = openSnapshotDb(rootDir, toTag);

  const diff = {
    from: fromTag,
    to: toTag,
    files: { added: [], removed: [], changed: [] },
    symbols: { added: [], removed: [] },
    routes: { added: [], removed: [] }
  };

  const fromFiles = new Map(
    fromDb.prepare('SELECT path, hash FROM files').all().map((r) => [r.path, r.hash])
  );
  const toFiles = new Map(
    toDb.prepare('SELECT path, hash FROM files').all().map((r) => [r.path, r.hash])
  );

  for (const [p, hash] of toFiles) {
    if (!fromFiles.has(p)) diff.files.added.push(p);
    else if (fromFiles.get(p) !== hash) diff.files.changed.push(p);
  }
  for (const p of fromFiles.keys()) {
    if (!toFiles.has(p)) diff.files.removed.push(p);
  }

  const fromSymbols = new Set(
    fromDb.prepare('SELECT id FROM symbols').all().map((r) => r.id)
  );
  const toSymbols = new Set(
    toDb.prepare('SELECT id FROM symbols').all().map((r) => r.id)
  );
  for (const id of toSymbols) {
    if (!fromSymbols.has(id)) diff.symbols.added.push(id);
  }
  for (const id of fromSymbols) {
    if (!toSymbols.has(id)) diff.symbols.removed.push(id);
  }

  try {
    const fromRoutes = new Set(
      fromDb.prepare("SELECT id FROM symbols WHERE type = 'route'").all().map((r) => r.id)
    );
    const toRoutes = new Set(
      toDb.prepare("SELECT id FROM symbols WHERE type = 'route'").all().map((r) => r.id)
    );
    for (const id of toRoutes) {
      if (!fromRoutes.has(id)) diff.routes.added.push(id);
    }
    for (const id of fromRoutes) {
      if (!toRoutes.has(id)) diff.routes.removed.push(id);
    }
  } catch (_) {}

  fromDb.close();
  toDb.close();

  return diff;
}

export function formatDiffMarkdown(diff) {
  let md = `# Snapshot Diff: ${diff.from} → ${diff.to}\n\n`;
  md += `## Files\n`;
  md += `- Added: ${diff.files.added.length}\n`;
  md += `- Removed: ${diff.files.removed.length}\n`;
  md += `- Changed: ${diff.files.changed.length}\n\n`;
  if (diff.files.added.length) md += `### Added\n${diff.files.added.map((f) => `- ${f}`).join('\n')}\n\n`;
  if (diff.files.removed.length) md += `### Removed\n${diff.files.removed.map((f) => `- ${f}`).join('\n')}\n\n`;
  if (diff.files.changed.length) md += `### Changed\n${diff.files.changed.map((f) => `- ${f}`).join('\n')}\n\n`;
  md += `## Symbols\n`;
  md += `- Added: ${diff.symbols.added.length}\n`;
  md += `- Removed: ${diff.symbols.removed.length}\n`;
  return md;
}
