import { DatabaseSync } from 'node:sqlite';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { runMigrations } from './migrate.js';

export class CodeDatabase {
  constructor(dbPath, performanceConfig = {}) {
    this.dbPath = dbPath;
    this.performanceConfig = performanceConfig;
    this._batchDepth = 0;
    this._ftsQueue = [];
    const dir = path.dirname(dbPath);
    if (dir !== '.' && !fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this._applyPragmas();
    this.init();
    runMigrations(this.db);
  }

  _applyPragmas() {
    if (this.performanceConfig.sqlite_wal !== false) {
      this.db.exec('PRAGMA journal_mode=WAL;');
      this.db.exec('PRAGMA synchronous=NORMAL;');
      this.db.exec('PRAGMA cache_size=-64000;');
      this.db.exec('PRAGMA temp_store=MEMORY;');
      this.db.exec('PRAGMA foreign_keys=ON;');
    }
  }

  beginBatch() {
    if (this._batchDepth === 0) {
      this.db.exec('BEGIN IMMEDIATE;');
    }
    this._batchDepth++;
  }

  commitBatch() {
    if (this._batchDepth <= 0) return;
    this._batchDepth--;
    if (this._batchDepth === 0) {
      this.db.exec('COMMIT;');
      this.flushFtsQueue();
    }
  }

  rollbackBatch() {
    if (this._batchDepth > 0) {
      this.db.exec('ROLLBACK;');
      this._batchDepth = 0;
      this._ftsQueue = [];
    }
  }

  queueFts(filePath, content) {
    this._ftsQueue.push({ filePath, content });
  }

  flushFtsQueue() {
    if (this._ftsQueue.length === 0) return;
    const deleteStmt = this.db.prepare(`DELETE FROM file_contents_fts WHERE path = ?;`);
    const insertStmt = this.db.prepare(`
      INSERT INTO file_contents_fts (path, content) VALUES (?, ?);
    `);
    for (const { filePath, content } of this._ftsQueue) {
      deleteStmt.run(filePath);
      insertStmt.run(filePath, content);
    }
    this._ftsQueue = [];
  }

  init() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS files (
        path TEXT PRIMARY KEY,
        hash TEXT NOT NULL,
        pagerank REAL DEFAULT 1.0,
        last_indexed INTEGER NOT NULL,
        layer TEXT DEFAULT 'service',
        summary TEXT
      );
    `);

    // Dynamically alter table for backward compatibility
    try {
      this.db.exec(`ALTER TABLE files ADD COLUMN layer TEXT DEFAULT 'service';`);
    } catch (_) {}
    try {
      this.db.exec(`ALTER TABLE files ADD COLUMN summary TEXT;`);
    } catch (_) {}
    try {
      this.db.exec(`ALTER TABLE files ADD COLUMN complexity REAL DEFAULT 1.0;`);
    } catch (_) {}
    try {
      this.db.exec(`ALTER TABLE files ADD COLUMN coupling_in INTEGER DEFAULT 0;`);
    } catch (_) {}
    try {
      this.db.exec(`ALTER TABLE files ADD COLUMN coupling_out INTEGER DEFAULT 0;`);
    } catch (_) {}
    try {
      this.db.exec(`ALTER TABLE files ADD COLUMN fragility REAL DEFAULT 1.0;`);
    } catch (_) {}

    this.db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS file_contents_fts USING fts5(
        path UNINDEXED,
        content
      );
    `);

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS symbols (
        id TEXT PRIMARY KEY,
        file_path TEXT NOT NULL,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        signature TEXT,
        start_line INTEGER,
        end_line INTEGER,
        FOREIGN KEY(file_path) REFERENCES files(path) ON DELETE CASCADE
      );
    `);

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS dependencies (
        from_file TEXT NOT NULL,
        to_file TEXT NOT NULL,
        symbol TEXT NOT NULL,
        FOREIGN KEY(from_file) REFERENCES files(path) ON DELETE CASCADE
      );
    `);

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS session_actions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        action_type TEXT NOT NULL,
        file_path TEXT,
        symbol TEXT,
        timestamp INTEGER NOT NULL
      );
    `);

    // Create indexes for fast queries
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_symbols_file_path ON symbols(file_path);`);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_symbols_name ON symbols(name);`);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_dependencies_from ON dependencies(from_file);`);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_dependencies_symbol ON dependencies(symbol);`);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_session_actions_timestamp ON session_actions(timestamp);`);
  }

  saveFileContentFts(filePath, content, defer = false) {
    if (defer || this._batchDepth > 0) {
      this.queueFts(filePath, content);
      return;
    }
    this.db.prepare(`DELETE FROM file_contents_fts WHERE path = ?;`).run(filePath);
    const stmt = this.db.prepare(`
      INSERT INTO file_contents_fts (path, content)
      VALUES (?, ?);
    `);
    stmt.run(filePath, content);
  }

  searchCodeFts(query) {
    const terms = query
      .split(/[\s,.:;'"(){}[\]+\-*\/\\&|^~%!?<>@#$]+/g)
      .map(t => t.trim())
      .filter(Boolean);
    if (terms.length === 0) return [];
    const ftsQuery = terms.map(t => `"${t}"`).join(' AND ');

    try {
      const stmt = this.db.prepare(`
        SELECT fts.path, files.pagerank, bm25(file_contents_fts) as bm25_score
        FROM file_contents_fts fts
        JOIN files ON files.path = fts.path
        WHERE file_contents_fts MATCH ?
        ORDER BY bm25_score ASC, files.pagerank DESC
        LIMIT 50;
      `);
      return stmt.all(ftsQuery);
    } catch (err) {
      try {
        const stmtSimple = this.db.prepare(`
          SELECT fts.path, files.pagerank, bm25(file_contents_fts) as bm25_score
          FROM file_contents_fts fts
          JOIN files ON files.path = fts.path
          WHERE file_contents_fts MATCH ?
          ORDER BY bm25_score ASC, files.pagerank DESC
          LIMIT 50;
        `);
        return stmtSimple.all(terms.map(t => `"${t}"`).join(' OR '));
      } catch (err2) {
        console.error('FTS search error:', err2.message);
        return [];
      }
    }
  }

  saveFile(filePath, hash, layer = 'service', summary = null, complexity = 1.0, mtimeMs = 0) {
    const stmt = this.db.prepare(`
      INSERT INTO files (path, hash, last_indexed, layer, summary, complexity, mtime_ms)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(path) DO UPDATE SET 
        hash = excluded.hash, 
        last_indexed = excluded.last_indexed,
        layer = excluded.layer,
        summary = COALESCE(excluded.summary, files.summary),
        complexity = excluded.complexity,
        mtime_ms = excluded.mtime_ms;
    `);
    stmt.run(filePath, hash, Date.now(), layer, summary, complexity, mtimeMs);
  }

  updateFileMetrics(filePath, complexity, couplingIn, couplingOut, fragility) {
    const stmt = this.db.prepare(`
      UPDATE files 
      SET complexity = ?, coupling_in = ?, coupling_out = ?, fragility = ?
      WHERE path = ?;
    `);
    stmt.run(complexity, couplingIn, couplingOut, fragility, filePath);
  }

  updateFileMetadata(filePath, layer, summary) {
    const stmt = this.db.prepare(`
      UPDATE files 
      SET layer = ?, summary = ?
      WHERE path = ?;
    `);
    stmt.run(layer, summary, filePath);
  }

  logSessionAction(actionType, filePath, symbol = null) {
    const stmt = this.db.prepare(`
      INSERT INTO session_actions (action_type, file_path, symbol, timestamp)
      VALUES (?, ?, ?, ?);
    `);
    stmt.run(actionType, filePath, symbol, Date.now());
  }

  getRecentActiveFiles(limitHours = 24) {
    const cutOff = Date.now() - (limitHours * 60 * 60 * 1000);
    const stmt = this.db.prepare(`
      SELECT DISTINCT file_path 
      FROM session_actions 
      WHERE timestamp >= ? AND file_path IS NOT NULL;
    `);
    const rows = stmt.all(cutOff);
    return rows.map(r => r.file_path);
  }

  deleteFile(filePath) {
    try {
      this.db.prepare(`DELETE FROM file_contents_fts WHERE path = ?;`).run(filePath);
    } catch (_) {}
    // Foreign key with ON DELETE CASCADE will handle symbols and dependencies
    const stmt = this.db.prepare(`DELETE FROM files WHERE path = ?;`);
    stmt.run(filePath);
  }

  getFile(filePath) {
    const stmt = this.db.prepare(`SELECT * FROM files WHERE path = ?;`);
    const results = stmt.all(filePath);
    return results.length > 0 ? results[0] : null;
  }

  getAllFiles() {
    return this.db.prepare(`SELECT * FROM files;`).all();
  }

  clearFileSymbolsAndDependencies(filePath) {
    this.db.prepare(`DELETE FROM symbols WHERE file_path = ?;`).run(filePath);
    this.db.prepare(`DELETE FROM dependencies WHERE from_file = ?;`).run(filePath);
    this.clearFacetDataForFile(filePath);
  }

  clearFacetDataForFile(filePath) {
    try {
      this.db.prepare(`DELETE FROM schema_tables WHERE file_path = ?;`).run(filePath);
      this.db.prepare(`DELETE FROM api_endpoints WHERE file_path = ?;`).run(filePath);
      this.db.prepare(`DELETE FROM ui_screens WHERE file_path = ?;`).run(filePath);
      this.db.prepare(`DELETE FROM ui_navigation WHERE file_path = ?;`).run(filePath);
      this.db.prepare(`DELETE FROM doc_sections WHERE file_path = ?;`).run(filePath);
      this.db.prepare(`DELETE FROM doc_requirements WHERE file_path = ?;`).run(filePath);
    } catch (_) {}
  }

  saveSchemaFacet(filePath, data) {
    if (!data?.tables?.length) return;
    const insertTable = this.db.prepare(`
      INSERT INTO schema_tables (id, name, file_path, dialect, start_line)
      VALUES (?, ?, ?, ?, ?);
    `);
    const insertCol = this.db.prepare(`
      INSERT INTO schema_columns (id, table_id, name, col_type, nullable, is_pk)
      VALUES (?, ?, ?, ?, ?, ?);
    `);
    for (const table of data.tables) {
      const tableId = `${filePath}:${table.name}`;
      insertTable.run(tableId, table.name, filePath, table.dialect || null, table.start_line || null);
      for (const col of table.columns || []) {
        const colId = `${tableId}:${col.name}`;
        insertCol.run(
          colId,
          tableId,
          col.name,
          col.col_type || null,
          col.nullable === false ? 0 : 1,
          col.is_pk ? 1 : 0
        );
      }
    }
  }

  saveApiFacet(filePath, data) {
    if (!data?.endpoints?.length) return;
    const insert = this.db.prepare(`
      INSERT INTO api_endpoints (id, method, path, handler, file_path, start_line, framework, auth_hint)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?);
    `);
    for (const ep of data.endpoints) {
      const id = `${filePath}:${ep.method}:${ep.path}:${ep.start_line || 0}`;
      insert.run(
        id,
        ep.method,
        ep.path,
        ep.handler || null,
        filePath,
        ep.start_line || null,
        ep.framework || null,
        ep.auth_hint || null
      );
    }
  }

  getRoutes(filter = {}) {
    let sql = `SELECT method, path, handler, file_path, start_line, framework, auth_hint FROM api_endpoints`;
    const clauses = [];
    const params = [];
    if (filter.method) {
      clauses.push('method = ?');
      params.push(filter.method.toUpperCase());
    }
    if (filter.pathPrefix) {
      clauses.push('path LIKE ?');
      params.push(filter.pathPrefix + '%');
    }
    if (filter.framework) {
      clauses.push('framework = ?');
      params.push(filter.framework);
    }
    if (clauses.length) sql += ' WHERE ' + clauses.join(' AND ');
    sql += ' ORDER BY path, method';
    return this.db.prepare(sql).all(...params);
  }

  getSchemaTables(filter = {}) {
    const tables = this.db.prepare(`
      SELECT id, name, file_path, dialect, start_line FROM schema_tables
      ORDER BY name
    `).all();
    const colStmt = this.db.prepare(`
      SELECT name, col_type, nullable, is_pk FROM schema_columns WHERE table_id = ? ORDER BY name
    `);
    return tables.map((t) => ({
      ...t,
      columns: colStmt.all(t.id).map((c) => ({
        name: c.name,
        type: c.col_type,
        nullable: c.nullable === 1,
        primary_key: c.is_pk === 1
      }))
    })).filter((t) => {
      if (filter.name && t.name !== filter.name) return false;
      if (filter.dialect && t.dialect !== filter.dialect) return false;
      return true;
    });
  }

  saveUiFacet(filePath, data) {
    if (!data) return;
    const insertScreen = this.db.prepare(`
      INSERT INTO ui_screens (id, name, route_path, file_path, framework, component, start_line)
      VALUES (?, ?, ?, ?, ?, ?, ?);
    `);
    for (const screen of data.screens || []) {
      const id = `${filePath}:${screen.component || screen.name}:${screen.start_line || 0}`;
      insertScreen.run(
        id,
        screen.name,
        screen.route_path || null,
        filePath,
        screen.framework || null,
        screen.component || screen.name,
        screen.start_line || null
      );
    }
    const insertNav = this.db.prepare(`
      INSERT INTO ui_navigation (id, from_screen, to_route, link_text, file_path, start_line, nav_type)
      VALUES (?, ?, ?, ?, ?, ?, ?);
    `);
    for (const nav of data.navigation || []) {
      const id = `${filePath}:${nav.to_route}:${nav.start_line || 0}`;
      insertNav.run(
        id,
        nav.from_screen || null,
        nav.to_route,
        nav.link_text || null,
        filePath,
        nav.start_line || null,
        nav.nav_type || null
      );
    }
  }

  getUiScreens(filter = {}) {
    let sql = `SELECT name, route_path, file_path, framework, component, start_line FROM ui_screens`;
    const clauses = [];
    const params = [];
    if (filter.framework) {
      clauses.push('framework = ?');
      params.push(filter.framework);
    }
    if (filter.routePrefix) {
      clauses.push('route_path LIKE ?');
      params.push(filter.routePrefix + '%');
    }
    if (clauses.length) sql += ' WHERE ' + clauses.join(' AND ');
    sql += ' ORDER BY route_path, name';
    return this.db.prepare(sql).all(...params);
  }

  getUiNavigation(filter = {}) {
    let sql = `SELECT from_screen, to_route, link_text, file_path, start_line, nav_type FROM ui_navigation`;
    const params = [];
    if (filter.fromScreen) {
      sql += ' WHERE from_screen = ?';
      params.push(filter.fromScreen);
    }
    sql += ' ORDER BY from_screen, to_route';
    return this.db.prepare(sql).all(...params);
  }

  saveDocFacet(filePath, data) {
    if (!data) return;
    const insertSection = this.db.prepare(`
      INSERT INTO doc_sections (id, file_path, title, heading_level, start_line, doc_type)
      VALUES (?, ?, ?, ?, ?, ?);
    `);
    for (const section of data.sections || []) {
      const id = `${filePath}:${section.start_line}:${section.title}`;
      insertSection.run(
        id,
        filePath,
        section.title,
        section.heading_level || null,
        section.start_line || null,
        section.doc_type || data.doc_type || 'markdown'
      );
    }
    const insertReq = this.db.prepare(`
      INSERT INTO doc_requirements (id, file_path, req_id, text, start_line)
      VALUES (?, ?, ?, ?, ?);
    `);
    for (const req of data.requirements || []) {
      const id = `${filePath}:${req.req_id}`;
      insertReq.run(id, filePath, req.req_id, req.text || null, req.start_line || null);
    }
  }

  getDocSections(filter = {}) {
    let sql = `SELECT title, heading_level, file_path, start_line, doc_type FROM doc_sections`;
    const clauses = [];
    const params = [];
    if (filter.docType) {
      clauses.push('doc_type = ?');
      params.push(filter.docType);
    }
    if (filter.titlePrefix) {
      clauses.push('title LIKE ?');
      params.push(filter.titlePrefix + '%');
    }
    if (clauses.length) sql += ' WHERE ' + clauses.join(' AND ');
    sql += ' ORDER BY file_path, start_line';
    return this.db.prepare(sql).all(...params);
  }

  getDocRequirements(filter = {}) {
    let sql = `SELECT req_id, text, file_path, start_line FROM doc_requirements`;
    const params = [];
    if (filter.reqId) {
      sql += ' WHERE req_id = ?';
      params.push(filter.reqId);
    }
    sql += ' ORDER BY req_id';
    return this.db.prepare(sql).all(...params);
  }

  getDocIndex(filter = {}) {
    return {
      sections: this.getDocSections(filter),
      requirements: this.getDocRequirements(filter)
    };
  }

  clearCrossRef() {
    try {
      this.db.exec(`DELETE FROM entity_touchpoints; DELETE FROM entities;`);
    } catch (_) {}
  }

  insertEntity(name, entityType) {
    const id = `${entityType}:${name}`;
    this.db.prepare(`
      INSERT INTO entities (id, name, entity_type) VALUES (?, ?, ?)
      ON CONFLICT(id) DO NOTHING;
    `).run(id, name, entityType);
    return id;
  }

  insertTouchpoint(entityId, touchpointType, touchpointRef, filePath, gapStatus, startLine) {
    const id = `${entityId}:${touchpointType}:${touchpointRef || 'none'}:${filePath || 'gap'}`;
    this.db.prepare(`
      INSERT INTO entity_touchpoints (id, entity_id, touchpoint_type, touchpoint_ref, file_path, gap_status, start_line)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO NOTHING;
    `).run(id, entityId, touchpointType, touchpointRef, filePath, gapStatus || 'EXISTS', startLine);
  }

  getEntities(filter = {}) {
    let sql = `SELECT id, name, entity_type FROM entities`;
    const params = [];
    if (filter.entityType) {
      sql += ' WHERE entity_type = ?';
      params.push(filter.entityType);
    }
    sql += ' ORDER BY entity_type, name';
    return this.db.prepare(sql).all(...params);
  }

  getEntityTouchpoints(filter = {}) {
    let sql = `
      SELECT entity_id, touchpoint_type, touchpoint_ref, file_path, gap_status, start_line
      FROM entity_touchpoints
    `;
    const params = [];
    if (filter.entityId) {
      sql += ' WHERE entity_id = ?';
      params.push(filter.entityId);
    }
    sql += ' ORDER BY entity_id, touchpoint_type';
    return this.db.prepare(sql).all(...params);
  }

  getCrossRefStats() {
    const entities = this.db.prepare(`SELECT COUNT(*) as c FROM entities`).get().c;
    const touchpoints = this.db.prepare(`SELECT COUNT(*) as c FROM entity_touchpoints`).get().c;
    const gaps = this.db.prepare(`SELECT COUNT(*) as c FROM entity_touchpoints WHERE gap_status = 'GAP'`).get().c;
    return { entities, touchpoints, gaps };
  }

  saveSymbol(filePath, name, type, signature, startLine, endLine) {
    const id = `${filePath}:${name}:${type}:${startLine}`;
    const stmt = this.db.prepare(`
      INSERT INTO symbols (id, file_path, name, type, signature, start_line, end_line)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO NOTHING;
    `);
    stmt.run(id, filePath, name, type, signature, startLine, endLine);
  }

  saveDependency(fromFile, toFile, symbol, confidence = 0.7) {
    const stmt = this.db.prepare(`
      INSERT INTO dependencies (from_file, to_file, symbol, confidence)
      VALUES (?, ?, ?, ?);
    `);
    stmt.run(fromFile, toFile, symbol, confidence);
  }

  getDependencies(filter = {}) {
    let sql = `SELECT from_file, to_file, symbol, confidence FROM dependencies`;
    const clauses = [];
    const params = [];
    if (filter.fromFile) {
      clauses.push('from_file = ?');
      params.push(filter.fromFile);
    }
    if (filter.toFile) {
      clauses.push('to_file = ?');
      params.push(filter.toFile);
    }
    if (filter.minConfidence !== undefined) {
      clauses.push('COALESCE(confidence, 0.7) >= ?');
      params.push(filter.minConfidence);
    }
    if (clauses.length) sql += ' WHERE ' + clauses.join(' AND ');
    return this.db.prepare(sql).all(...params);
  }

  clearSymbolEmbeddings() {
    try {
      this.db.exec(`DELETE FROM symbol_embeddings;`);
    } catch (_) {}
  }

  saveSymbolEmbedding(id, filePath, symbolName, symbolType, startLine, text, embedding) {
    const buf = Buffer.from(embedding.buffer, embedding.byteOffset, embedding.byteLength);
    this.db.prepare(`
      INSERT INTO symbol_embeddings (id, file_path, symbol_name, symbol_type, start_line, text, embedding, indexed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        embedding = excluded.embedding,
        text = excluded.text,
        indexed_at = excluded.indexed_at;
    `).run(id, filePath, symbolName, symbolType, startLine, text, buf, Date.now());
  }

  getSymbolEmbeddings() {
    try {
      return this.db.prepare(`
        SELECT id, file_path, symbol_name, symbol_type, start_line, text, embedding
        FROM symbol_embeddings
      `).all();
    } catch {
      return [];
    }
  }

  getSemanticIndexStats() {
    try {
      const count = this.db.prepare(`SELECT COUNT(*) as c FROM symbol_embeddings`).get().c;
      const latest = this.db.prepare(`SELECT MAX(indexed_at) as t FROM symbol_embeddings`).get().t;
      return { symbol_count: count, last_indexed_at: latest || null };
    } catch {
      return { symbol_count: 0, last_indexed_at: null };
    }
  }

  saveParseManifest(rows) {
    try {
      this.db.exec(`DELETE FROM parse_manifest;`);
      const stmt = this.db.prepare(`
        INSERT INTO parse_manifest (extension, file_count, grammar_name, grammar_loaded)
        VALUES (?, ?, ?, ?);
      `);
      for (const row of rows) {
        stmt.run(row.extension, row.file_count, row.grammar_name, row.grammar_loaded || 0);
      }
    } catch (_) {}
  }

  getParseManifest() {
    try {
      return this.db.prepare(`SELECT extension, file_count, grammar_name, grammar_loaded FROM parse_manifest ORDER BY file_count DESC`).all();
    } catch {
      return [];
    }
  }

  clearCommunities() {
    try {
      this.db.exec(`DELETE FROM community_members; DELETE FROM communities;`);
    } catch (_) {}
  }

  insertCommunity(id, name, directory, fileCount, totalPagerank) {
    this.db.prepare(`
      INSERT INTO communities (id, name, directory, file_count, total_pagerank)
      VALUES (?, ?, ?, ?, ?);
    `).run(id, name, directory, fileCount, totalPagerank);
  }

  insertCommunityMember(communityId, filePath) {
    this.db.prepare(`
      INSERT INTO community_members (community_id, file_path) VALUES (?, ?)
      ON CONFLICT(community_id, file_path) DO NOTHING;
    `).run(communityId, filePath);
  }

  getCommunities(filter = {}) {
    let sql = `SELECT id, name, directory, file_count, total_pagerank FROM communities`;
    const params = [];
    if (filter.directory) {
      sql += ' WHERE directory = ?';
      params.push(filter.directory);
    }
    sql += ' ORDER BY total_pagerank DESC, file_count DESC';
    return this.db.prepare(sql).all(...params);
  }

  getCommunityMembers(communityId) {
    return this.db.prepare(`
      SELECT file_path FROM community_members WHERE community_id = ? ORDER BY file_path
    `).all(communityId);
  }

  getCallers(symbolName) {
    // Find files that depend on this symbol name
    const stmt = this.db.prepare(`
      SELECT DISTINCT from_file as file_path, symbol 
      FROM dependencies 
      WHERE symbol = ?;
    `);
    return stmt.all(symbolName);
  }

  getDefinition(symbolName) {
    // Find files and location where this symbol is defined
    const stmt = this.db.prepare(`
      SELECT file_path, name, type, signature, start_line, end_line 
      FROM symbols 
      WHERE name = ?;
    `);
    return stmt.all(symbolName);
  }

  searchSymbols(query) {
    // Fuzzy search for symbol names matching the query pattern
    const stmt = this.db.prepare(`
      SELECT file_path, name, type, signature, start_line, end_line 
      FROM symbols 
      WHERE name LIKE ?;
    `);
    return stmt.all(`%${query}%`);
  }

  getDependencyPath(fromFile, toFile) {
    const deps = this.db.prepare('SELECT from_file, to_file, symbol FROM dependencies;').all();
    const adj = {};
    for (const row of deps) {
      if (!adj[row.from_file]) adj[row.from_file] = [];
      adj[row.from_file].push({ to: row.to_file, symbol: row.symbol });
    }

    const queue = [[fromFile, []]];
    const visited = new Set([fromFile]);

    while (queue.length > 0) {
      const [curr, path] = queue.shift();
      if (curr === toFile) {
        return path;
      }

      const neighbors = adj[curr] || [];
      for (const edge of neighbors) {
        if (!visited.has(edge.to)) {
          visited.add(edge.to);
          const newPath = [...path, { from: curr, to: edge.to, symbol: edge.symbol }];
          queue.push([edge.to, newPath]);
        }
      }
    }
    return null;
  }

  updatePageRanks(ranks) {
    const stmt = this.db.prepare(`UPDATE files SET pagerank = ? WHERE path = ?;`);
    for (const [filePath, rank] of Object.entries(ranks)) {
      stmt.run(rank, filePath);
    }
  }

  getSkeletonMap() {
    const files = this.db.prepare(`SELECT path, pagerank, layer, summary, complexity, coupling_in, coupling_out, fragility FROM files ORDER BY pagerank DESC;`).all();
    const map = [];
    for (const file of files) {
      const symbols = this.db.prepare(`
        SELECT name, type, signature 
        FROM symbols 
        WHERE file_path = ?
        ORDER BY start_line ASC;
      `).all(file.path);
      map.push({
        path: file.path,
        pagerank: file.pagerank,
        layer: file.layer || 'service',
        summary: file.summary || null,
        complexity: file.complexity || 1.0,
        coupling_in: file.coupling_in || 0,
        coupling_out: file.coupling_out || 0,
        fragility: file.fragility || 1.0,
        symbols: symbols.map(s => ({
          name: s.name,
          type: s.type,
          signature: s.signature
        }))
      });
    }
    return map;
  }

  close() {
    this.flushFtsQueue();
    this.db.close();
  }

  getChangeImpact(target, maxDepth = 5, options = {}) {
    const minConfidence = options.minConfidence ?? 0;
    let startFiles = [];

    const fileCheck = this.db.prepare('SELECT path FROM files WHERE path = ?;').all(target);
    if (fileCheck.length > 0) {
      startFiles.push(target);
    } else {
      const symbolCheck = this.db.prepare('SELECT DISTINCT file_path FROM symbols WHERE name = ?;').all(target);
      if (symbolCheck.length > 0) {
        startFiles = symbolCheck.map(r => r.file_path);
      }
    }

    if (startFiles.length === 0) {
      return {
        target,
        type: 'unknown',
        impactedFiles: []
      };
    }

    const targetType = fileCheck.length > 0 ? 'file' : 'symbol';
    const visited = new Set(startFiles);
    const impactedFiles = [];
    const parent = new Map();
    for (const file of startFiles) {
      parent.set(file, null);
    }

    let frontier = [...startFiles];
    let depth = 0;

    const buildPath = (file) => {
      const path = [];
      let cur = file;
      while (parent.get(cur)) {
        const edge = parent.get(cur);
        path.unshift({
          from: edge.from,
          to: cur,
          symbol: edge.symbol,
          confidence: edge.confidence
        });
        cur = edge.from;
      }
      return path;
    };

    while (frontier.length > 0 && depth < maxDepth) {
      const placeholders = frontier.map(() => '?').join(',');
      const stmt = this.db.prepare(`
        SELECT from_file, to_file, symbol, COALESCE(confidence, 0.7) as confidence
        FROM dependencies
        WHERE to_file IN (${placeholders}) AND COALESCE(confidence, 0.7) >= ?;
      `);
      const importers = stmt.all(...frontier, minConfidence);
      const nextFrontier = [];

      for (const imp of importers) {
        if (!visited.has(imp.from_file)) {
          visited.add(imp.from_file);
          parent.set(imp.from_file, {
            from: imp.to_file,
            symbol: imp.symbol,
            confidence: imp.confidence
          });
          impactedFiles.push({
            filePath: imp.from_file,
            depth: depth + 1,
            importedSymbol: imp.symbol,
            confidence: imp.confidence,
            path: buildPath(imp.from_file)
          });
          nextFrontier.push(imp.from_file);
        }
      }

      frontier = nextFrontier;
      depth += 1;
    }

    return {
      target,
      type: targetType,
      startFiles,
      impactedFiles
    };
  }
}
