function lineAt(content, index) {
  return content.slice(0, index).split('\n').length;
}

function parseSqlTables(content, filePath) {
  const tables = [];
  const re = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"']?(\w+)[`"']?\s*\(([\s\S]*?)\)\s*;/gi;
  let match;
  while ((match = re.exec(content)) !== null) {
    const name = match[1];
    const body = match[2];
    const startLine = lineAt(content, match.index);
    const columns = [];
    for (const line of body.split('\n')) {
      const trimmed = line.trim().replace(/,$/, '');
      if (!trimmed || trimmed.startsWith('--') || /^(PRIMARY|FOREIGN|UNIQUE|CHECK|CONSTRAINT|KEY)\s/i.test(trimmed)) {
        continue;
      }
      const colMatch = trimmed.match(/^[`"']?(\w+)[`"']?\s+([A-Z][A-Z0-9_()]+)/i);
      if (colMatch) {
        columns.push({
          name: colMatch[1],
          col_type: colMatch[2],
          nullable: !/NOT\s+NULL/i.test(trimmed),
          is_pk: /PRIMARY\s+KEY/i.test(trimmed)
        });
      }
    }
    tables.push({ name, dialect: 'sql', start_line: startLine, columns });
  }
  return tables;
}

function parsePrismaModels(content, filePath) {
  const tables = [];
  const modelRe = /model\s+(\w+)\s*\{([\s\S]*?)\}/g;
  let match;
  while ((match = modelRe.exec(content)) !== null) {
    const name = match[1];
    const body = match[2];
    const startLine = lineAt(content, match.index);
    const columns = [];
    for (const line of body.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('@@')) continue;
      const fieldMatch = trimmed.match(/^(\w+)\s+(\w+)/);
      if (fieldMatch) {
        columns.push({
          name: fieldMatch[1],
          col_type: fieldMatch[2],
          nullable: !trimmed.includes('?'),
          is_pk: /@id/.test(trimmed)
        });
      }
    }
    tables.push({ name, dialect: 'prisma', start_line: startLine, columns });
  }
  return tables;
}

function parseDjangoModels(content, filePath) {
  const tables = [];
  const classRe = /class\s+(\w+)\s*\([^)]*models\.Model[^)]*\)\s*:/g;
  let match;
  while ((match = classRe.exec(content)) !== null) {
    const name = match[1];
    const startLine = lineAt(content, match.index);
    const classStart = match.index;
    const nextClass = content.slice(classStart + match[0].length).search(/\nclass\s+\w+/);
    const body = nextClass === -1
      ? content.slice(classStart)
      : content.slice(classStart, classStart + match[0].length + nextClass);
    const columns = [];
    const fieldRe = /(\w+)\s*=\s*models\.(\w+)\(/g;
    let fieldMatch;
    while ((fieldMatch = fieldRe.exec(body)) !== null) {
      const fieldLine = body.slice(0, fieldMatch.index).split('\n').length + startLine - 1;
      columns.push({
        name: fieldMatch[1],
        col_type: fieldMatch[2],
        nullable: !/null=False/.test(body.slice(fieldMatch.index, fieldMatch.index + 120)),
        is_pk: fieldMatch[2] === 'AutoField' || /primary_key=True/.test(body.slice(fieldMatch.index, fieldMatch.index + 120))
      });
    }
    tables.push({ name, dialect: 'django', start_line: startLine, columns });
  }
  return tables;
}

function parseSqlAlchemy(content, filePath) {
  const tables = [];
  const classRe = /class\s+(\w+)\s*\([^)]*Base[^)]*\)\s*:/g;
  let match;
  while ((match = classRe.exec(content)) !== null) {
    const name = match[1];
    const startLine = lineAt(content, match.index);
    const tablenameMatch = content.slice(match.index).match(/__tablename__\s*=\s*['"](\w+)['"]/);
    const tableName = tablenameMatch ? tablenameMatch[1] : name.toLowerCase();
    const columns = [];
    const colRe = /(\w+)\s*=\s*Column\s*\(/g;
    let colMatch;
    const bodyEnd = content.indexOf('\nclass ', match.index + 1);
    const body = bodyEnd === -1 ? content.slice(match.index) : content.slice(match.index, bodyEnd);
    while ((colMatch = colRe.exec(body)) !== null) {
      columns.push({
        name: colMatch[1],
        col_type: 'Column',
        nullable: true,
        is_pk: colMatch[1] === 'id'
      });
    }
    if (columns.length > 0) {
      tables.push({ name: tableName, dialect: 'sqlalchemy', start_line: startLine, columns });
    }
  }
  return tables;
}

function parseTypeOrm(content, filePath) {
  const tables = [];
  const entityRe = /@Entity\s*(?:\(\s*['"]?(\w+)['"]?\s*\))?\s*\n\s*(?:export\s+)?class\s+(\w+)/g;
  let match;
  while ((match = entityRe.exec(content)) !== null) {
    const name = match[1] || match[2];
    const startLine = lineAt(content, match.index);
    const columns = [];
    const colRe = /@Column[^)]*\)\s*\n\s*(\w+)/g;
    let colMatch;
    const bodyEnd = content.indexOf('\n@Entity', match.index + 1);
    const body = bodyEnd === -1 ? content.slice(match.index) : content.slice(match.index, bodyEnd);
    while ((colMatch = colRe.exec(body)) !== null) {
      columns.push({
        name: colMatch[1],
        col_type: 'column',
        nullable: true,
        is_pk: /@PrimaryGeneratedColumn/.test(body.slice(Math.max(0, colMatch.index - 80), colMatch.index))
      });
    }
    tables.push({ name, dialect: 'typeorm', start_line: startLine, columns });
  }
  return tables;
}

export function extractSchema(parseResult, relativePath, ctx = {}) {
  const content = parseResult.content || '';
  if (!content) return null;

  const ext = ctx.ext || '';
  const base = relativePath.replace(/\\/g, '/');
  let tables = [];

  if (ext === '.sql' || base.endsWith('.sql')) {
    tables = parseSqlTables(content, relativePath);
  } else if (base.endsWith('schema.prisma') || ext === '.prisma') {
    tables = parsePrismaModels(content, relativePath);
  } else if (ext === '.py') {
    tables = [
      ...parseDjangoModels(content, relativePath),
      ...parseSqlAlchemy(content, relativePath)
    ];
  } else if (['.ts', '.js'].includes(ext)) {
    tables = parseTypeOrm(content, relativePath);
  }

  if (tables.length === 0) return null;
  return { tables };
}
