import * as vm from 'node:vm';
import * as path from 'node:path';
import * as fs from 'node:fs';

export function executeCodeDsl(db, rootDir, scriptContent) {
  const logs = [];
  const customConsole = {
    log: (...args) => logs.push(args.map(a => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ')),
    warn: (...args) => logs.push('[WARN] ' + args.map(a => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ')),
    error: (...args) => logs.push('[ERROR] ' + args.map(a => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' '))
  };

  const HSS = {
    getSkeleton: (limit = 30) => {
      const map = db.getSkeletonMap();
      return map.slice(0, limit);
    },
    getDefinition: (symbolName) => {
      return db.getDefinition(symbolName);
    },
    getCallers: (symbolName) => {
      return db.getCallers(symbolName);
    },
    searchSymbols: (query) => {
      return db.searchSymbols(query);
    },
    searchCode: (query, isRegex = false) => {
      if (isRegex) {
        const results = [];
        const files = db.getAllFiles();
        const searchRegex = new RegExp(query, 'i');
        for (const file of files) {
          const absPath = path.join(rootDir, file.path);
          if (!fs.existsSync(absPath)) continue;
          try {
            const content = fs.readFileSync(absPath, 'utf-8');
            const lines = content.split('\n');
            lines.forEach((lineContent, idx) => {
              if (searchRegex.test(lineContent)) {
                results.push({ filePath: file.path, line: idx + 1, content: lineContent.trim() });
              }
            });
          } catch {}
        }
        return results;
      }
      return db.searchCodeFts(query);
    },
    getDependencyPath: (fromFile, toFile) => {
      return db.getDependencyPath(fromFile, toFile);
    },
    getChangeImpact: (target, depth = 5) => {
      return db.getChangeImpact(target, depth);
    },
    searchSkills: (query) => {
      return db.searchSkills(query);
    },
    getSkill: (name) => {
      return db.getSkill(name);
    },
    getAllSkills: () => {
      return db.getAllSkills();
    },
    remember: (targetPath, symbolName, category, text, conversationId = null) => {
      db.addSessionMemory(targetPath, symbolName, category, text, conversationId);
      return { success: true };
    },
    getMemories: (targetPath = null, symbolName = null, category = null, limit = 50) => {
      return db.getSessionMemories(targetPath, symbolName, category, limit);
    },
    getAllFiles: () => {
      return db.getAllFiles();
    }
  };

  const sandbox = {
    console: customConsole,
    HSS,
    JSON,
    Math,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Date,
    RegExp,
    result: undefined
  };

  const context = vm.createContext(sandbox);

  // Wrap script so the last expression or return statement is captured in sandbox.result
  let wrappedScript = scriptContent;
  if (!scriptContent.includes('result =') && !scriptContent.includes('return')) {
    wrappedScript = `result = (function() {\n${scriptContent}\n})();`;
  } else if (!scriptContent.includes('result =')) {
    wrappedScript = `result = (function() {\n${scriptContent}\n})();`;
  }

  try {
    vm.runInContext(wrappedScript, context, { timeout: 3000 });
    return {
      success: true,
      result: sandbox.result !== undefined ? sandbox.result : null,
      logs
    };
  } catch (err) {
    return {
      success: false,
      error: err.message,
      logs
    };
  }
}
