import { embedText } from './semantic-search.js';

export async function buildSemanticIndex(db, options = {}) {
  const batchSize = options.batchSize ?? 64;
  const symbols = db.db.prepare(`
    SELECT file_path, name, type, signature, start_line
    FROM symbols
    ORDER BY file_path, start_line
  `).all();

  db.clearSymbolEmbeddings();
  let indexed = 0;

  for (let i = 0; i < symbols.length; i += batchSize) {
    const batch = symbols.slice(i, i + batchSize);
    for (const sym of batch) {
      const text = `${sym.name} ${sym.type} ${sym.signature || ''}`.trim();
      const embedding = await embedText(text, options);
      const id = `${sym.file_path}:${sym.name}:${sym.start_line}`;
      db.saveSymbolEmbedding(id, sym.file_path, sym.name, sym.type, sym.start_line, text, embedding);
      indexed++;
    }
  }

  return { indexed, backend: options.forceFallback ? 'fallback' : 'auto' };
}

export function scheduleSemanticIndex(db, config = {}, onComplete = null) {
  if (!config.performance?.background_jobs && !config.performance?.semantic_search) {
    return null;
  }

  const job = (async () => {
    try {
      const stats = await buildSemanticIndex(db, { forceFallback: !config.performance?.semantic_use_xenova });
      if (onComplete) onComplete(null, stats);
      else console.log(`Semantic index built: ${stats.indexed} symbols (${stats.backend}).`);
    } catch (err) {
      if (onComplete) onComplete(err);
      else console.warn('Semantic index failed:', err.message);
    }
  })();

  return job;
}
