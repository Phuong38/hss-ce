function lineAt(content, index) {
  return content.slice(0, index).split('\n').length;
}

function inferDocType(relativePath) {
  const norm = relativePath.replace(/\\/g, '/').toLowerCase();
  if (norm.includes('/adr/') || norm.includes('architecture-decision')) return 'adr';
  if (norm.endsWith('readme.md')) return 'readme';
  if (norm.includes('/docs/') || norm.includes('/doc/')) return 'doc';
  return 'markdown';
}

function parseHeadings(content, docType) {
  const sections = [];
  const headingRe = /^(#{1,6})\s+(.+)$/gm;
  let match;
  while ((match = headingRe.exec(content)) !== null) {
    const level = match[1].length;
    const title = match[2].trim().replace(/\s+#+\s*$/, '');
    sections.push({
      title,
      heading_level: level,
      start_line: lineAt(content, match.index),
      doc_type: docType
    });
  }
  return sections;
}

const REQ_PATTERNS = [
  /\b(REQ-\d+)\b/gi,
  /\b(FR-\d+)\b/gi,
  /\b(US-\d+)\b/gi,
  /\b(AC-\d+)\b/gi,
  /\b(NFR-\d+)\b/gi
];

function parseRequirements(content) {
  const requirements = [];
  const seen = new Set();
  const lines = content.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const pattern of REQ_PATTERNS) {
      pattern.lastIndex = 0;
      let match;
      while ((match = pattern.exec(line)) !== null) {
        const reqId = match[1].toUpperCase();
        if (seen.has(reqId)) continue;
        seen.add(reqId);
        const text = line.replace(/^#+\s*/, '').replace(/^\s*[-*]\s*/, '').trim();
        requirements.push({
          req_id: reqId,
          text: text || reqId,
          start_line: i + 1
        });
      }
    }
  }

  const bulletReqRe = /^\s*[-*]\s+\*\*(REQ|FR|US|AC|NFR)[^*]*\*\*[:\s]+(.+)$/gim;
  let bulletMatch;
  while ((bulletMatch = bulletReqRe.exec(content)) !== null) {
    const reqId = bulletMatch[1].toUpperCase();
    const fullIdMatch = bulletMatch[0].match(/\b((?:REQ|FR|US|AC|NFR)-\d+)\b/i);
    const req_id = fullIdMatch ? fullIdMatch[1].toUpperCase() : `${reqId}-BULLET`;
    if (seen.has(req_id)) continue;
    seen.add(req_id);
    requirements.push({
      req_id,
      text: bulletMatch[2].trim(),
      start_line: lineAt(content, bulletMatch.index)
    });
  }

  return requirements;
}

export function extractDoc(parseResult, relativePath, ctx = {}) {
  const ext = ctx.ext || '';
  if (ext !== '.md' && !relativePath.endsWith('.md')) return null;

  const content = parseResult.content || '';
  if (!content.trim()) return null;

  const docType = inferDocType(relativePath);
  const sections = parseHeadings(content, docType);
  const requirements = parseRequirements(content);

  if (sections.length === 0 && requirements.length === 0) return null;
  return { sections, requirements, doc_type: docType };
}
