const loadedGrammars = new Map();
let parserConstructor = null;

async function getParserConstructor() {
  if (parserConstructor) return parserConstructor;
  try {
    const { Parser } = await import('web-tree-sitter');
    await Parser.init();
    parserConstructor = Parser;
    return Parser;
  } catch {
    return null;
  }
}

async function loadGrammarWasm(grammarName) {
  if (loadedGrammars.has(grammarName)) return loadedGrammars.get(grammarName);
  const Parser = await getParserConstructor();
  if (!Parser) return null;

  try {
    const grammarModule = await import(`web-tree-sitter-${grammarName}`);
    const grammar = await grammarModule.default();
    loadedGrammars.set(grammarName, grammar);
    return grammar;
  } catch {
    return null;
  }
}

export async function tryTreeSitterParse(content, grammarName) {
  const grammar = await loadGrammarWasm(grammarName);
  const Parser = await getParserConstructor();
  if (!grammar || !Parser) return null;

  const parser = new Parser();
  parser.setLanguage(grammar);
  const tree = parser.parse(content);
  if (!tree) return null;

  const symbols = [];
  const imports = [];
  const cursor = tree.walk();

  const visit = (node) => {
    const type = node.type;
    const name = node.type;
    const startLine = node.startPosition.row + 1;

    if (type.includes('import')) {
      const text = content.slice(node.startIndex, node.endIndex);
      const m = text.match(/import\s+['"]([^'"]+)['"]|import\s+([\w.]+)/);
      if (m) imports.push({ symbol: m[2] || m[1], from: m[1] || m[2] });
    }
    if (type === 'class_declaration' || type === 'class_definition' || type === 'function_definition') {
      const text = content.slice(node.startIndex, node.endIndex);
      const nameMatch = text.match(/(?:class|def|fun|func)\s+(\w+)/);
      if (nameMatch) {
        symbols.push({
          name: nameMatch[1],
          type: type.includes('class') ? 'class' : 'function',
          signature: text.split('\n')[0].trim().slice(0, 120),
          startLine,
          endLine: node.endPosition.row + 1
        });
      }
    }

    for (let i = 0; i < node.childCount; i++) {
      visit(node.child(i));
    }
  };

  visit(cursor.currentNode);
  tree.delete();
  return symbols.length || imports.length ? { symbols, imports } : null;
}

export function getLoadedGrammarCount() {
  return loadedGrammars.size;
}

export function resetGrammarCache() {
  loadedGrammars.clear();
  parserConstructor = null;
}
