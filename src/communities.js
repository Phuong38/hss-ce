/**
 * Directory-heuristic communities (fast index pass; Leiden deferred to tier=full).
 */

export function communityKeyForPath(filePath) {
  const norm = filePath.replace(/\\/g, '/');
  const parts = norm.split('/').filter(Boolean);
  if (parts.length <= 1) return 'root';
  if (parts.length === 2) return parts[0];
  return `${parts[0]}/${parts[1]}`;
}

export function buildDirectoryCommunities(db, options = {}) {
  const minMembers = options.minMembers ?? 1;
  db.clearCommunities();

  const files = db.getAllFiles();
  const groups = new Map();

  for (const file of files) {
    const key = communityKeyForPath(file.path);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(file);
  }

  let communityCount = 0;
  for (const [directory, members] of groups) {
    if (members.length < minMembers) continue;
    const id = `dir:${directory}`;
    const totalPagerank = members.reduce((sum, f) => sum + (f.pagerank || 0), 0);
    db.insertCommunity(id, directory, directory, members.length, totalPagerank);
    for (const m of members) {
      db.insertCommunityMember(id, m.path);
    }
    communityCount++;
  }

  return { communities: communityCount, files: files.length };
}

export function getCommunityForFile(db, filePath) {
  const key = communityKeyForPath(filePath);
  return db.getCommunities().find((c) => c.directory === key) || null;
}
