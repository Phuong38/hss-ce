function lineAt(content, index) {
  return content.slice(0, index).split('\n').length;
}

function endpointsFromSymbols(symbols, filePath) {
  const endpoints = [];
  for (const sym of symbols || []) {
    if (sym.type !== 'route') continue;
    const parts = sym.signature?.match(/^(GET|POST|PUT|DELETE|PATCH)\s+(.+)$/i);
    if (!parts) continue;
    endpoints.push({
      method: parts[1].toUpperCase(),
      path: parts[2],
      handler: sym.name,
      start_line: sym.startLine,
      framework: 'express',
      auth_hint: null
    });
  }
  return endpoints;
}

function parseExpress(content, filePath) {
  const endpoints = [];
  const re = /(?:app|router)\.(get|post|put|delete|patch)\s*\(\s*['"`]([^'"`]+)['"`]/gi;
  let match;
  while ((match = re.exec(content)) !== null) {
    endpoints.push({
      method: match[1].toUpperCase(),
      path: match[2],
      handler: null,
      start_line: lineAt(content, match.index),
      framework: 'express',
      auth_hint: null
    });
  }
  return endpoints;
}

function parseNest(content, filePath) {
  const endpoints = [];
  const re = /@(Get|Post|Put|Delete|Patch)\s*\(\s*['"`]?([^'"`)\s]*)['"`]?\s*\)/gi;
  let match;
  while ((match = re.exec(content)) !== null) {
    endpoints.push({
      method: match[1].toUpperCase(),
      path: match[2] || '/',
      handler: null,
      start_line: lineAt(content, match.index),
      framework: 'nest',
      auth_hint: /@UseGuards|AuthGuard/i.test(content.slice(match.index, match.index + 200)) ? 'guarded' : null
    });
  }
  return endpoints;
}

function parseFastApi(content, filePath) {
  const endpoints = [];
  const re = /@(?:app|router)\.(get|post|put|delete|patch)\s*\(\s*['"]([^'"]+)['"]/gi;
  let match;
  while ((match = re.exec(content)) !== null) {
    endpoints.push({
      method: match[1].toUpperCase(),
      path: match[2],
      handler: null,
      start_line: lineAt(content, match.index),
      framework: 'fastapi',
      auth_hint: null
    });
  }
  const decoratorRe = /@router\.(get|post|put|delete|patch)\s*\(\s*['"]([^'"]+)['"]/gi;
  while ((match = decoratorRe.exec(content)) !== null) {
    endpoints.push({
      method: match[1].toUpperCase(),
      path: match[2],
      handler: null,
      start_line: lineAt(content, match.index),
      framework: 'fastapi',
      auth_hint: null
    });
  }
  return endpoints;
}

function parseSpring(content, filePath) {
  const endpoints = [];
  const re = /@(Get|Post|Put|Delete|Patch)Mapping\s*\(\s*(?:value\s*=\s*)?['"]([^'"]+)['"]/gi;
  let match;
  while ((match = re.exec(content)) !== null) {
    endpoints.push({
      method: match[1].toUpperCase(),
      path: match[2],
      handler: null,
      start_line: lineAt(content, match.index),
      framework: 'spring',
      auth_hint: null
    });
  }
  return endpoints;
}

function parseNextRoute(content, relativePath) {
  const endpoints = [];
  if (!relativePathLooksLikeNextRoute(relativePath)) return endpoints;
  const re = /export\s+(?:async\s+)?function\s+(GET|POST|PUT|DELETE|PATCH)\b/gi;
  let match;
  while ((match = re.exec(content)) !== null) {
    const routePath = inferNextRoutePath(relativePath);
    endpoints.push({
      method: match[1].toUpperCase(),
      path: routePath,
      handler: match[1].toUpperCase(),
      start_line: lineAt(content, match.index),
      framework: 'next',
      auth_hint: null
    });
  }
  return endpoints;
}

function relativePathLooksLikeNextRoute(filePath) {
  return /route\.(ts|js)$/.test(filePath) || /pages\/api\//.test(filePath);
}

function inferNextRoutePath(filePath) {
  const norm = filePath.replace(/\\/g, '/');
  const appMatch = norm.match(/app\/(.+)\/route\.(ts|js)$/);
  if (appMatch) return '/' + appMatch[1].replace(/\[(\w+)\]/g, ':$1');
  const pagesMatch = norm.match(/pages\/api\/(.+)\.(ts|js)$/);
  if (pagesMatch) return '/api/' + pagesMatch[1].replace(/\[(\w+)\]/g, ':$1');
  return '/';
}

function parseOpenApi(content, filePath) {
  const endpoints = [];
  try {
    let doc = null;
    if (filePath.endsWith('.json')) {
      doc = JSON.parse(content);
    } else if (filePath.endsWith('.yaml') || filePath.endsWith('.yml')) {
      return endpoints;
    }
    if (!doc?.paths) return endpoints;
    for (const [pathKey, methods] of Object.entries(doc.paths)) {
      for (const [method, spec] of Object.entries(methods)) {
        if (!['get', 'post', 'put', 'delete', 'patch'].includes(method)) continue;
        endpoints.push({
          method: method.toUpperCase(),
          path: pathKey,
          handler: spec.operationId || null,
          start_line: 1,
          framework: 'openapi',
          auth_hint: spec.security ? 'secured' : null
        });
      }
    }
  } catch (_) {}
  return endpoints;
}

function dedupeEndpoints(endpoints) {
  const seen = new Set();
  return endpoints.filter((ep) => {
    const key = `${ep.method}:${ep.path}:${ep.start_line}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function extractApi(parseResult, relativePath, ctx = {}) {
  const content = parseResult.content || '';
  const ext = ctx.ext || '';
  const base = relativePath.replace(/\\/g, '/');
  let endpoints = endpointsFromSymbols(parseResult.symbols, relativePath);

  if (['.js', '.ts', '.jsx', '.tsx'].includes(ext)) {
    endpoints = endpoints.concat(
      parseExpress(content, relativePath),
      parseNest(content, relativePath),
      parseNextRoute(content, relativePath),
      parseSpring(content, relativePath)
    );
  } else if (ext === '.py') {
    endpoints = endpoints.concat(parseFastApi(content, relativePath));
  } else if (ext === '.java') {
    endpoints = endpoints.concat(parseSpring(content, relativePath));
  } else if (ext === '.json') {
    endpoints = endpoints.concat(parseOpenApi(content, relativePath));
  }

  endpoints = dedupeEndpoints(endpoints);
  if (endpoints.length === 0) return null;
  return { endpoints };
}
