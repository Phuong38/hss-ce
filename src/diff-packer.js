import * as path from 'node:path';
import * as fs from 'node:fs';
import { getGitChanges } from './git-utils.js';
import { generateSkeletonContent } from './parser.js';

export async function packDiffContext(db, rootDir, options = {}) {
  const budget = options.budget || 2000;
  const targetBranch = options.targetBranch || 'main';
  const format = options.format || 'xml';
  const noComments = options.noComments || false;
  const includeUntracked = options.includeUntracked !== false;

  const estimateTokens = (str) => Math.ceil(str.length / 4);

  // 1. Get git changes
  const gitChanges = getGitChanges(rootDir, targetBranch);
  const changedFiles = [...gitChanges.modified];
  if (includeUntracked) {
    changedFiles.push(...gitChanges.untracked);
  }

  // 2. Identify blast radius (upstream importers)
  const blastRadius = new Set();
  if (db && changedFiles.length > 0) {
    for (const file of changedFiles) {
      try {
        const impact = db.getChangeImpact(file, 2);
        if (impact && impact.impactedFiles) {
          impact.impactedFiles.forEach(imp => blastRadius.add(imp.filePath));
        }
      } catch {}
    }
  }

  let packedBlocks = '';

  // Header/stats
  let header = '';
  if (format === 'markdown') {
    header = `<!-- HSS-CE Git Diff Context Pack -->\n\n# HSS-CE Git Diff Context Pack\n\n`;
  } else {
    header = `<!-- HSS-CE Git Diff Context Pack -->\n<hss_ce_git_diff_pack>\n`;
  }
  packedBlocks += header;

  // 3. Add Raw Git Diff at top
  if (gitChanges.diff) {
    const diffHeader = format === 'markdown' 
      ? `## Git Diff vs ${targetBranch}\n\`\`\`diff\n${gitChanges.diff}\n\`\`\`\n\n`
      : `<git_diff target_branch="${targetBranch}">\n${gitChanges.diff}\n</git_diff>\n`;
    
    if (estimateTokens(packedBlocks + diffHeader) < budget) {
      packedBlocks += diffHeader;
    }
  }

  // 4. Add Full Changed Files
  for (const file of changedFiles) {
    const absPath = path.join(rootDir, file);
    if (!fs.existsSync(absPath)) continue;
    try {
      let fileContent = fs.readFileSync(absPath, 'utf-8');
      const ext = path.extname(file);
      
      let block = '';
      if (format === 'markdown') {
        block = `### File: ${file} (Modified Full)\n\`\`\`\n${fileContent}\n\`\`\`\n\n`;
      } else {
        block = `<file path="${file}" type="full">\n${fileContent}\n</file>\n`;
      }
      
      if (estimateTokens(packedBlocks + block) < budget) {
        packedBlocks += block;
      }
    } catch {}
  }

  // 5. Add Blast Radius Skeletons
  if (db) {
    const skeletonMap = db.getSkeletonMap();
    for (const skel of skeletonMap) {
      if (blastRadius.has(skel.path) && !changedFiles.includes(skel.path)) {
        const absPath = path.join(rootDir, skel.path);
        if (!fs.existsSync(absPath)) continue;
        try {
          const content = fs.readFileSync(absPath, 'utf-8');
          const ext = path.extname(skel.path);
          const skelBlockContent = generateSkeletonContent(content, ext, skel.symbols, skel.summary);
          
          let block = '';
          if (format === 'markdown') {
            block = `### File: ${skel.path} (Blast Radius Skeleton)\n\`\`\`\n${skelBlockContent}\n\`\`\`\n\n`;
          } else {
            block = `<file path="${skel.path}" type="blast-radius-skeleton">\n${skelBlockContent}\n</file>\n`;
          }
          
          if (estimateTokens(packedBlocks + block) < budget) {
            packedBlocks += block;
          }
        } catch {}
      }
    }
  }

  // 6. Add Global Skeletons for other files (budget permitting)
  if (db) {
    const skeletonMap = db.getSkeletonMap();
    for (const skel of skeletonMap) {
      if (!blastRadius.has(skel.path) && !changedFiles.includes(skel.path)) {
        const absPath = path.join(rootDir, skel.path);
        if (!fs.existsSync(absPath)) continue;
        try {
          const content = fs.readFileSync(absPath, 'utf-8');
          const ext = path.extname(skel.path);
          const skelBlockContent = generateSkeletonContent(content, ext, skel.symbols, skel.summary);
          
          let block = '';
          if (format === 'markdown') {
            block = `### File: ${skel.path} (Skeleton)\n\`\`\`\n${skelBlockContent}\n\`\`\`\n\n`;
          } else {
            block = `<file path="${skel.path}" type="skeleton">\n${skelBlockContent}\n</file>\n`;
          }
          
          if (estimateTokens(packedBlocks + block) < budget) {
            packedBlocks += block;
          }
        } catch {}
      }
    }
  }

  if (format === 'xml') {
    packedBlocks += `</hss_ce_git_diff_pack>\n`;
  }

  return {
    content: packedBlocks,
    tokens: estimateTokens(packedBlocks)
  };
}
