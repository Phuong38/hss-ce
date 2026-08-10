import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { parseFile, parseSkillFile, determineLayer } from './parser.js';
import { calculatePageRank } from './pagerank.js';
import chokidar from 'chokidar';


export class CodeIndexer {
  constructor(db, rootDir) {
    this.db = db;
    this.rootDir = path.resolve(rootDir);
    this.ignorePatterns = this.loadIgnorePatterns();
  }

  loadIgnorePatterns() {
    const patterns = [];
    
    // Read .hssceignore
    const hssceIgnoreFile = path.join(this.rootDir, '.hssceignore');
    if (fs.existsSync(hssceIgnoreFile)) {
      try {
        const content = fs.readFileSync(hssceIgnoreFile, 'utf-8');
        content.split('\n').forEach(line => {
          const trimmed = line.trim();
          if (trimmed && !trimmed.startsWith('#')) {
            patterns.push(trimmed);
          }
        });
      } catch (err) {
        console.error('Failed to read .hssceignore:', err.message);
      }
    }

    // Read .gitignore
    const gitIgnoreFile = path.join(this.rootDir, '.gitignore');
    if (fs.existsSync(gitIgnoreFile)) {
      try {
        const content = fs.readFileSync(gitIgnoreFile, 'utf-8');
        content.split('\n').forEach(line => {
          const trimmed = line.trim();
          if (trimmed && !trimmed.startsWith('#')) {
            patterns.push(trimmed);
          }
        });
      } catch (err) {
        console.error('Failed to read .gitignore:', err.message);
      }
    }

    return Array.from(new Set(patterns));
  }

  shouldIgnore(relativePath) {
    const normRelative = relativePath.replace(/\\/g, '/');
    const parts = normRelative.split('/');
    
    // Default ignore list
    const defaults = ['node_modules', '.git', 'dist', 'build', '.hss-ce', '.codegraph', '.venv', 'venv', '.tmp', '.temp', 'temp'];
    if (parts.some(part => defaults.includes(part) || part.includes('venv') || part.includes('graphify'))) {
      return true;
    }

    for (const pattern of this.ignorePatterns) {
      let cleanPattern = pattern.replace(/\\/g, '/').trim();
      if (!cleanPattern) continue;

      const isDirectoryOnly = cleanPattern.endsWith('/');
      if (isDirectoryOnly) {
        cleanPattern = cleanPattern.slice(0, -1);
      }

      const isRootOnly = cleanPattern.startsWith('/');
      if (isRootOnly) {
        cleanPattern = cleanPattern.slice(1);
      }

      const hasInternalSlash = cleanPattern.includes('/');

      const regexStr = '^' + cleanPattern
        .replace(/\./g, '\\.')
        .replace(/\*\*/g, '.*')
        .replace(/\*/g, '[^/]*') + '$';
      
      try {
        const regex = new RegExp(regexStr);
        if (!hasInternalSlash && !isRootOnly) {
          const matchesSegment = parts.some(part => regex.test(part));
          if (matchesSegment) return true;
        } else {
          if (regex.test(normRelative)) {
            return true;
          }
          if (regex.test(normRelative.split('/')[0]) || (isDirectoryOnly && normRelative.startsWith(cleanPattern + '/'))) {
            return true;
          }
        }
      } catch (e) {
        if (normRelative.startsWith(cleanPattern) || normRelative.endsWith(cleanPattern)) {
          return true;
        }
      }
    }

    return false;
  }

  // Calculate file hash for change detection
  getFileHash(filePath) {
    try {
      const content = fs.readFileSync(filePath);
      return crypto.createHash('sha256').update(content).digest('hex');
    } catch {
      return '';
    }
  }

  // Walk directory recursively
  getFiles(dir, fileList = []) {
    const files = fs.readdirSync(dir);
    
    for (const file of files) {
      const filePath = path.join(dir, file);
      const relativePath = path.relative(this.rootDir, filePath);
      
      if (this.shouldIgnore(relativePath)) {
        continue;
      }

      try {
        const stat = fs.statSync(filePath);
        if (stat.isDirectory()) {
          this.getFiles(filePath, fileList);
        } else {
          const ext = path.extname(filePath);
          if (['.js', '.ts', '.jsx', '.tsx', '.py', '.go', '.rs', '.json', '.md', '.yaml', '.yml', '.toml', '.css', '.html', '.sh', '.sql'].includes(ext)) {
            fileList.push(filePath);
          }
        }
      } catch (err) {
        // Skip files that cannot be stated (e.g. broken symlinks, locks)
        continue;
      }
    }
    return fileList;
  }

  // Resolve TS path aliases by looking for the nearest tsconfig.json
  resolvePathAlias(fromFile, importStr) {
    let currentDir = path.dirname(fromFile);
    const rootDir = this.rootDir;
    
    while (currentDir.startsWith(rootDir)) {
      const tsconfigPath = path.join(currentDir, 'tsconfig.json');
      if (fs.existsSync(tsconfigPath)) {
        try {
          const configContent = fs.readFileSync(tsconfigPath, 'utf-8');
          // Strip comments from JSON
          const cleanJson = configContent.replace(/\/\*[\s\S]*?\*\/|([^\\:]|^)\/\/.*$/gm, '$1');
          const config = JSON.parse(cleanJson);
          const compilerOptions = config.compilerOptions;
          if (compilerOptions && compilerOptions.paths) {
            const baseUrl = compilerOptions.baseUrl || '.';
            const baseDir = path.resolve(currentDir, baseUrl);
            
            for (const [aliasPattern, targetPatterns] of Object.entries(compilerOptions.paths)) {
              const regexStr = '^' + aliasPattern.replace(/\*/g, '(.*)') + '$';
              const regex = new RegExp(regexStr);
              const match = importStr.match(regex);
              
              if (match) {
                const wildcardValue = match[1] || '';
                for (const targetPattern of targetPatterns) {
                  const targetSubPath = targetPattern.replace(/\*/g, wildcardValue);
                  const resolvedPath = path.resolve(baseDir, targetSubPath);
                  
                  if (fs.existsSync(resolvedPath) && fs.statSync(resolvedPath).isFile()) {
                    return resolvedPath;
                  }
                  
                  const extensions = ['.js', '.ts', '.jsx', '.tsx', '.py', '.go', '.rs'];
                  for (const ext of extensions) {
                    const testPath = resolvedPath + ext;
                    if (fs.existsSync(testPath)) {
                      return testPath;
                    }
                  }
                  for (const ext of extensions) {
                    const testPath = path.join(resolvedPath, 'index' + ext);
                    if (fs.existsSync(testPath)) {
                      return testPath;
                    }
                  }
                }
              }
            }
          }
        } catch (e) {
          // Ignore errors, check parent dir
        }
      }
      const parentDir = path.dirname(currentDir);
      if (parentDir === currentDir) break;
      currentDir = parentDir;
    }
    return null;
  }

  // Resolve import path to actual file path
  resolveImportPath(fromFile, importStr) {
    const aliasResolved = this.resolvePathAlias(fromFile, importStr);
    if (aliasResolved) {
      return aliasResolved;
    }

    const fromDir = path.dirname(fromFile);
    
    // 1. Relative imports (e.g., './foo', '../bar')
    if (importStr.startsWith('.')) {
      const resolvedBase = path.resolve(fromDir, importStr);
      
      // Try direct file match (if extension already included)
      if (fs.existsSync(resolvedBase) && fs.statSync(resolvedBase).isFile()) {
        return resolvedBase;
      }

      const extensions = ['.js', '.ts', '.jsx', '.tsx', '.py', '.go', '.rs'];
      
      // Try direct file extension match
      for (const ext of extensions) {
        const testPath = resolvedBase + ext;
        if (fs.existsSync(testPath)) {
          return testPath;
        }
      }
      
      // Try index file match (e.g., './foo/index.js')
      for (const ext of extensions) {
        const testPath = path.join(resolvedBase, 'index' + ext);
        if (fs.existsSync(testPath)) {
          return testPath;
        }
      }
    }

    // 2. Fallback to scanning repo for any file ending with the import string
    // E.g., importing "components/Button" -> matches "/Users/.../src/components/Button.tsx"
    const cleanedImport = importStr.replace(/^@\//, ''); // Clean aliases
    return cleanedImport;
  }

  index(force = false, personalization = null) {
    console.log(`Starting codebase indexing in: ${this.rootDir}`);
    const allFiles = this.getFiles(this.rootDir);
    console.log(`Found ${allFiles.length} candidate source files.`);

    const currentFilesMap = new Map();
    const dbFiles = this.db.getAllFiles();
    const dbFilesMap = new Map(dbFiles.map(f => [f.path, f]));

    let parsedCount = 0;
    let skippedCount = 0;

    // Track raw imports to resolve after parsing
    const rawImportsMap = new Map();

    for (const filePath of allFiles) {
      const relativePath = path.relative(this.rootDir, filePath);
      const currentHash = this.getFileHash(filePath);
      currentFilesMap.set(relativePath, currentHash);

      const dbFile = dbFilesMap.get(relativePath);
      const needsParsing = force || !dbFile || dbFile.hash !== currentHash;

      if (needsParsing) {
        parsedCount++;
        const imports = this._reindexFile(relativePath, currentHash);
        rawImportsMap.set(relativePath, imports);
      } else {
        skippedCount++;
      }
    }

    // Clean up files in DB that no longer exist
    for (const dbFile of dbFiles) {
      if (!currentFilesMap.has(dbFile.path)) {
        console.log(`Deleting removed file from index: ${dbFile.path}`);
        this.db.deleteFile(dbFile.path);
      }
    }

    console.log(`Parsed ${parsedCount} files. Skipped ${skippedCount} unchanged files.`);

    // Resolve dependencies for all newly parsed files
    if (rawImportsMap.size > 0) {
      console.log('Resolving import dependencies...');
      for (const [relativePath, imports] of rawImportsMap.entries()) {
        this._resolveDependenciesForFile(relativePath, imports);
      }
    }

    // Recalculate PageRank
    console.log('Calculating PageRank scores...');
    this._recalculateMetrics(personalization);

    // Index agent skills
    this.scanSkills();

    console.log('Indexing completed successfully.');
  }

  scanSkills() {
    try {
      const findSkillsInDir = (dir) => {
        if (!fs.existsSync(dir)) return [];
        let results = [];
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
          const fullPath = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            if (!['node_modules', '.git', 'dist', 'build', '.venv'].includes(entry.name)) {
              results = results.concat(findSkillsInDir(fullPath));
            }
          } else if (entry.isFile() && (entry.name.endsWith('.md') || entry.name.endsWith('.markdown'))) {
            const lowerName = entry.name.toLowerCase();
            const relPath = path.relative(this.rootDir, fullPath);
            if (
              lowerName === 'skill.md' ||
              relPath.includes('.agents/skills') ||
              relPath.includes('.claude/skills') ||
              relPath.includes('.cursor/rules') ||
              relPath.includes('skills/') ||
              relPath.includes('rules/')
            ) {
              results.push(fullPath);
            }
          }
        }
        return results;
      };

      const skillFiles = findSkillsInDir(this.rootDir);
      for (const sf of skillFiles) {
        try {
          const relPath = path.relative(this.rootDir, sf);
          const content = fs.readFileSync(sf, 'utf-8');
          const parsed = parseSkillFile(relPath, content);
          this.db.saveSkill(parsed.name, relPath, parsed.description, parsed.triggers, parsed.content, parsed.tags);
        } catch (err) {
          console.error(`Failed to parse skill file ${sf}:`, err.message);
        }
      }
    } catch (err) {
      console.error('Failed to scan skills:', err.message);
    }
  }

  checkDrift() {
    const allFiles = this.getFiles(this.rootDir);
    const dbFiles = this.db.getAllFiles();
    const dbFilesMap = new Map(dbFiles.map(f => [f.path, f]));
    
    const staleFiles = [];
    const missingFiles = [];
    const untrackedFiles = [];
    
    const diskPaths = new Set();
    
    for (const filePath of allFiles) {
      const relativePath = path.relative(this.rootDir, filePath);
      diskPaths.add(relativePath);
      const currentHash = this.getFileHash(filePath);
      
      const dbFile = dbFilesMap.get(relativePath);
      if (!dbFile) {
        untrackedFiles.push(relativePath);
      } else if (dbFile.hash !== currentHash) {
        staleFiles.push(relativePath);
      }
    }
    
    for (const dbFile of dbFiles) {
      if (!diskPaths.has(dbFile.path)) {
        missingFiles.push(dbFile.path);
      }
    }
    
    return {
      isStale: staleFiles.length > 0 || missingFiles.length > 0 || untrackedFiles.length > 0,
      staleFiles,
      missingFiles,
      untrackedFiles
    };
  }

  getDriftImpact() {
    const drift = this.checkDrift();
    const modifiedFiles = [];
    const addedSymbols = [];
    const deletedSymbols = [];
    const modifiedSymbols = [];
    const breakageRisks = new Map();

    const addBreakageRisk = (callerFile, symbolUsed, reason, affectedSymbol, definedInFile) => {
      const key = `${callerFile}:${symbolUsed}`;
      if (!breakageRisks.has(key)) {
        breakageRisks.set(key, {
          callerFile,
          symbolUsed,
          reason,
          affectedSymbol,
          definedInFile
        });
      }
    };

    for (const relativePath of drift.staleFiles) {
      const filePath = path.resolve(this.rootDir, relativePath);
      
      const dbSymbols = this.db.db.prepare('SELECT name, type, signature, start_line, end_line FROM symbols WHERE file_path = ?;').all(relativePath);
      const dbSymbolsMap = new Map();
      for (const sym of dbSymbols) {
        dbSymbolsMap.set(`${sym.name}:${sym.type}`, sym);
      }

      let parsedSymbols = [];
      try {
        const parsed = parseFile(filePath);
        parsedSymbols = parsed.symbols || [];
      } catch (err) {
        // parsing failed or syntax error
      }
      
      const parsedSymbolsMap = new Map();
      for (const sym of parsedSymbols) {
        parsedSymbolsMap.set(`${sym.name}:${sym.type}`, sym);
      }

      const fileChanges = {
        filePath: relativePath,
        added: [],
        deleted: [],
        modified: []
      };

      for (const sym of parsedSymbols) {
        const key = `${sym.name}:${sym.type}`;
        const oldSym = dbSymbolsMap.get(key);
        if (!oldSym) {
          fileChanges.added.push({
            name: sym.name,
            type: sym.type,
            signature: sym.signature
          });
          addedSymbols.push({ filePath: relativePath, name: sym.name, type: sym.type, signature: sym.signature });
        } else if (oldSym.signature !== sym.signature) {
          fileChanges.modified.push({
            name: sym.name,
            type: sym.type,
            oldSignature: oldSym.signature,
            newSignature: sym.signature
          });
          modifiedSymbols.push({
            filePath: relativePath,
            name: sym.name,
            type: sym.type,
            oldSignature: oldSym.signature,
            newSignature: sym.signature
          });
          
          const callers = this.db.getCallers(sym.name);
          for (const caller of callers) {
            addBreakageRisk(caller.file_path, caller.symbol, 'signature_modified', sym.name, relativePath);
          }
        }
      }

      for (const oldSym of dbSymbols) {
        const key = `${oldSym.name}:${oldSym.type}`;
        if (!parsedSymbolsMap.has(key)) {
          fileChanges.deleted.push({
            name: oldSym.name,
            type: oldSym.type,
            signature: oldSym.signature
          });
          deletedSymbols.push({ filePath: relativePath, name: oldSym.name, type: oldSym.type, signature: oldSym.signature });

          const callers = this.db.getCallers(oldSym.name);
          for (const caller of callers) {
            addBreakageRisk(caller.file_path, caller.symbol, 'symbol_deleted', oldSym.name, relativePath);
          }
        }
      }

      if (fileChanges.added.length > 0 || fileChanges.deleted.length > 0 || fileChanges.modified.length > 0) {
        modifiedFiles.push(fileChanges);
      }
    }

    for (const relativePath of drift.missingFiles) {
      const dbSymbols = this.db.db.prepare('SELECT name, type, signature FROM symbols WHERE file_path = ?;').all(relativePath);
      
      for (const oldSym of dbSymbols) {
        deletedSymbols.push({
          filePath: relativePath,
          name: oldSym.name,
          type: oldSym.type,
          signature: oldSym.signature
        });

        const callers = this.db.getCallers(oldSym.name);
        for (const caller of callers) {
          addBreakageRisk(caller.file_path, caller.symbol, 'file_deleted', oldSym.name, relativePath);
        }
      }

      const directImporters = this.db.db.prepare('SELECT from_file, symbol FROM dependencies WHERE to_file = ?;').all(relativePath);
      for (const imp of directImporters) {
        addBreakageRisk(imp.from_file, imp.symbol || '*', 'file_deleted', '*', relativePath);
      }
    }

    return {
      isStale: drift.isStale,
      staleFiles: drift.staleFiles,
      missingFiles: drift.missingFiles,
      untrackedFiles: drift.untrackedFiles,
      modifiedFiles,
      addedSymbols,
      deletedSymbols,
      modifiedSymbols,
      breakageRisks: Array.from(breakageRisks.values())
    };
  }

  watch(options = {}, onSyncComplete = null) {
    console.log(`Starting real-time file watcher in: ${this.rootDir}`);
    
    // First perform initial index sync
    this.index(false);

    const watcher = chokidar.watch(this.rootDir, {
      ignored: (p) => {
        const relativePath = path.relative(this.rootDir, p);
        if (relativePath === '') return false;
        return this.shouldIgnore(relativePath);
      },
      persistent: true,
      ignoreInitial: true
    });

    watcher.on('ready', () => {
      if (onSyncComplete) {
        try {
          onSyncComplete();
        } catch (e) {
          console.error('[Watcher] Error in initial sync callback:', e.message);
        }
      }
    });

    let timeout = null;
    const changedFiles = new Set();

    const triggerReindex = () => {
      if (timeout) clearTimeout(timeout);
      timeout = setTimeout(() => {
        console.log(`\n[Watcher] Syncing index for ${changedFiles.size} files...`);

        for (const relativePath of changedFiles) {
          const filePath = path.resolve(this.rootDir, relativePath);
          if (fs.existsSync(filePath)) {
            console.log(`[Watcher] Re-indexing: ${relativePath}`);
            const imports = this._reindexFile(relativePath);
            this._resolveDependenciesForFile(relativePath, imports);
          } else {
            console.log(`[Watcher] File removed: ${relativePath}`);
            this.db.deleteFile(relativePath);
          }
        }

        // Recalculate PageRank and metrics
        console.log('[Watcher] Recalculating PageRank scores...');
        this._recalculateMetrics();

        console.log('[Watcher] Recalculating coupling metrics...');
        console.log('[Watcher] Index sync completed.');
        changedFiles.clear();
        
        if (onSyncComplete) {
          onSyncComplete();
        }
      }, options.debounceMs || 100);
    };

    watcher.on('all', (event, filePath) => {
      const relativePath = path.relative(this.rootDir, filePath);
      if (this.shouldIgnore(relativePath)) return;
      
      const ext = path.extname(filePath);
      if (!['.js', '.ts', '.jsx', '.tsx', '.py', '.go', '.rs', '.json', '.md', '.yaml', '.yml', '.toml', '.css', '.html', '.sh', '.sql'].includes(ext)) {
        return;
      }

      if (event === 'add' || event === 'change' || event === 'unlink') {
        changedFiles.add(relativePath);
        triggerReindex();
      }
    });

    watcher.on('error', (error) => {
      console.error(`[Watcher] Error: ${error.message}`);
    });

    return watcher;
  }

  _reindexFile(relativePath, currentHash = null) {
    const filePath = path.resolve(this.rootDir, relativePath);
    this.db.clearFileSymbolsAndDependencies(relativePath);
    try {
      const hash = currentHash || this.getFileHash(filePath);
      const { symbols, imports, summary, complexity } = parseFile(filePath);
      const layer = determineLayer(relativePath, symbols);
      this.db.saveFile(relativePath, hash, layer, summary, complexity);
      
      try {
        const fileContent = fs.readFileSync(filePath, 'utf-8');
        this.db.saveFileContentFts(relativePath, fileContent);
      } catch (ftsErr) {
        // ignore
      }

      for (const sym of symbols) {
        this.db.saveSymbol(
          relativePath,
          sym.name,
          sym.type,
          sym.signature,
          sym.startLine,
          sym.endLine
        );
      }

      return imports;
    } catch (e) {
      console.error(`Error parsing file ${relativePath}:`, e.message);
      const hash = currentHash || this.getFileHash(filePath);
      this.db.saveFile(relativePath, hash, 'service');
      return [];
    }
  }

  _resolveDependenciesForFile(relativePath, imports) {
    const absolutePath = path.resolve(this.rootDir, relativePath);
    const dbFiles = this.db.getAllFiles();

    for (const imp of imports) {
      const resolved = this.resolveImportPath(absolutePath, imp.from);
      if (!resolved) continue;

      let targetRelativePath = '';
      if (path.isAbsolute(resolved)) {
        targetRelativePath = path.relative(this.rootDir, resolved);
      } else {
        const possibleTargets = dbFiles.filter(f => 
          f.path.endsWith(resolved) || f.path.replace(/\.[^/.]+$/, '').endsWith(resolved)
        );
        if (possibleTargets.length > 0) {
          targetRelativePath = possibleTargets[0].path;
        }
      }

      if (targetRelativePath && targetRelativePath !== relativePath) {
        this.db.saveDependency(relativePath, targetRelativePath, imp.symbol);
      }
    }
  }

  _recalculateMetrics(personalization = null) {
    // Fetch Git weights
    let gitWeights = null;
    try {
      const output = execSync('git log --name-only --pretty=format: -n 1000', { cwd: this.rootDir, encoding: 'utf-8' });
      gitWeights = {};
      output.split('\n').forEach(line => {
        const trimmed = line.trim().replace(/\\/g, '/');
        if (trimmed) {
          gitWeights[trimmed] = (gitWeights[trimmed] || 0) + 1;
        }
      });
    } catch {
      // Ignore if git command fails or git not initialized
    }

    // Auto-detect uncommitted/untracked files from Git to boost personalization (active working context)
    let gitPersonalization = [];
    try {
      const statusOutput = execSync('git status --porcelain', { cwd: this.rootDir, encoding: 'utf-8' });
      statusOutput.split('\n').forEach(line => {
        const trimmed = line.trim();
        if (!trimmed) return;
        const spaceIndex = trimmed.search(/\s/);
        if (spaceIndex !== -1) {
          let filePathStr = trimmed.slice(spaceIndex + 1).trim();
          if (filePathStr.startsWith('"') && filePathStr.endsWith('"')) {
            filePathStr = filePathStr.slice(1, -1);
          }
          filePathStr = filePathStr.replace(/\\/g, '/');
          gitPersonalization.push(filePathStr);
        }
      });
    } catch {
      // Ignore if git status fails
    }

    // Auto-detect files queried via MCP recently to boost personalization
    let sessionPersonalization = [];
    try {
      if (typeof this.db.getRecentActiveFiles === 'function') {
        sessionPersonalization = this.db.getRecentActiveFiles(24);
      }
    } catch {
      // Ignore database errors
    }

    let combinedPersonalization = [];
    if (personalization) {
      combinedPersonalization = [...personalization];
    }
    combinedPersonalization = [...combinedPersonalization, ...gitPersonalization, ...sessionPersonalization];
    combinedPersonalization = Array.from(new Set(combinedPersonalization)).filter(Boolean);

    const files = this.db.getAllFiles();
    const dependencies = this.db.db.prepare(`SELECT * FROM dependencies;`).all();
    const ranks = calculatePageRank(files, dependencies, 20, 0.85, combinedPersonalization.length > 0 ? combinedPersonalization : null, gitWeights);
    this.db.updatePageRanks(ranks);

    const updatedFiles = this.db.getAllFiles();
    const fanIn = {};
    const fanOut = {};
    updatedFiles.forEach(f => {
      fanIn[f.path] = new Set();
      fanOut[f.path] = new Set();
    });

    dependencies.forEach(d => {
      if (fanIn[d.to_file]) fanIn[d.to_file].add(d.from_file);
      if (fanOut[d.from_file]) fanOut[d.from_file].add(d.to_file);
    });

    for (const file of updatedFiles) {
      const cIn = fanIn[file.path] ? fanIn[file.path].size : 0;
      const cOut = fanOut[file.path] ? fanOut[file.path].size : 0;
      const comp = file.complexity !== null && file.complexity !== undefined ? file.complexity : 1.0;
      const frag = comp * (1.0 + cIn);
      this.db.updateFileMetrics(file.path, comp, cIn, cOut, frag);
    }
  }

  getCommunityClusters() {
    const files = this.db.getAllFiles();
    if (!files || files.length === 0) return [];

    const dependencies = this.db.db.prepare(`SELECT * FROM dependencies;`).all();
    
    // Adjacency graph (undirected for cluster grouping)
    const adj = {};
    files.forEach(f => { adj[f.path] = new Set(); });
    dependencies.forEach(d => {
      if (adj[d.from_file] && adj[d.to_file]) {
        adj[d.from_file].add(d.to_file);
        adj[d.to_file].add(d.from_file);
      }
    });

    const visited = new Set();
    const clusters = [];

    // Helper for BFS connected component
    for (const f of files) {
      if (visited.has(f.path)) continue;

      const componentFiles = [];
      const queue = [f.path];
      visited.add(f.path);

      while (queue.length > 0) {
        const curr = queue.shift();
        componentFiles.push(curr);

        for (const neighbor of (adj[curr] || [])) {
          if (!visited.has(neighbor)) {
            visited.add(neighbor);
            queue.push(neighbor);
          }
        }
      }

      // Build cluster info
      const fileObjs = componentFiles.map(fp => files.find(x => x.path === fp)).filter(Boolean);
      fileObjs.sort((a, b) => b.pagerank - a.pagerank);

      const totalPageRank = fileObjs.reduce((acc, x) => acc + (x.pagerank || 1.0), 0);

      // Infer cluster name from directory or top symbols
      let dirCount = {};
      fileObjs.forEach(x => {
        const dir = path.dirname(x.path) || 'root';
        dirCount[dir] = (dirCount[dir] || 0) + 1;
      });

      let dominantDir = Object.keys(dirCount).reduce((a, b) => dirCount[a] > dirCount[b] ? a : b, 'root');
      let clusterName = dominantDir;
      if (dominantDir === 'src' || dominantDir === '.') {
        const topFile = fileObjs[0]?.path || '';
        if (topFile.includes('db')) clusterName = 'Database & Storage Layer';
        else if (topFile.includes('mcp') || topFile.includes('server')) clusterName = 'MCP & API Transport';
        else if (topFile.includes('parser') || topFile.includes('ast')) clusterName = 'AST & Parser Engine';
        else if (topFile.includes('cli') || topFile.includes('integrate')) clusterName = 'CLI & User Interface';
        else clusterName = `${path.basename(topFile, path.extname(topFile))} Subsystem`;
      } else {
        clusterName = `${dominantDir.toUpperCase()} Subsystem`;
      }

      // Extract top exported symbols in cluster
      const clusterFilePaths = fileObjs.map(x => x.path);
      const placeholders = clusterFilePaths.map(() => '?').join(',');
      let topSymbols = [];
      try {
        const stmt = this.db.db.prepare(`SELECT name, type, signature, file_path FROM symbols WHERE file_path IN (${placeholders}) LIMIT 10`);
        topSymbols = stmt.all(...clusterFilePaths);
      } catch {}

      clusters.push({
        id: `cluster-${clusters.length + 1}`,
        name: clusterName,
        fileCount: fileObjs.length,
        totalPageRank: parseFloat(totalPageRank.toFixed(3)),
        files: fileObjs.map(x => ({
          path: x.path,
          layer: x.layer,
          pagerank: parseFloat(x.pagerank.toFixed(3))
        })),
        primarySymbols: topSymbols.map(s => `${s.name} (${s.type})`)
      });
    }

    clusters.sort((a, b) => b.totalPageRank - a.totalPageRank);
    return clusters;
  }
}


