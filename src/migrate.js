export const SCHEMA_VERSION = 10;

export function runMigrations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER PRIMARY KEY
    );
  `);

  const row = db.prepare('SELECT version FROM schema_version ORDER BY version DESC LIMIT 1').get();
  let version = row?.version ?? 1;

  if (version < 2) {
    migrateToV2(db);
    db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(2);
    version = 2;
  }

  if (version < 3) {
    migrateToV3(db);
    db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(3);
    version = 3;
  }

  if (version < 4) {
    migrateToV4(db);
    db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(4);
    version = 4;
  }

  if (version < 5) {
    migrateToV5(db);
    db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(5);
    version = 5;
  }

  if (version < 6) {
    migrateToV6(db);
    db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(6);
    version = 6;
  }

  if (version < 7) {
    migrateToV7(db);
    db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(7);
    version = 7;
  }

  if (version < 8) {
    migrateToV8(db);
    db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(8);
    version = 8;
  }

  if (version < 9) {
    migrateToV9(db);
    db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(9);
    version = 9;
  }

  if (version < 10) {
    migrateToV10(db);
    db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(10);
    version = 10;
  }

  return version;
}

function migrateToV2(db) {
  try {
    db.exec(`ALTER TABLE files ADD COLUMN mtime_ms INTEGER DEFAULT 0;`);
  } catch (_) {}

  db.exec(`
    CREATE TABLE IF NOT EXISTS graph_snapshots (
      tag TEXT PRIMARY KEY,
      checkpoint TEXT,
      created_at INTEGER NOT NULL,
      db_path TEXT NOT NULL
    );
  `);
}

function migrateToV3(db) {
  db.exec(`PRAGMA foreign_keys=ON;`);
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_tables (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      dialect TEXT,
      start_line INTEGER
    );
    CREATE TABLE IF NOT EXISTS schema_columns (
      id TEXT PRIMARY KEY,
      table_id TEXT NOT NULL,
      name TEXT NOT NULL,
      col_type TEXT,
      nullable INTEGER DEFAULT 1,
      is_pk INTEGER DEFAULT 0,
      FOREIGN KEY(table_id) REFERENCES schema_tables(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS api_endpoints (
      id TEXT PRIMARY KEY,
      method TEXT NOT NULL,
      path TEXT NOT NULL,
      handler TEXT,
      file_path TEXT NOT NULL,
      start_line INTEGER,
      framework TEXT,
      auth_hint TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_schema_tables_file ON schema_tables(file_path);
    CREATE INDEX IF NOT EXISTS idx_api_endpoints_file ON api_endpoints(file_path);
    CREATE INDEX IF NOT EXISTS idx_api_endpoints_path ON api_endpoints(path);
  `);
}

function migrateToV4(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ui_screens (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      route_path TEXT,
      file_path TEXT NOT NULL,
      framework TEXT,
      component TEXT,
      start_line INTEGER
    );
    CREATE TABLE IF NOT EXISTS ui_navigation (
      id TEXT PRIMARY KEY,
      from_screen TEXT,
      to_route TEXT NOT NULL,
      link_text TEXT,
      file_path TEXT NOT NULL,
      start_line INTEGER,
      nav_type TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_ui_screens_file ON ui_screens(file_path);
    CREATE INDEX IF NOT EXISTS idx_ui_screens_route ON ui_screens(route_path);
    CREATE INDEX IF NOT EXISTS idx_ui_navigation_file ON ui_navigation(file_path);
  `);
}

function migrateToV5(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS doc_sections (
      id TEXT PRIMARY KEY,
      file_path TEXT NOT NULL,
      title TEXT NOT NULL,
      heading_level INTEGER,
      start_line INTEGER,
      doc_type TEXT
    );
    CREATE TABLE IF NOT EXISTS doc_requirements (
      id TEXT PRIMARY KEY,
      file_path TEXT NOT NULL,
      req_id TEXT NOT NULL,
      text TEXT,
      start_line INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_doc_sections_file ON doc_sections(file_path);
    CREATE INDEX IF NOT EXISTS idx_doc_requirements_file ON doc_requirements(file_path);
    CREATE INDEX IF NOT EXISTS idx_doc_requirements_req ON doc_requirements(req_id);
  `);
}

function migrateToV6(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS entities (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      entity_type TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS entity_touchpoints (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      touchpoint_type TEXT NOT NULL,
      touchpoint_ref TEXT,
      file_path TEXT,
      gap_status TEXT DEFAULT 'EXISTS',
      start_line INTEGER,
      FOREIGN KEY(entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(entity_type);
    CREATE INDEX IF NOT EXISTS idx_entity_touchpoints_entity ON entity_touchpoints(entity_id);
    CREATE INDEX IF NOT EXISTS idx_entity_touchpoints_gap ON entity_touchpoints(gap_status);
  `);
}

function migrateToV7(db) {
  try {
    db.exec(`ALTER TABLE dependencies ADD COLUMN confidence REAL DEFAULT 0.7;`);
  } catch (_) {}
  try {
    db.exec(`CREATE INDEX IF NOT EXISTS idx_dependencies_confidence ON dependencies(confidence);`);
  } catch (_) {}
}

function migrateToV8(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS symbol_embeddings (
      id TEXT PRIMARY KEY,
      file_path TEXT NOT NULL,
      symbol_name TEXT NOT NULL,
      symbol_type TEXT,
      start_line INTEGER,
      text TEXT,
      embedding BLOB NOT NULL,
      indexed_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_symbol_embeddings_file ON symbol_embeddings(file_path);
    CREATE INDEX IF NOT EXISTS idx_symbol_embeddings_name ON symbol_embeddings(symbol_name);
  `);
}

function migrateToV9(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS parse_manifest (
      extension TEXT PRIMARY KEY,
      file_count INTEGER NOT NULL,
      grammar_name TEXT,
      grammar_loaded INTEGER DEFAULT 0
    );
  `);
}

function migrateToV10(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS communities (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      directory TEXT NOT NULL,
      file_count INTEGER DEFAULT 0,
      total_pagerank REAL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS community_members (
      community_id TEXT NOT NULL,
      file_path TEXT NOT NULL,
      PRIMARY KEY (community_id, file_path),
      FOREIGN KEY(community_id) REFERENCES communities(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_communities_directory ON communities(directory);
    CREATE INDEX IF NOT EXISTS idx_community_members_file ON community_members(file_path);
  `);
}
