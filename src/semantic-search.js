const RRF_K = 60;

function cosineSimilarity(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

/** Lightweight fallback when @xenova/transformers is not installed */
export function fallbackEmbed(text) {
  const vec = new Float32Array(64);
  const tokens = String(text).toLowerCase().split(/\W+/).filter(Boolean);
  for (const token of tokens) {
    for (let i = 0; i < token.length; i++) {
      vec[(token.charCodeAt(i) + i * 7) % 64] += 1;
    }
  }
  let norm = 0;
  for (const v of vec) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < vec.length; i++) vec[i] /= norm;
  return vec;
}

let embedderPromise = null;

async function getEmbedder() {
  if (!embedderPromise) {
    embedderPromise = (async () => {
      try {
        const { pipeline } = await import('@xenova/transformers');
        return await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', { quantized: true });
      } catch {
        return null;
      }
    })();
  }
  return embedderPromise;
}

export async function embedText(text, options = {}) {
  const model = options.forceFallback ? null : await getEmbedder();
  if (!model) return fallbackEmbed(text);

  const output = await model(text, { pooling: 'mean', normalize: true });
  const data = output?.data;
  if (!data) return fallbackEmbed(text);
  return data instanceof Float32Array ? data : Float32Array.from(data);
}

export function bufferFromEmbedding(embedding) {
  return Buffer.from(embedding.buffer, embedding.byteOffset, embedding.byteLength);
}

export function embeddingFromBuffer(buf) {
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
}

export async function searchSemantic(db, query, options = {}) {
  const limit = options.limit ?? 20;
  const rows = db.getSymbolEmbeddings();
  if (rows.length === 0) return [];

  const queryVec = await embedText(query, options);
  const scored = rows
    .map((row) => ({
      ...row,
      score: cosineSimilarity(queryVec, embeddingFromBuffer(row.embedding))
    }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored.map((r) => ({
    file_path: r.file_path,
    symbol_name: r.symbol_name,
    symbol_type: r.symbol_type,
    start_line: r.start_line,
    semantic_score: r.score,
    text: r.text
  }));
}

function rrfScore(rank) {
  return 1 / (RRF_K + rank);
}

export async function hybridSearch(db, query, options = {}) {
  const limit = options.limit ?? 20;
  const ftsResults = db.searchCodeFts(query).map((r, i) => ({
    file_path: r.path,
    pagerank: r.pagerank,
    fts_rank: i + 1,
    source: 'fts'
  }));

  const semanticResults = await searchSemantic(db, query, { ...options, limit: limit * 2 });
  const scores = new Map();

  ftsResults.forEach((r, i) => {
    const key = r.file_path;
    const prev = scores.get(key) || { file_path: key, rrf: 0, sources: [] };
    prev.rrf += rrfScore(i + 1);
    prev.pagerank = r.pagerank;
    prev.sources.push('fts');
    scores.set(key, prev);
  });

  semanticResults.forEach((r, i) => {
    const key = r.file_path;
    const prev = scores.get(key) || { file_path: key, rrf: 0, sources: [] };
    prev.rrf += rrfScore(i + 1);
    prev.semantic_score = r.semantic_score;
    prev.symbol_name = r.symbol_name;
    prev.sources.push('semantic');
    scores.set(key, prev);
  });

  return Array.from(scores.values())
    .sort((a, b) => b.rrf - a.rrf)
    .slice(0, limit);
}
