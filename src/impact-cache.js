export class ImpactCache {
  constructor(db, options = {}) {
    this.db = db;
    this.maxEntries = options.maxEntries ?? 500;
    this.ttlMs = options.ttlMs ?? 3600000;
    this.cache = new Map();
    this.latencies = [];
    this.maxLatencySamples = options.maxLatencySamples ?? 200;
  }

  _set(key, result) {
    if (this.cache.size >= this.maxEntries) {
      const oldest = this.cache.keys().next().value;
      this.cache.delete(oldest);
    }
    this.cache.set(key, { result, time: Date.now() });
  }

  _recordLatency(ms) {
    this.latencies.push(ms);
    if (this.latencies.length > this.maxLatencySamples) {
      this.latencies.shift();
    }
  }

  getChangeImpact(target, maxDepth = 5, options = {}) {
    const key = `${target}:${maxDepth}:${options.minConfidence ?? 0}`;
    const start = performance.now();
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.time < this.ttlMs) {
      const ms = performance.now() - start;
      this._recordLatency(ms);
      return { ...cached.result, _cache: { hit: true, latency_ms: ms } };
    }
    const result = this.db.getChangeImpact(target, maxDepth, options);
    const ms = performance.now() - start;
    this._recordLatency(ms);
    this._set(key, result);
    return { ...result, _cache: { hit: false, latency_ms: ms } };
  }

  getLatencyStats() {
    if (this.latencies.length === 0) {
      return { count: 0, p50_ms: 0, p95_ms: 0, max_ms: 0 };
    }
    const sorted = [...this.latencies].sort((a, b) => a - b);
    const p95Index = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
    return {
      count: sorted.length,
      p50_ms: sorted[Math.floor(sorted.length * 0.5)],
      p95_ms: sorted[p95Index],
      max_ms: sorted[sorted.length - 1]
    };
  }

  warm(topFilePaths, maxDepth = 5) {
    const warmed = [];
    for (const filePath of topFilePaths) {
      warmed.push(this.getChangeImpact(filePath, maxDepth));
    }
    return warmed;
  }

  invalidate() {
    this.cache.clear();
  }

  size() {
    return this.cache.size;
  }
}
