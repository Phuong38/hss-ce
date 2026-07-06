import * as fs from 'node:fs';
import * as path from 'node:path';
import { traceFlow } from './trace-flow.js';

function yamlEscape(value) {
  return String(value).replace(/"/g, '\\"');
}

function writeFileEnsuringDir(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
}

export function exportRivaRagIndex(db, codebaseRoot, outputDir, options = {}) {
  const outDir = path.resolve(outputDir);
  const chunksDir = path.join(outDir, 'chunks');
  fs.mkdirSync(chunksDir, { recursive: true });

  const files = db.getAllFiles();
  const symbols = db.db.prepare(`
    SELECT file_path, name, type, signature, start_line, end_line FROM symbols ORDER BY file_path, start_line
  `).all();
  const routes = db.getRoutes();
  const tables = db.getSchemaTables();
  const screens = db.getUiScreens();
  const docIndex = db.getDocIndex();
  const entities = db.getEntities();
  const touchpoints = db.getEntityTouchpoints();
  const communities = db.getCommunities();

  const builtAt = new Date().toISOString();
  const stats = {
    files: files.length,
    symbols: symbols.length,
    api_endpoints: routes.length,
    schema_tables: tables.length,
    ui_screens: screens.length,
    doc_sections: docIndex.sections.length,
    doc_requirements: docIndex.requirements.length,
    entities: entities.length,
    communities: communities.length
  };

  const manifestYaml = [
    'version: 1',
    'engine: hss-ce',
    `built_at: "${builtAt}"`,
    'mode: full',
    'codebase_root: "' + yamlEscape(path.resolve(codebaseRoot)) + '"',
    'statistics:',
    ...Object.entries(stats).map(([k, v]) => `  ${k}: ${v}`),
    'files:',
    ...files.slice(0, 5000).map((f) => `  - path: "${yamlEscape(f.path)}"\n    hash: "${yamlEscape(f.hash || '')}"\n    pagerank: ${f.pagerank || 1}`)
  ].join('\n');
  writeFileEnsuringDir(path.join(outDir, 'manifest.yaml'), manifestYaml + '\n');

  const codeLines = ['# Code Index (HSS-CE export)', '', `Generated: ${builtAt}`, ''];
  const byFile = new Map();
  for (const s of symbols) {
    if (!byFile.has(s.file_path)) byFile.set(s.file_path, []);
    byFile.get(s.file_path).push(s);
  }
  for (const [filePath, syms] of byFile) {
    codeLines.push(`## ${filePath}`);
    for (const s of syms) {
      codeLines.push(`- **${s.name}** (${s.type}) L${s.start_line}: \`${(s.signature || '').replace(/`/g, "'")}\``);
    }
    codeLines.push('');
  }
  writeFileEnsuringDir(path.join(outDir, 'code-index.md'), codeLines.join('\n'));

  const fnLines = ['# Function Index (HSS-CE export)', '', `Generated: ${builtAt}`, ''];
  for (const s of symbols.filter((x) => ['function', 'method', 'route'].includes(x.type))) {
    fnLines.push(`- \`${s.name}\` — ${s.file_path}:${s.start_line} — ${s.signature || s.type}`);
  }
  writeFileEnsuringDir(path.join(outDir, 'function-index.md'), fnLines.join('\n') + '\n');

  const dbLines = ['# Database Index (HSS-CE export)', '', `Generated: ${builtAt}`, ''];
  for (const t of tables) {
    dbLines.push(`## Table: ${t.name} (${t.file_path})`);
    for (const c of t.columns || []) {
      dbLines.push(`- ${c.name}: ${c.type || 'unknown'}${c.primary_key ? ' [PK]' : ''}`);
    }
    dbLines.push('');
  }
  writeFileEnsuringDir(path.join(outDir, 'db-index.md'), dbLines.join('\n'));

  const apiLines = ['# API Index (HSS-CE export)', '', `Generated: ${builtAt}`, ''];
  for (const r of routes) {
    apiLines.push(`- **${r.method} ${r.path}** — ${r.handler || 'n/a'} — ${r.file_path}:${r.start_line || '?'}`);
  }
  writeFileEnsuringDir(path.join(outDir, 'api-index.md'), apiLines.join('\n') + '\n');

  const uiLines = ['# UI Index (HSS-CE export)', '', `Generated: ${builtAt}`, ''];
  for (const s of screens) {
    uiLines.push(`- **${s.name}** route=${s.route_path || 'n/a'} — ${s.file_path}`);
  }
  writeFileEnsuringDir(path.join(outDir, 'ui-index.md'), uiLines.join('\n') + '\n');

  const docLines = ['# Document Index (HSS-CE export)', '', `Generated: ${builtAt}`, '', '## Sections'];
  for (const sec of docIndex.sections) {
    docLines.push(`- ${sec.title} — ${sec.file_path}:${sec.start_line}`);
  }
  docLines.push('', '## Requirements');
  for (const req of docIndex.requirements) {
    docLines.push(`- **${req.req_id}** — ${req.text} — ${req.file_path}:${req.start_line}`);
  }
  writeFileEnsuringDir(path.join(outDir, 'doc-index.md'), docLines.join('\n') + '\n');

  const flowLines = ['# Flow Index (HSS-CE on-demand trace)', '', `Generated: ${builtAt}`, ''];
  const flowSeeds = routes.slice(0, 5).map((r) => r.handler).filter(Boolean);
  if (flowSeeds.length === 0 && files.length) {
    flowSeeds.push(files[0].path);
  }
  for (const seed of flowSeeds.slice(0, 8)) {
    const flow = traceFlow(db, seed, { direction: 'both', maxDepth: 6 });
    flowLines.push(`## Entry: ${seed}`);
    for (const f of flow.flows.slice(0, 15)) {
      const steps = f.path.map((p) => `${p.from} → ${p.to} (${p.symbol})`).join(' → ');
      flowLines.push(`- depth ${f.depth}: ${steps || f.end_file}`);
    }
    flowLines.push('');
  }
  writeFileEnsuringDir(path.join(outDir, 'flow-index.md'), flowLines.join('\n'));

  const xrefLines = [
    '# Cross-Reference (HSS-CE export)',
    '',
    `Generated: ${builtAt}`,
    '',
    '| Entity | Type | Touchpoints | Gap |',
    '|--------|------|-------------|-----|'
  ];
  const tpByEntity = new Map();
  for (const tp of touchpoints) {
    if (!tpByEntity.has(tp.entity_id)) tpByEntity.set(tp.entity_id, []);
    tpByEntity.get(tp.entity_id).push(tp);
  }
  for (const e of entities) {
    const tps = tpByEntity.get(e.id) || [];
    const summary = tps.slice(0, 4).map((t) => `${t.touchpoint_type}:${t.touchpoint_ref}`).join('; ');
    const gap = tps.some((t) => t.gap_status === 'GAP') ? 'GAP' : 'OK';
    xrefLines.push(`| ${e.name} | ${e.entity_type} | ${summary || '—'} | ${gap} |`);
  }
  writeFileEnsuringDir(path.join(outDir, 'cross-ref.md'), xrefLines.join('\n') + '\n');

  const chunkEntries = [];
  let chunkId = 1;
  for (const [filePath, syms] of byFile) {
    const id = `C${String(chunkId).padStart(3, '0')}`;
    chunkId++;
    const body = syms.map((s) => `${s.type} ${s.name}: ${s.signature || ''}`).join('\n');
    const chunkPath = path.join(chunksDir, `${id}.md`);
    const frontmatter = [
      '---',
      `chunk_id: ${id}`,
      'type: CODE_CHUNK',
      `files: ["${yamlEscape(filePath)}"]`,
      `entities: [${syms.slice(0, 5).map((s) => s.name).join(', ')}]`,
      'engine: hss-ce',
      '---',
      '',
      `# ${filePath}`,
      '',
      body
    ].join('\n');
    fs.writeFileSync(chunkPath, frontmatter);
    chunkEntries.push({ id, file: filePath, type: 'CODE_CHUNK' });
  }

  const chunkIndexYaml = [
    'version: 1',
    'engine: hss-ce',
    `generated_at: "${builtAt}"`,
    'chunks:',
    ...chunkEntries.map((c) => `  - id: ${c.id}\n    type: ${c.type}\n    file: "${yamlEscape(c.file)}"`)
  ].join('\n');
  writeFileEnsuringDir(path.join(outDir, 'chunk-index.yaml'), chunkIndexYaml + '\n');

  const status = {
    engine: 'hss-ce',
    output_dir: outDir,
    built_at: builtAt,
    statistics: stats,
    chunk_count: chunkEntries.length,
    artifacts: [
      'manifest.yaml', 'code-index.md', 'function-index.md', 'db-index.md',
      'api-index.md', 'ui-index.md', 'doc-index.md', 'flow-index.md',
      'cross-ref.md', 'chunk-index.yaml', 'chunks/'
    ]
  };

  writeFileEnsuringDir(path.join(outDir, 'hss-ce-export-status.json'), JSON.stringify(status, null, 2));

  return status;
}

export function resolveRivaOutputDir(codebaseRoot, options = {}) {
  if (options.outputDir) return path.resolve(options.outputDir);
  if (options.rivaRoot) {
    return path.join(path.resolve(options.rivaRoot), '_riva-output', 'rag-index');
  }
  return path.join(path.resolve(codebaseRoot), '_riva-output', 'rag-index');
}
