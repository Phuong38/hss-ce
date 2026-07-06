import * as fs from 'node:fs';
import * as path from 'node:path';

const DEFAULT_CONFIG = {
  performance: {
    tier: 'fast',
    semantic_search: false,
    impact_mode: 'ondemand',
    impact_warm_pagerank_pct: 5,
    riva_export: 'ondemand',
    parse_workers: 4,
    sqlite_wal: true,
    background_jobs: true,
    batch_size: 500,
    impact_cache_max: 500,
    impact_cache_ttl_ms: 3600000,
    semantic_use_xenova: false,
    tree_sitter_lazy: true,
    communities_at_index: true
  }
};

export function loadConfig(rootDir) {
  const configPath = path.join(rootDir, 'hss-ce.config.json');
  let userConfig = {};
  if (fs.existsSync(configPath)) {
    try {
      userConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    } catch (err) {
      console.warn(`Warning: failed to parse ${configPath}: ${err.message}`);
    }
  }
  return {
    ...DEFAULT_CONFIG,
    ...userConfig,
    performance: {
      ...DEFAULT_CONFIG.performance,
      ...(userConfig.performance || {})
    }
  };
}
