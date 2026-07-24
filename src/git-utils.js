import { execSync } from 'node:child_process';
import * as path from 'node:path';

export function getGitChanges(rootDir, targetBranch = 'main') {
  const absoluteRoot = path.resolve(rootDir);
  const result = { modified: [], untracked: [], diff: '' };
  
  try {
    // 1. Get modified/added/unstaged/staged files
    const statusOut = execSync('git status --porcelain', { cwd: absoluteRoot, encoding: 'utf-8' });
    statusOut.split('\n').forEach(line => {
      const trimmed = line.trim();
      if (!trimmed) return;
      const spaceIdx = trimmed.search(/\s/);
      if (spaceIdx === -1) return;
      
      const status = trimmed.slice(0, spaceIdx);
      let filePath = trimmed.slice(spaceIdx + 1).trim();
      if (filePath.startsWith('"') && filePath.endsWith('"')) {
        filePath = filePath.slice(1, -1);
      }
      
      if (status === '??') {
        result.untracked.push(filePath);
      } else {
        result.modified.push(filePath);
      }
    });

    // 2. Get diff text against target branch
    const diffOut = execSync(`git diff ${targetBranch}`, { cwd: absoluteRoot, encoding: 'utf-8' });
    result.diff = diffOut;
  } catch (err) {
    // Return empty changes if not in git repo or git fails
  }
  
  return result;
}
