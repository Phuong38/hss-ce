import { parentPort } from 'node:worker_threads';
import { parseFile, determineLayer } from './parser.js';

parentPort.on('message', (msg) => {
  const { filePath, relativePath } = msg;
  try {
    const { symbols, imports, summary, complexity } = parseFile(filePath);
    const layer = determineLayer(relativePath, symbols);
    parentPort.postMessage({
      ok: true,
      relativePath,
      symbols,
      imports,
      summary,
      complexity,
      layer
    });
  } catch (err) {
    parentPort.postMessage({
      ok: false,
      relativePath,
      error: err.message
    });
  }
});
