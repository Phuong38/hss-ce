/**
 * Build entity cross-reference graph from facet tables (single DB pass, no repo rescan).
 */

function normalizeName(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function tokenSet(value) {
  return new Set(normalizeName(value).split(/\s+/).filter(Boolean));
}

function namesOverlap(a, b) {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.includes(nb) || nb.includes(na)) return true;
  const ta = tokenSet(a);
  const tb = tokenSet(b);
  let overlap = 0;
  for (const t of ta) {
    if (tb.has(t)) overlap++;
  }
  return overlap >= Math.min(2, Math.min(ta.size, tb.size));
}

export function buildCrossRef(db) {
  db.clearCrossRef();

  const entityByKey = new Map();

  const ensureEntity = (name, entityType) => {
    const key = `${entityType}:${normalizeName(name)}`;
    if (entityByKey.has(key)) return entityByKey.get(key);
    const id = db.insertEntity(name, entityType);
    entityByKey.set(key, id);
    return id;
  };

  const tables = db.db.prepare(`SELECT name, file_path, start_line FROM schema_tables`).all();
  for (const t of tables) {
    const entityId = ensureEntity(t.name, 'table');
    db.insertTouchpoint(entityId, 'schema', t.name, t.file_path, 'EXISTS', t.start_line);
  }

  const routes = db.db.prepare(`SELECT method, path, handler, file_path, start_line FROM api_endpoints`).all();
  for (const r of routes) {
    const label = `${r.method} ${r.path}`;
    const entityId = ensureEntity(label, 'route');
    db.insertTouchpoint(entityId, 'api', r.path, r.file_path, 'EXISTS', r.start_line);
  }

  const screens = db.db.prepare(`SELECT name, route_path, file_path, start_line FROM ui_screens`).all();
  for (const s of screens) {
    const label = s.route_path || s.name;
    const entityId = ensureEntity(label, 'screen');
    db.insertTouchpoint(entityId, 'ui', s.route_path || s.name, s.file_path, 'EXISTS', s.start_line);
  }

  const requirements = db.db.prepare(`SELECT req_id, text, file_path, start_line FROM doc_requirements`).all();
  for (const req of requirements) {
    const entityId = ensureEntity(req.req_id, 'requirement');
    db.insertTouchpoint(entityId, 'doc', req.req_id, req.file_path, 'EXISTS', req.start_line);

    for (const t of tables) {
      if (namesOverlap(req.text, t.name)) {
        const tableEntity = ensureEntity(t.name, 'table');
        db.insertTouchpoint(tableEntity, 'doc', req.req_id, req.file_path, 'EXISTS', req.start_line);
      }
    }
    for (const r of routes) {
      const routeLabel = r.path.split('/').filter(Boolean).pop() || r.path;
      if (namesOverlap(req.text, routeLabel) || namesOverlap(req.text, r.path)) {
        const routeEntity = ensureEntity(`${r.method} ${r.path}`, 'route');
        db.insertTouchpoint(routeEntity, 'doc', req.req_id, req.file_path, 'EXISTS', req.start_line);
      }
    }
    for (const s of screens) {
      if (namesOverlap(req.text, s.name) || (s.route_path && namesOverlap(req.text, s.route_path))) {
        const screenEntity = ensureEntity(s.route_path || s.name, 'screen');
        db.insertTouchpoint(screenEntity, 'doc', req.req_id, req.file_path, 'EXISTS', req.start_line);
      }
    }
  }

  const docSections = db.db.prepare(`SELECT title, file_path, start_line FROM doc_sections`).all();
  for (const section of docSections) {
    if (/feature|module|service/i.test(section.title)) {
      const entityId = ensureEntity(section.title, 'feature');
      db.insertTouchpoint(entityId, 'doc', section.title, section.file_path, 'EXISTS', section.start_line);
    }
  }

  for (const t of tables) {
    const entityId = ensureEntity(t.name, 'table');
    const hasApi = routes.some((r) => namesOverlap(r.path, t.name));
    const hasUi = screens.some((s) => namesOverlap(s.name, t.name) || namesOverlap(s.route_path || '', t.name));
    if (!hasApi) {
      db.insertTouchpoint(entityId, 'api', `/${t.name}`, null, 'GAP', null);
    }
    if (!hasUi) {
      db.insertTouchpoint(entityId, 'ui', t.name, null, 'GAP', null);
    }
  }

  return db.getCrossRefStats();
}
