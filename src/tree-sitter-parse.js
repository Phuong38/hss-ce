import { grammarForExtension } from './tree-sitter-manifest.js';
import { tryTreeSitterParse } from './tree-sitter-lazy.js';

function lineAt(content, index) {
  return content.slice(0, index).split('\n').length;
}

function parseJava(content) {
  const symbols = [];
  const imports = [];
  const importRe = /^import\s+(?:static\s+)?([\w.]+)\s*;/gm;
  let m;
  while ((m = importRe.exec(content)) !== null) {
    imports.push({ symbol: m[1].split('.').pop(), from: m[1] });
  }
  const declRe = /(?:public|private|protected)?\s*(?:class|interface|enum|record)\s+(\w+)/g;
  while ((m = declRe.exec(content)) !== null) {
    symbols.push({
      name: m[1],
      type: 'class',
      signature: m[0].trim(),
      startLine: lineAt(content, m.index),
      endLine: lineAt(content, m.index)
    });
  }
  const methodRe = /(?:public|private|protected)?\s*[\w<>\[\],\s]+\s+(\w+)\s*\([^)]*\)\s*\{/g;
  while ((m = methodRe.exec(content)) !== null) {
    if (['if', 'for', 'while', 'switch', 'catch'].includes(m[1])) continue;
    symbols.push({
      name: m[1],
      type: 'function',
      signature: m[0].trim().split('{')[0].trim(),
      startLine: lineAt(content, m.index),
      endLine: lineAt(content, m.index)
    });
  }
  return { symbols, imports };
}

function parseKotlin(content) {
  const symbols = [];
  const imports = [];
  const importRe = /^import\s+([\w.]+)/gm;
  let m;
  while ((m = importRe.exec(content)) !== null) {
    imports.push({ symbol: m[1].split('.').pop(), from: m[1] });
  }
  const declRe = /(?:class|interface|object|fun)\s+(\w+)/g;
  while ((m = declRe.exec(content)) !== null) {
    const kind = m[0].startsWith('fun') ? 'function' : 'class';
    symbols.push({
      name: m[1],
      type: kind,
      signature: m[0].trim(),
      startLine: lineAt(content, m.index),
      endLine: lineAt(content, m.index)
    });
  }
  return { symbols, imports };
}

function parseRuby(content) {
  const symbols = [];
  const imports = [];
  const requireRe = /require(?:_relative)?\s+['"]([^'"]+)['"]/g;
  let m;
  while ((m = requireRe.exec(content)) !== null) {
    imports.push({ symbol: m[1], from: m[1] });
  }
  const declRe = /(?:class|module|def)\s+(\w+)/g;
  while ((m = declRe.exec(content)) !== null) {
    symbols.push({
      name: m[1],
      type: m[0].startsWith('def') ? 'function' : 'class',
      signature: m[0].trim(),
      startLine: lineAt(content, m.index),
      endLine: lineAt(content, m.index)
    });
  }
  return { symbols, imports };
}

function parsePhp(content) {
  const symbols = [];
  const imports = [];
  const useRe = /^use\s+([\w\\]+)/gm;
  let m;
  while ((m = useRe.exec(content)) !== null) {
    imports.push({ symbol: m[1].split('\\').pop(), from: m[1] });
  }
  const declRe = /(?:class|interface|trait|function)\s+(\w+)/g;
  while ((m = declRe.exec(content)) !== null) {
    symbols.push({
      name: m[1],
      type: m[0].startsWith('function') ? 'function' : 'class',
      signature: m[0].trim(),
      startLine: lineAt(content, m.index),
      endLine: lineAt(content, m.index)
    });
  }
  return { symbols, imports };
}

function parseCStyle(content, lang = 'c') {
  const symbols = [];
  const imports = [];
  const includeRe = /#include\s+[<"]([^>"]+)[>"]/g;
  let m;
  while ((m = includeRe.exec(content)) !== null) {
    imports.push({ symbol: m[1], from: m[1] });
  }
  const declRe = /(?:struct|class|enum)\s+(\w+)/g;
  while ((m = declRe.exec(content)) !== null) {
    symbols.push({
      name: m[1],
      type: 'struct',
      signature: m[0].trim(),
      startLine: lineAt(content, m.index),
      endLine: lineAt(content, m.index)
    });
  }
  const fnRe = /(?:void|int|char|float|double|bool|auto|static|inline|[\w_]+)\s+\*?\s*(\w+)\s*\([^;]*\)\s*\{/g;
  while ((m = fnRe.exec(content)) !== null) {
    if (['if', 'for', 'while', 'switch'].includes(m[1])) continue;
    symbols.push({
      name: m[1],
      type: 'function',
      signature: m[0].trim().split('{')[0].trim(),
      startLine: lineAt(content, m.index),
      endLine: lineAt(content, m.index)
    });
  }
  return { symbols, imports };
}

function parseCSharp(content) {
  const symbols = [];
  const imports = [];
  const usingRe = /^using\s+([\w.]+)/gm;
  let m;
  while ((m = usingRe.exec(content)) !== null) {
    imports.push({ symbol: m[1].split('.').pop(), from: m[1] });
  }
  const declRe = /(?:class|interface|struct|record)\s+(\w+)/g;
  while ((m = declRe.exec(content)) !== null) {
    symbols.push({
      name: m[1],
      type: 'class',
      signature: m[0].trim(),
      startLine: lineAt(content, m.index),
      endLine: lineAt(content, m.index)
    });
  }
  return { symbols, imports };
}

function parseSwift(content) {
  const symbols = [];
  const imports = [];
  const importRe = /^import\s+(\w+)/gm;
  let m;
  while ((m = importRe.exec(content)) !== null) {
    imports.push({ symbol: m[1], from: m[1] });
  }
  const declRe = /(?:class|struct|enum|protocol|func)\s+(\w+)/g;
  while ((m = declRe.exec(content)) !== null) {
    symbols.push({
      name: m[1],
      type: m[0].startsWith('func') ? 'function' : 'class',
      signature: m[0].trim(),
      startLine: lineAt(content, m.index),
      endLine: lineAt(content, m.index)
    });
  }
  return { symbols, imports };
}

function parseScala(content) {
  const symbols = [];
  const imports = [];
  const importRe = /^import\s+([\w.{}]+)/gm;
  let m;
  while ((m = importRe.exec(content)) !== null) {
    imports.push({ symbol: m[1].split('.').pop(), from: m[1] });
  }
  const declRe = /(?:class|object|trait|def)\s+(\w+)/g;
  while ((m = declRe.exec(content)) !== null) {
    symbols.push({
      name: m[1],
      type: m[0].startsWith('def') ? 'function' : 'class',
      signature: m[0].trim(),
      startLine: lineAt(content, m.index),
      endLine: lineAt(content, m.index)
    });
  }
  return { symbols, imports };
}

const REGEX_PARSERS = {
  java: parseJava,
  kotlin: parseKotlin,
  ruby: parseRuby,
  php: parsePhp,
  c: parseCStyle,
  cpp: (c) => parseCStyle(c, 'cpp'),
  csharp: parseCSharp,
  swift: parseSwift,
  scala: parseScala
};

export async function parseWithLazyTreeSitter(content, ext, options = {}) {
  const grammar = grammarForExtension(ext);
  if (!grammar || !REGEX_PARSERS[grammar]) return null;

  if (options.useWasmTreeSitter) {
    const wasmResult = await tryTreeSitterParse(content, grammar);
    if (wasmResult) return wasmResult;
  }

  return REGEX_PARSERS[grammar](content);
}

export function parseWithLazyTreeSitterSync(content, ext) {
  const grammar = grammarForExtension(ext);
  if (!grammar || !REGEX_PARSERS[grammar]) return null;
  return REGEX_PARSERS[grammar](content);
}
