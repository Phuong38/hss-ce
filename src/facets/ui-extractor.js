function lineAt(content, index) {
  return content.slice(0, index).split('\n').length;
}

function inferNextPageRoute(relativePath) {
  const norm = relativePath.replace(/\\/g, '/');
  const appMatch = norm.match(/app\/(.+)\/page\.(tsx|jsx|ts|js)$/);
  if (appMatch) {
    const seg = appMatch[1];
    if (seg === 'page') return '/';
    return '/' + seg.replace(/\/page$/, '').replace(/\[(\w+)\]/g, ':$1');
  }
  const pagesMatch = norm.match(/pages\/(.+)\.(tsx|jsx|ts|js)$/);
  if (pagesMatch) {
    let route = pagesMatch[1];
    if (route === 'index') return '/';
    if (route.endsWith('/index')) route = route.slice(0, -6);
    return '/' + route.replace(/\[(\w+)\]/g, ':$1');
  }
  return null;
}

function parseReactNext(content, relativePath, ext) {
  const screens = [];
  const navigation = [];
  const norm = relativePath.replace(/\\/g, '/');
  const isUiFile = ['.tsx', '.jsx', '.ts', '.js'].includes(ext);
  if (!isUiFile) return { screens, navigation };

  const routePath = inferNextPageRoute(relativePath);
  const isPage = routePath !== null || /\/(pages|app)\//.test(norm) || /\/components\//.test(norm);

  if (routePath !== null) {
    const defaultExport = content.match(/export\s+default\s+function\s+(\w+)/);
    const name = defaultExport ? defaultExport[1] : pathBasename(relativePath);
    screens.push({
      name,
      route_path: routePath,
      component: name,
      start_line: defaultExport ? lineAt(content, defaultExport.index) : 1,
      framework: norm.includes('/app/') ? 'next-app' : norm.includes('/pages/') ? 'next-pages' : 'react'
    });
  } else if (isPage && /export\s+default\s+function\s+(\w+)/.test(content)) {
    const match = content.match(/export\s+default\s+function\s+(\w+)/);
    screens.push({
      name: match[1],
      route_path: null,
      component: match[1],
      start_line: lineAt(content, match.index),
      framework: 'react'
    });
  }

  const componentRe = /export\s+(?:default\s+)?function\s+(\w+)|export\s+const\s+(\w+)\s*=/g;
  let compMatch;
  while ((compMatch = componentRe.exec(content)) !== null) {
    const name = compMatch[1] || compMatch[2];
    if (!name || name[0] !== name[0].toUpperCase()) continue;
    if (screens.some((s) => s.component === name)) continue;
    if (!/\/components\//.test(norm) && routePath) continue;
    screens.push({
      name,
      route_path: null,
      component: name,
      start_line: lineAt(content, compMatch.index),
      framework: 'react'
    });
  }

  extractNavLinks(content, relativePath, navigation);
  return { screens, navigation };
}

function pathBasename(relativePath) {
  const base = relativePath.replace(/\\/g, '/').split('/').pop() || 'Screen';
  return base.replace(/\.(tsx|jsx|ts|js|vue)$/, '');
}

function extractNavLinks(content, relativePath, navigation) {
  const patterns = [
    { re: /<Link[^>]+href=['"{]([^'"}\$]+)['"}]/g, type: 'next-link' },
    { re: /<NavLink[^>]+to=['"]([^'"]+)['"]/g, type: 'react-router' },
    { re: /routerLink=['"]([^'"]+)['"]/gi, type: 'angular' },
    { re: /<router-link[^>]+to=['"]([^'"]+)['"]/gi, type: 'vue' },
    { re: /<a[^>]+href=['"](\/[^'"]*)['"]/g, type: 'anchor' }
  ];
  for (const { re, type } of patterns) {
    let match;
    while ((match = re.exec(content)) !== null) {
      const toRoute = match[1];
      if (toRoute.startsWith('http') || toRoute.startsWith('#')) continue;
      const linkTextMatch = content.slice(match.index, match.index + 120).match(/>([^<]{1,40})</);
      navigation.push({
        from_screen: pathBasename(relativePath),
        to_route: toRoute,
        link_text: linkTextMatch ? linkTextMatch[1].trim() : null,
        start_line: lineAt(content, match.index),
        nav_type: type
      });
    }
  }
}

function parseVue(content, relativePath) {
  const screens = [];
  const navigation = [];
  const nameMatch = content.match(/name:\s*['"](\w+)['"]/);
  const scriptSetup = content.match(/<script[^>]*setup[^>]*>/);
  const componentName = nameMatch ? nameMatch[1] : pathBasename(relativePath);
  screens.push({
    name: componentName,
    route_path: inferNextPageRoute(relativePath),
    component: componentName,
    start_line: nameMatch ? lineAt(content, nameMatch.index) : 1,
    framework: scriptSetup ? 'vue3-setup' : 'vue'
  });
  extractNavLinks(content, relativePath, navigation);
  return { screens, navigation };
}

function parseAngular(content, relativePath) {
  const screens = [];
  const navigation = [];
  const compRe = /@Component\s*\(\s*\{([\s\S]*?)\}\s*\)/g;
  let match;
  while ((match = compRe.exec(content)) !== null) {
    const block = match[1];
    const selector = block.match(/selector:\s*['"]([^'"]+)['"]/);
    const name = selector ? selector[1] : pathBasename(relativePath);
    screens.push({
      name,
      route_path: null,
      component: name,
      start_line: lineAt(content, match.index),
      framework: 'angular'
    });
  }
  extractNavLinks(content, relativePath, navigation);
  return { screens, navigation };
}

function parseRazor(content, relativePath) {
  const screens = [];
  const navigation = [];
  const pageMatch = content.match(/@page\s+['"]([^'"]+)['"]/);
  if (pageMatch) {
    screens.push({
      name: pathBasename(relativePath),
      route_path: pageMatch[1],
      component: pathBasename(relativePath),
      start_line: lineAt(content, pageMatch.index),
      framework: 'razor'
    });
  }
  const anchorRe = /<a[^>]+href=['"](\/[^'"]*)['"]/g;
  let match;
  while ((match = anchorRe.exec(content)) !== null) {
    navigation.push({
      from_screen: pathBasename(relativePath),
      to_route: match[1],
      link_text: null,
      start_line: lineAt(content, match.index),
      nav_type: 'razor-link'
    });
  }
  return { screens, navigation };
}

export function extractUi(parseResult, relativePath, ctx = {}) {
  const content = parseResult.content || '';
  const ext = ctx.ext || '';
  const norm = relativePath.replace(/\\/g, '/');

  let result = { screens: [], navigation: [] };

  if (ext === '.vue') {
    result = parseVue(content, relativePath);
  } else if (ext === '.cshtml' || ext === '.razor') {
    result = parseRazor(content, relativePath);
  } else if (['.ts', '.js'].includes(ext) && norm.includes('.component.')) {
    result = parseAngular(content, relativePath);
  } else if (['.tsx', '.jsx', '.ts', '.js'].includes(ext)) {
    result = parseReactNext(content, relativePath, ext);
  }

  if (result.screens.length === 0 && result.navigation.length === 0) return null;
  return result;
}
