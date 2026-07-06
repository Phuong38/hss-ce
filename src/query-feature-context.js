import { traceFlow } from './trace-flow.js';

function normalize(value) {
  return String(value || '').toLowerCase();
}

function scoreMatch(query, candidate) {
  const q = normalize(query);
  const c = normalize(candidate);
  if (!q || !c) return 0;
  if (c === q) return 100;
  if (c.includes(q)) return 80;
  if (q.includes(c)) return 60;
  const qTokens = q.split(/\s+/).filter(Boolean);
  let hits = 0;
  for (const t of qTokens) {
    if (c.includes(t)) hits++;
  }
  return hits * 20;
}

export function queryFeatureContext(db, featureName, options = {}) {
  const limit = options.limit || 20;
  const entities = db.getEntities();
  const scored = entities
    .map((e) => ({ ...e, score: scoreMatch(featureName, e.name) }))
    .filter((e) => e.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  const entityIds = new Set(scored.map((e) => e.id));
  const touchpoints = db.getEntityTouchpoints().filter((tp) => entityIds.has(tp.entity_id));

  const routes = db.getRoutes().filter((r) =>
    scoreMatch(featureName, r.path) > 0 || scoreMatch(featureName, r.handler || '') > 0
  );
  const tables = db.getSchemaTables().filter((t) => scoreMatch(featureName, t.name) > 0);
  const screens = db.getUiScreens().filter((s) =>
    scoreMatch(featureName, s.name) > 0 || scoreMatch(featureName, s.route_path || '') > 0
  );
  const docSections = db.getDocSections().filter((s) => scoreMatch(featureName, s.title) > 0);
  const requirements = db.getDocRequirements().filter((r) =>
    scoreMatch(featureName, r.req_id) > 0 || scoreMatch(featureName, r.text) > 0
  );

  const gaps = touchpoints.filter((tp) => tp.gap_status === 'GAP' || tp.gap_status === 'CREATE');

  const result = {
    feature: featureName,
    entities: scored,
    touchpoints,
    routes: routes.slice(0, limit),
    schema_tables: tables.slice(0, limit),
    ui_screens: screens.slice(0, limit),
    doc_sections: docSections.slice(0, limit),
    requirements: requirements.slice(0, limit),
    gaps
  };

  if (options.includeChunks) {
    result.chunks = buildChunksFromContext(result, options);
  }

  if (options.includeBrief !== false) {
    result.brief = buildFeatureContextBrief(db, featureName, {
      ...options,
      _ctx: result
    });
  }

  return result;
}

export function buildChunks(db, featureName, options = {}) {
  const ctx = queryFeatureContext(db, featureName, { limit: options.limit || 10, includeBrief: false });
  return buildChunksFromContext(ctx, options);
}

function buildChunksFromContext(ctx, options = {}) {
  const chunks = [];
  for (const req of ctx.requirements) {
    chunks.push({
      type: 'requirement',
      id: req.req_id,
      text: `## ${req.req_id}\n${req.text}\nSource: ${req.file_path}:${req.start_line}`
    });
  }
  for (const route of ctx.routes) {
    chunks.push({
      type: 'api',
      id: `${route.method}:${route.path}`,
      text: `## API ${route.method} ${route.path}\nHandler: ${route.handler || 'n/a'}\nFile: ${route.file_path}`
    });
  }
  for (const table of ctx.schema_tables) {
    const cols = (table.columns || []).map((c) => `- ${c.name} (${c.type || 'unknown'})`).join('\n');
    chunks.push({
      type: 'schema',
      id: table.name,
      text: `## Table ${table.name}\n${cols}\nFile: ${table.file_path}`
    });
  }
  for (const screen of ctx.ui_screens) {
    chunks.push({
      type: 'ui',
      id: screen.route_path || screen.name,
      text: `## Screen ${screen.name}\nRoute: ${screen.route_path || 'n/a'}\nFile: ${screen.file_path}`
    });
  }
  for (const section of ctx.doc_sections) {
    chunks.push({
      type: 'doc',
      id: section.title,
      text: `## ${section.title}\nFile: ${section.file_path}:${section.start_line}`
    });
  }

  return chunks.slice(0, options.limit || 20);
}

function classifyGapStatus(status) {
  if (status === 'GAP' || status === 'CREATE') return 'CREATE';
  if (status === 'MODIFY') return 'MODIFY';
  return 'EXISTS';
}

function inferFileLayer(filePath, fileRow, uiFiles, routeFiles) {
  const norm = filePath.replace(/\\/g, '/');
  if (routeFiles.has(norm)) return 'API';
  if (uiFiles.has(norm)) return 'View';
  if (fileRow?.layer === 'storage') return 'DAO';
  if (fileRow?.layer === 'entrypoint') return 'Controller';
  if (fileRow?.layer === 'documentation' || norm.endsWith('.md')) return 'Doc';
  if (fileRow?.layer === 'config' || norm.includes('config')) return 'Config';
  if (/test|spec|__tests__/.test(norm)) return 'Test';
  return 'Service';
}

function emptyAffectedFiles() {
  return {
    Controller: [],
    Service: [],
    DAO: [],
    API: [],
    View: [],
    Doc: [],
    Config: [],
    Test: []
  };
}

export function buildFeatureContextBrief(db, featureName, options = {}) {
  const ctx = options._ctx || queryFeatureContext(db, featureName, {
    limit: options.limit || 20,
    includeChunks: false,
    includeBrief: false
  });

  const fileMeta = new Map(db.getAllFiles().map((f) => [f.path, f]));
  const routeFiles = new Set(ctx.routes.map((r) => r.file_path));
  const uiFiles = new Set(ctx.ui_screens.map((s) => s.file_path));

  const affectedPaths = new Set();
  for (const r of ctx.routes) affectedPaths.add(r.file_path);
  for (const t of ctx.schema_tables) affectedPaths.add(t.file_path);
  for (const s of ctx.ui_screens) affectedPaths.add(s.file_path);
  for (const d of ctx.doc_sections) affectedPaths.add(d.file_path);
  for (const req of ctx.requirements) affectedPaths.add(req.file_path);
  for (const tp of ctx.touchpoints) {
    if (tp.file_path) affectedPaths.add(tp.file_path);
  }

  const affectedFiles = emptyAffectedFiles();
  for (const p of affectedPaths) {
    const layer = inferFileLayer(p, fileMeta.get(p), uiFiles, routeFiles);
    if (!affectedFiles[layer].includes(p)) {
      affectedFiles[layer].push(p);
    }
  }

  let startHere = null;
  if (ctx.ui_screens.length > 0) {
    const s = ctx.ui_screens[0];
    startHere = {
      path: s.file_path,
      line: s.start_line || 1,
      reason: `Primary UI screen for "${featureName}" (${s.route_path || s.name})`
    };
  } else if (ctx.routes.length > 0) {
    const r = ctx.routes[0];
    startHere = {
      path: r.file_path,
      line: r.start_line || 1,
      reason: `API entrypoint for "${featureName}" (${r.method} ${r.path})`
    };
  } else {
    let best = null;
    for (const p of affectedPaths) {
      const meta = fileMeta.get(p);
      const pr = meta?.pagerank ?? 0;
      if (!best || pr > best.pagerank) {
        best = { path: p, pagerank: pr };
      }
    }
    if (best) {
      startHere = {
        path: best.path,
        line: 1,
        reason: `Highest PageRank affected file for "${featureName}"`
      };
    }
  }

  const referenceFlows = [];
  const flowEntry = ctx.routes[0]?.file_path || ctx.ui_screens[0]?.file_path || startHere?.path;
  if (flowEntry && options.traceFlows !== false) {
    const flow = traceFlow(db, flowEntry, {
      maxDepth: options.flowDepth || 5,
      direction: 'both'
    });
    if (flow.flows?.length) {
      for (const f of flow.flows.slice(0, options.flowLimit || 5)) {
        const steps = (f.path || []).map((step) => ({
          from: step.from,
          to: step.to,
          symbol: step.symbol,
          confidence: step.confidence
        }));
        referenceFlows.push({
          name: `${f.direction} flow (depth ${f.depth})`,
          entry: flowEntry,
          end_file: f.end_file,
          steps
        });
      }
    } else if (flow.start_files?.length) {
      referenceFlows.push({
        name: `Entry ${flowEntry}`,
        entry: flowEntry,
        end_file: flow.start_files[0],
        steps: []
      });
    }
  }

  const referenceCode = [];
  if (ctx.routes[0]) {
    const r = ctx.routes[0];
    referenceCode.push({
      type: 'api',
      path: r.file_path,
      line: r.start_line || 1,
      signature: `${r.method} ${r.path}`,
      reason: 'Closest matching API route — use as handler template'
    });
  }
  if (ctx.ui_screens[0]) {
    const s = ctx.ui_screens[0];
    referenceCode.push({
      type: 'ui',
      path: s.file_path,
      line: s.start_line || 1,
      signature: s.component || s.name,
      reason: 'Closest matching UI screen — use as page template'
    });
  }
  if (referenceCode.length === 0 && startHere) {
    referenceCode.push({
      type: 'file',
      path: startHere.path,
      line: startHere.line,
      signature: startHere.path,
      reason: 'Best entry file for this feature area'
    });
  }

  const gapItems = ctx.gaps.map((tp) => ({
    item: `${tp.touchpoint_type}:${tp.touchpoint_ref}`,
    layer: tp.touchpoint_type,
    file_path: tp.file_path,
    status: classifyGapStatus(tp.gap_status),
    line: tp.start_line
  }));

  for (const r of ctx.routes) {
    gapItems.push({
      item: `api:${r.method} ${r.path}`,
      layer: 'api',
      file_path: r.file_path,
      status: 'EXISTS',
      line: r.start_line
    });
  }
  for (const s of ctx.ui_screens) {
    gapItems.push({
      item: `ui:${s.route_path || s.name}`,
      layer: 'ui',
      file_path: s.file_path,
      status: 'EXISTS',
      line: s.start_line
    });
  }
  for (const t of ctx.schema_tables) {
    gapItems.push({
      item: `schema:${t.name}`,
      layer: 'schema',
      file_path: t.file_path,
      status: 'EXISTS',
      line: t.start_line
    });
  }

  const relevantDocs = [
    ...ctx.doc_sections.map((s) => ({
      path: s.file_path,
      title: s.title,
      line: s.start_line,
      type: s.doc_type || 'doc'
    })),
    ...ctx.requirements.map((r) => ({
      path: r.file_path,
      title: r.req_id,
      line: r.start_line,
      type: 'requirement',
      text: r.text
    }))
  ];

  const totalFiles = affectedPaths.size;
  const estimatedScope = totalFiles <= 3 ? 'Small' : totalFiles <= 10 ? 'Medium' : 'Large';

  return {
    feature: featureName,
    start_here: startHere,
    affected_files: affectedFiles,
    reference_flows: referenceFlows,
    reference_code: referenceCode,
    db_impact: ctx.schema_tables.map((t) => ({
      table: t.name,
      columns: t.columns || [],
      file_path: t.file_path,
      dialect: t.dialect,
      start_line: t.start_line
    })),
    api_impact: ctx.routes.map((r) => ({
      method: r.method,
      path: r.path,
      handler: r.handler,
      file_path: r.file_path,
      framework: r.framework,
      start_line: r.start_line
    })),
    ui_impact: ctx.ui_screens.map((s) => ({
      name: s.name,
      route_path: s.route_path,
      file_path: s.file_path,
      framework: s.framework,
      component: s.component,
      start_line: s.start_line
    })),
    gaps: gapItems,
    relevant_docs: relevantDocs,
    estimated_scope: estimatedScope,
    estimated_file_count: totalFiles
  };
}

export function scoreBriefParity(brief) {
  const checks = [
    { name: 'start_here', pass: Boolean(brief?.start_here?.path) },
    {
      name: 'affected_files',
      pass: Boolean(
        brief?.affected_files &&
        Object.values(brief.affected_files).some((files) => files.length > 0)
      )
    },
    { name: 'reference_flows', pass: Array.isArray(brief?.reference_flows) },
    { name: 'reference_code', pass: Array.isArray(brief?.reference_code) && brief.reference_code.length > 0 },
    { name: 'db_impact', pass: Array.isArray(brief?.db_impact) },
    { name: 'api_impact', pass: Array.isArray(brief?.api_impact) },
    { name: 'ui_impact', pass: Array.isArray(brief?.ui_impact) },
    { name: 'gaps', pass: Array.isArray(brief?.gaps) },
    { name: 'relevant_docs', pass: Array.isArray(brief?.relevant_docs) },
    { name: 'estimated_scope', pass: ['Small', 'Medium', 'Large'].includes(brief?.estimated_scope) }
  ];

  const score = checks.filter((c) => c.pass).length * 10;
  const failed = checks.filter((c) => !c.pass).map((c) => c.name);

  return {
    score,
    max: 100,
    percentage: score,
    gate_pass: score >= 95,
    failed_fields: failed,
    checks
  };
}

export function formatBriefMarkdown(brief) {
  const lines = [
    `# Feature Context Brief: ${brief.feature}`,
    '',
    '## Start Here',
    brief.start_here
      ? `- **${brief.start_here.path}:${brief.start_here.line}** — ${brief.start_here.reason}`
      : '- _No entry point resolved_',
    '',
    '## Affected Files',
    ''
  ];

  for (const [layer, files] of Object.entries(brief.affected_files || {})) {
    if (files.length === 0) continue;
    lines.push(`### ${layer}`);
    for (const f of files) lines.push(`- ${f}`);
    lines.push('');
  }

  lines.push('## Reference Flows', '');
  if (brief.reference_flows.length === 0) {
    lines.push('_No flows traced_', '');
  } else {
    for (const flow of brief.reference_flows) {
      lines.push(`### ${flow.name}`);
      lines.push(`Entry: \`${flow.entry}\` → \`${flow.end_file || 'n/a'}\``);
      for (const step of flow.steps || []) {
        lines.push(`- \`${step.from}\` → \`${step.to}\` (${step.symbol})`);
      }
      lines.push('');
    }
  }

  lines.push('## Reference Code', '');
  for (const ref of brief.reference_code) {
    lines.push(`- **${ref.type}** \`${ref.path}:${ref.line}\` — ${ref.signature} _(${ref.reason})_`);
  }
  lines.push('');

  lines.push('## DB Impact', '');
  if (brief.db_impact.length === 0) lines.push('_None matched_', '');
  else {
    for (const t of brief.db_impact) {
      lines.push(`- Table **${t.table}** (\`${t.file_path}\`)`);
      for (const c of t.columns || []) {
        lines.push(`  - ${c.name}: ${c.type || 'unknown'}`);
      }
    }
    lines.push('');
  }

  lines.push('## API Impact', '');
  if (brief.api_impact.length === 0) lines.push('_None matched_', '');
  else {
    for (const r of brief.api_impact) {
      lines.push(`- ${r.method} ${r.path} — \`${r.file_path}:${r.start_line || 1}\``);
    }
    lines.push('');
  }

  lines.push('## UI Impact', '');
  if (brief.ui_impact.length === 0) lines.push('_None matched_', '');
  else {
    for (const s of brief.ui_impact) {
      lines.push(`- ${s.name} (${s.route_path || 'n/a'}) — \`${s.file_path}\``);
    }
    lines.push('');
  }

  lines.push('## Gaps', '');
  const creates = brief.gaps.filter((g) => g.status === 'CREATE');
  const modifies = brief.gaps.filter((g) => g.status === 'MODIFY');
  const exists = brief.gaps.filter((g) => g.status === 'EXISTS');
  if (creates.length) {
    lines.push('### CREATE');
    for (const g of creates) lines.push(`- ${g.item}`);
  }
  if (modifies.length) {
    lines.push('### MODIFY');
    for (const g of modifies) lines.push(`- ${g.item}`);
  }
  if (exists.length) {
    lines.push('### EXISTS');
    for (const g of exists.slice(0, 15)) lines.push(`- ${g.item}`);
    if (exists.length > 15) lines.push(`- _...and ${exists.length - 15} more_`);
  }
  lines.push('');

  lines.push('## Relevant Docs', '');
  if (brief.relevant_docs.length === 0) lines.push('_None matched_', '');
  else {
    for (const d of brief.relevant_docs) {
      lines.push(`- ${d.title} — \`${d.path}:${d.line || 1}\``);
    }
    lines.push('');
  }

  lines.push(`## Estimated Scope: **${brief.estimated_scope}** (${brief.estimated_file_count} files)`, '');

  return lines.join('\n');
}
