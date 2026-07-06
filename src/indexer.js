import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { parseFile, determineLayer } from './parser.js';
import { calculatePageRank } from './pagerank.js';
import { ParsePool } from './parse-pool.js';
import { loadConfig } from './config.js';
import { runFacetHooks } from './facets/registry.js';
import './facets/index.js';
import { buildCrossRef } from './cross-ref-builder.js';
import { computeEdgeConfidence } from './edge-confidence.js';
import { buildSemanticIndex, scheduleSemanticIndex } from './semantic-indexer.js';
import { buildManifest, activateGrammarsForManifest, manifestToRows } from './tree-sitter-manifest.js';
import { buildDirectoryCommunities } from './communities.js';
import chokidar from 'chokidar';


export class CodeIndexer {
  constructor(db, rootDir, config = null) {
    this.db = db;
    this.rootDir = path.resolve(rootDir);
    this.config = config || loadConfig(this.rootDir);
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

  getFileMtime(filePath) {
    try {
      return fs.statSync(filePath).mtimeMs;
    } catch {
      return 0;
    }
  }

  getGitChangedFiles() {
    try {
      const output = execSync('git diff --name-only HEAD', { cwd: this.rootDir, encoding: 'utf-8' });
      const unstaged = execSync('git diff --name-only', { cwd: this.rootDir, encoding: 'utf-8' });
      const untracked = execSync('git ls-files --others --exclude-standard', { cwd: this.rootDir, encoding: 'utf-8' });
      const paths = new Set();
      for (const chunk of [output, unstaged, untracked]) {
        chunk.split('\n').forEach((line) => {
          const trimmed = line.trim().replace(/\\/g, '/');
          if (trimmed) paths.add(trimmed);
        });
      }
      return Array.from(paths);
    } catch {
      return null;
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
          if (['.js', '.ts', '.jsx', '.tsx', '.vue', '.py', '.go', '.rs', '.json', '.md', '.yaml', '.yml', '.toml', '.css', '.html', '.sh', '.sql', '.prisma', '.cshtml', '.razor', '.java', '.kt', '.kts', '.swift', '.rb', '.php', '.c', '.h', '.cpp', '.cc', '.hpp', '.cs', '.scala'].includes(ext)) {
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

  async index(force = false, personalization = null, options = {}) {
    console.log(`Starting codebase indexing in: ${this.rootDir}`);
    const useGit = options.git === true;
    let allFiles = this.getFiles(this.rootDir);

    if (useGit && !force) {
      const gitChanged = this.getGitChangedFiles();
      if (gitChanged && gitChanged.length > 0) {
        const gitSet = new Set(gitChanged);
        allFiles = allFiles.filter((fp) => gitSet.has(path.relative(this.rootDir, fp).replace(/\\/g, '/')));
        console.log(`Git mode: indexing ${allFiles.length} changed/untracked files.`);
      }
    }

    console.log(`Found ${allFiles.length} candidate source files.`);

    const manifest = buildManifest(allFiles);
    const activeGrammars = activateGrammarsForManifest(manifest, this.config);
    this.db.saveParseManifest(manifestToRows(manifest));
    if (activeGrammars.size > 0) {
      console.log(`Lazy tree-sitter grammars activated for: ${Array.from(activeGrammars).join(', ')}`);
    }

    const currentFilesMap = new Map();
    const dbFiles = this.db.getAllFiles();
    const dbFilesMap = new Map(dbFiles.map(f => [f.path, f]));

    let parsedCount = 0;
    let skippedCount = 0;
    const rawImportsMap = new Map();
    const toParse = [];

    for (const filePath of allFiles) {
      const relativePath = path.relative(this.rootDir, filePath);
      const mtimeMs = this.getFileMtime(filePath);
      const dbFile = dbFilesMap.get(relativePath);

      if (!force && dbFile && dbFile.mtime_ms && dbFile.mtime_ms === mtimeMs) {
        const currentHash = this.getFileHash(filePath);
        currentFilesMap.set(relativePath, currentHash);
        if (dbFile.hash === currentHash) {
          skippedCount++;
          continue;
        }
      }

      const currentHash = this.getFileHash(filePath);
      currentFilesMap.set(relativePath, currentHash);

      const needsParsing = force || !dbFile || dbFile.hash !== currentHash;

      if (needsParsing) {
        parsedCount++;
        toParse.push({ filePath, relativePath, currentHash, mtimeMs });
      } else {
        skippedCount++;
      }
    }

    const perf = this.config.performance || {};
    const workerCount = perf.parse_workers || 1;
    const usePool = workerCount > 1 && toParse.length >= 10;

    this.db.beginBatch();
    try {
      if (usePool) {
        const pool = new ParsePool(workerCount);
        const parseResults = await pool.parseFiles(toParse.map((t) => ({
          filePath: t.filePath,
          relativePath: t.relativePath
        })));
        await pool.destroy();

        for (let i = 0; i < toParse.length; i++) {
          const { relativePath, currentHash, mtimeMs, filePath } = toParse[i];
          const result = parseResults[i];
          const imports = this._applyParseResult(relativePath, currentHash, mtimeMs, filePath, result);
          rawImportsMap.set(relativePath, imports);
        }
      } else {
        for (const { filePath, relativePath, currentHash, mtimeMs } of toParse) {
          const imports = this._reindexFile(relativePath, currentHash, mtimeMs, filePath);
          rawImportsMap.set(relativePath, imports);
        }
      }

      if (!useGit) {
        for (const dbFile of dbFiles) {
          if (!currentFilesMap.has(dbFile.path)) {
            console.log(`Deleting removed file from index: ${dbFile.path}`);
            this.db.deleteFile(dbFile.path);
          }
        }
      }
    } finally {
      this.db.commitBatch();
    }

    console.log(`Parsed ${parsedCount} files. Skipped ${skippedCount} unchanged files.`);

    if (rawImportsMap.size > 0) {
      console.log('Resolving import dependencies...');
      for (const [relativePath, imports] of rawImportsMap.entries()) {
        this._resolveDependenciesForFile(relativePath, imports);
      }
    }

    console.log('Calculating PageRank scores...');
    this._recalculateMetrics(personalization);

    if (perf.impact_mode === 'warm' && perf.impact_warm_pagerank_pct > 0) {
      this._warmImpactCache(perf.impact_warm_pagerank_pct);
    }

    try {
      const stats = buildCrossRef(this.db);
      console.log(`Cross-ref rebuilt: ${stats.entities} entities, ${stats.gaps} gaps.`);
    } catch (err) {
      console.warn('Cross-ref rebuild skipped:', err.message);
    }

    if (this.config.performance?.communities_at_index !== false) {
      try {
        const commStats = buildDirectoryCommunities(this.db);
        console.log(`Communities built: ${commStats.communities} groups, ${commStats.files} files.`);
      } catch (err) {
        console.warn('Community build skipped:', err.message);
      }
    }

    const enableSemantic = options.semantic === true || this.config.performance?.semantic_search === true;
    if (enableSemantic) {
      if (options.semantic === true) {
        const stats = await buildSemanticIndex(this.db, {
          forceFallback: !this.config.performance?.semantic_use_xenova
        });
        console.log(`Semantic index built: ${stats.indexed} symbols (${stats.backend}).`);
      } else {
        scheduleSemanticIndex(this.db, this.config);
      }
    }

    console.log('Indexing completed successfully.');
  }

  _warmImpactCache(pct) {
    const files = this.db.getAllFiles().sort((a, b) => b.pagerank - a.pagerank);
    const count = Math.max(1, Math.ceil(files.length * (pct / 100)));
    for (const f of files.slice(0, count)) {
      this.db.getChangeImpact(f.path, 5);
    }
  }

  _persistFacets(relativePath, parseResult, fileContent) {
    const ext = path.extname(relativePath);
    const facetResults = runFacetHooks(
      { ...parseResult, content: fileContent },
      relativePath,
      { ext }
    );
    if (facetResults.schema) this.db.saveSchemaFacet(relativePath, facetResults.schema);
    if (facetResults.api) this.db.saveApiFacet(relativePath, facetResults.api);
    if (facetResults.ui) this.db.saveUiFacet(relativePath, facetResults.ui);
    if (facetResults.doc) this.db.saveDocFacet(relativePath, facetResults.doc);
  }

  _applyParseResult(relativePath, currentHash, mtimeMs, filePath, result) {
    this.db.clearFileSymbolsAndDependencies(relativePath);
    const { symbols = [], imports = [], summary = null, complexity = 1.0, layer = 'service' } = result;
    this.db.saveFile(relativePath, currentHash, layer, summary, complexity, mtimeMs);

    try {
      const fileContent = fs.readFileSync(filePath, 'utf-8');
      this.db.saveFileContentFts(relativePath, fileContent, true);
      this._persistFacets(relativePath, { symbols, imports, summary, complexity }, fileContent);
    } catch (_) {}

    for (const sym of symbols) {
      this.db.saveSymbol(relativePath, sym.name, sym.type, sym.signature, sym.startLine, sym.endLine);
    }
    return imports;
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

  watch(options = {}, onSyncComplete = null) {
    console.log(`Starting real-time file watcher in: ${this.rootDir}`);

    const watcher = chokidar.watch(this.rootDir, {
      ignored: (p) => {
        const relativePath = path.relative(this.rootDir, p);
        if (relativePath === '') return false;
        return this.shouldIgnore(relativePath);
      },
      persistent: true,
      ignoreInitial: true
    });

    watcher.on('ready', async () => {
      try {
        await this.index(false);
        if (onSyncComplete) onSyncComplete();
      } catch (e) {
        console.error('[Watcher] Error in initial sync:', e.message);
      }
    });

    let timeout = null;
    const changedFiles = new Set();

    const triggerReindex = () => {
      if (timeout) clearTimeout(timeout);
      timeout = setTimeout(async () => {
        console.log(`\n[Watcher] Syncing index for ${changedFiles.size} files...`);

        this.db.beginBatch();
        try {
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
        } finally {
          this.db.commitBatch();
        }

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
      if (!['.js', '.ts', '.jsx', '.tsx', '.vue', '.py', '.go', '.rs', '.json', '.md', '.yaml', '.yml', '.toml', '.css', '.html', '.sh', '.sql', '.prisma', '.cshtml', '.razor'].includes(ext)) {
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

  _reindexFile(relativePath, currentHash = null, mtimeMs = 0, filePathArg = null) {
    const filePath = filePathArg || path.resolve(this.rootDir, relativePath);
    this.db.clearFileSymbolsAndDependencies(relativePath);
    try {
      const hash = currentHash || this.getFileHash(filePath);
      const mtime = mtimeMs || this.getFileMtime(filePath);
      const { symbols, imports, summary, complexity } = parseFile(filePath);
      const layer = determineLayer(relativePath, symbols);
      this.db.saveFile(relativePath, hash, layer, summary, complexity, mtime);
      
      try {
        const fileContent = fs.readFileSync(filePath, 'utf-8');
        this.db.saveFileContentFts(relativePath, fileContent, true);
        this._persistFacets(relativePath, { symbols, imports, summary, complexity }, fileContent);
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
      const mtime = mtimeMs || this.getFileMtime(filePath);
      this.db.saveFile(relativePath, hash, 'service', null, 1.0, mtime);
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
      let resolution = 'heuristic';

      if (path.isAbsolute(resolved) && fs.existsSync(resolved)) {
        targetRelativePath = path.relative(this.rootDir, resolved).replace(/\\/g, '/');
        resolution = 'resolved';
      } else {
        const possibleTargets = dbFiles.filter(f =>
          f.path.endsWith(resolved) || f.path.replace(/\.[^/.]+$/, '').endsWith(resolved)
        );
        if (possibleTargets.length > 0) {
          targetRelativePath = possibleTargets[0].path;
          resolution = possibleTargets.length === 1 && possibleTargets[0].path.endsWith(resolved)
            ? 'resolved'
            : 'heuristic';
        }
      }

      if (!targetRelativePath) continue;

      const confidence = computeEdgeConfidence(relativePath, targetRelativePath, resolution);
      this.db.saveDependency(relativePath, targetRelativePath, imp.symbol, confidence);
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
}

