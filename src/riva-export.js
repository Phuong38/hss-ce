import * as fs from 'node:fs';
import * as path from 'node:path';
import { queryFeatureContext, buildChunks } from './query-feature-context.js';

export function exportRivaContext(db, rootDir, featureName, options = {}) {
  const outDir = path.join(rootDir, '.hss-ce', 'riva-export', sanitizeTag(featureName));
  fs.mkdirSync(outDir, { recursive: true });

  const ctx = queryFeatureContext(db, featureName, { limit: 30, includeChunks: true });
  const manifest = {
    feature: featureName,
    exported_at: new Date().toISOString(),
    entity_count: ctx.entities.length,
    gap_count: ctx.gaps.length
  };

  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));

  const mdParts = [
    `# Riva export: ${featureName}`,
    '',
    `Entities: ${ctx.entities.length} | Gaps: ${ctx.gaps.length}`,
    ''
  ];

  if (ctx.gaps.length) {
    mdParts.push('## Gaps');
    for (const g of ctx.gaps) {
      mdParts.push(`- **${g.touchpoint_type}** ${g.touchpoint_ref} (${g.gap_status})`);
    }
    mdParts.push('');
  }

  const chunks = ctx.chunks || buildChunks(db, featureName);
  let i = 0;
  for (const chunk of chunks) {
    const fname = `${String(i).padStart(3, '0')}-${chunk.type}-${sanitizeTag(chunk.id)}.md`;
    fs.writeFileSync(path.join(outDir, fname), chunk.text);
    mdParts.push(`- [${chunk.type}] ${chunk.id} → ${fname}`);
    i++;
  }

  fs.writeFileSync(path.join(outDir, 'index.md'), mdParts.join('\n'));

  return { outDir, manifest, chunk_count: chunks.length };
}

function sanitizeTag(value) {
  return String(value).replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 80) || 'feature';
}
