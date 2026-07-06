import * as path from 'node:path';

/** Extensions parsed via lazy tree-sitter path (not babel/go/rust/python native) */
export const TREE_SITTER_EXTENSIONS = new Set([
  '.java', '.kt', '.kts', '.swift', '.rb', '.php',
  '.c', '.h', '.cpp', '.cc', '.hpp', '.cs', '.scala'
]);

export const GRAMMAR_MAP = {
  '.java': 'java',
  '.kt': 'kotlin',
  '.kts': 'kotlin',
  '.swift': 'swift',
  '.rb': 'ruby',
  '.php': 'php',
  '.c': 'c',
  '.h': 'c',
  '.cpp': 'cpp',
  '.cc': 'cpp',
  '.hpp': 'cpp',
  '.cs': 'csharp',
  '.scala': 'scala',
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.ts': 'typescript',
  '.tsx': 'tsx',
  '.py': 'python',
  '.go': 'go',
  '.rs': 'rust'
};

let activeExtensions = new Set();

export function buildManifest(filePaths) {
  const counts = new Map();
  for (const filePath of filePaths) {
    const ext = path.extname(filePath).toLowerCase();
    if (!ext) continue;
    counts.set(ext, (counts.get(ext) || 0) + 1);
  }
  return counts;
}

export function activateGrammarsForManifest(counts, config = {}) {
  if (config.performance?.tree_sitter_lazy === false) {
    activeExtensions = new Set();
    return activeExtensions;
  }

  const active = new Set();
  for (const [ext, count] of counts) {
    if (count > 0 && TREE_SITTER_EXTENSIONS.has(ext)) {
      active.add(ext);
    }
  }
  activeExtensions = active;
  return active;
}

export function getActiveExtensions() {
  return activeExtensions;
}

export function isTreeSitterExtension(ext) {
  return activeExtensions.has(ext);
}

export function grammarForExtension(ext) {
  return GRAMMAR_MAP[ext] || null;
}

export function manifestToRows(counts) {
  const rows = [];
  for (const [ext, count] of counts) {
    rows.push({
      extension: ext,
      file_count: count,
      grammar_name: GRAMMAR_MAP[ext] || null,
      grammar_loaded: activeExtensions.has(ext) ? 1 : 0
    });
  }
  return rows.sort((a, b) => b.file_count - a.file_count);
}
