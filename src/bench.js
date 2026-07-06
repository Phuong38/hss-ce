import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { CodeDatabase } from './db.js';
import { CodeIndexer } from './indexer.js';
import { loadConfig } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_BASELINE_PATH = path.join(__dirname, '..', 'tests', 'fixtures', 'bench-baseline.json');

export function resolveBenchRoot(cwd, fixture = 'self') {
  if (fixture === 'self') {
    return path.resolve(cwd);
  }

  if (fixture === 'riva') {
    const envRoot = process.env.HSS_CE_BENCH_RIVA_ROOT;
    if (envRoot && fs.existsSync(envRoot)) {
      return path.resolve(envRoot);
    }

    const candidates = [
      path.resolve(cwd, '..', 'riva'),
      path.resolve(cwd, '..', '..', 'docs', 'codebase', 'riva'),
      path.resolve(cwd, '../../riva')
    ];

    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }

    return null;
  }

  throw new Error(`Unknown bench fixture: ${fixture}`);
}

export function loadBenchBaseline(fixture = 'riva', baselinePath = DEFAULT_BASELINE_PATH) {
  if (!fs.existsSync(baselinePath)) {
    throw new Error(`Bench baseline file not found: ${baselinePath}`);
  }

  const raw = JSON.parse(fs.readFileSync(baselinePath, 'utf-8'));
  const entry = raw[fixture];
  if (!entry) {
    throw new Error(`No baseline entry for fixture "${fixture}" in ${baselinePath}`);
  }

  const measuredRiva = entry.measured_riva_indexer_ms;
  const measuredGraph = entry.measured_riva_graph_ms;
  const measuredCombined = entry.measured_legacy_combined_ms;
  const coldIndex = entry.cold_index_ms;

  let baselineMs = null;
  let source = entry.source || 'bench-baseline.json';

  if (typeof measuredCombined === 'number' && measuredCombined > 0) {
    baselineMs = measuredCombined;
    source = 'measured legacy indexer+graph combined';
  } else if (typeof measuredRiva === 'number' && measuredRiva > 0 && typeof measuredGraph === 'number' && measuredGraph > 0) {
    baselineMs = measuredRiva + measuredGraph;
    source = 'measured riva-indexer + riva-graph sum';
  } else if (typeof measuredRiva === 'number' && measuredRiva > 0) {
    baselineMs = measuredRiva;
    source = 'measured riva-indexer build';
  } else if (typeof coldIndex === 'number') {
    baselineMs = coldIndex;
    source = entry.source || 'estimate cold_index_ms';
  }

  if (baselineMs == null) {
    throw new Error(`No baseline ms for fixture "${fixture}"`);
  }

  return {
    fixture,
    cold_index_ms: baselineMs,
    measured_riva_indexer_ms: measuredRiva ?? null,
    measured_riva_graph_ms: measuredGraph ?? null,
    measured_legacy_combined_ms: measuredCombined ?? null,
    estimated_cold_index_ms: coldIndex ?? null,
    source,
    note: entry.note || null
  };
}

export async function runBench(rootDir, options = {}) {
  const fixture = options.fixture || 'self';
  const benchRoot = options.benchRoot || resolveBenchRoot(rootDir, fixture) || path.resolve(rootDir);

  const config = loadConfig(benchRoot);
  const hssDir = path.join(benchRoot, '.hss-ce');
  const benchDbPath = path.join(hssDir, 'bench.graph.db');

  if (fs.existsSync(benchDbPath)) fs.unlinkSync(benchDbPath);

  const start = performance.now();
  const db = new CodeDatabase(benchDbPath, config.performance);
  const indexer = new CodeIndexer(db, benchRoot, config);
  await indexer.index(true);
  const coldMs = Math.round(performance.now() - start);

  const dbSize = fs.existsSync(benchDbPath) ? fs.statSync(benchDbPath).size : 0;
  const fileCount = db.getAllFiles().length;

  const impactStart = performance.now();
  const files = db.getAllFiles().slice(0, 5);
  for (const f of files) {
    db.getChangeImpact(f.path, 3);
  }
  const impactP95Ms = Math.round((performance.now() - impactStart) / Math.max(files.length, 1));

  const searchStart = performance.now();
  db.searchCodeFts('function');
  const searchMs = Math.round(performance.now() - searchStart);

  db.close();

  return {
    fixture,
    bench_root: benchRoot,
    cold_index_ms: coldMs,
    file_count: fileCount,
    db_size_bytes: dbSize,
    mcp_get_change_impact_p95_ms: impactP95Ms,
    mcp_search_code_p95_ms: searchMs,
    tier: config.performance.tier
  };
}

export function compareBench(hssResult, baselineMs) {
  const ratio = baselineMs > 0 ? (baselineMs / hssResult.cold_index_ms).toFixed(2) : 'N/A';
  return {
    hss_cold_ms: hssResult.cold_index_ms,
    baseline_cold_ms: baselineMs,
    speedup_ratio: ratio,
    gate_pass: baselineMs > 0 ? hssResult.cold_index_ms * 3 <= baselineMs : null
  };
}

export async function runBenchCompare(rootDir, options = {}) {
  const fixture = options.fixture || 'self';
  const benchRoot = resolveBenchRoot(rootDir, fixture);

  if (fixture !== 'self' && !benchRoot) {
    return {
      skipped: true,
      fixture,
      reason: `Fixture root not found for "${fixture}". Set HSS_CE_BENCH_RIVA_ROOT.`
    };
  }

  let baselineMs = options.baselineMs;
  let baselineSource = 'cli';

  if (baselineMs == null && fixture === 'riva') {
    const baseline = loadBenchBaseline('riva', options.baselinePath);
    baselineMs = baseline.cold_index_ms;
    baselineSource = baseline.source;
  }

  if (baselineMs == null) {
    baselineMs = 60000;
    baselineSource = 'default-60s';
  }

  const hssResult = await runBench(rootDir, { fixture, benchRoot: benchRoot || rootDir });
  const comparison = compareBench(hssResult, baselineMs);

  return {
    ...comparison,
    fixture,
    bench_root: hssResult.bench_root,
    file_count: hssResult.file_count,
    db_size_bytes: hssResult.db_size_bytes,
    tier: hssResult.tier,
    baseline_source: baselineSource,
    skipped: false
  };
}
