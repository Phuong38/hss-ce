import { Worker } from 'node:worker_threads';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKER_SCRIPT = path.join(__dirname, 'parse-worker.js');

export class ParsePool {
  constructor(workerCount = 4) {
    this.workerCount = Math.max(1, workerCount);
    this.workers = [];
    this.queue = [];
    this.active = 0;
  }

  _spawnWorker() {
    const worker = new Worker(WORKER_SCRIPT, { type: 'module' });
    worker._busy = false;
    worker.on('error', (err) => {
      worker._busy = false;
      const task = worker._currentTask;
      if (task) {
        task.reject(err);
        worker._currentTask = null;
        this._drain();
      }
    });
    worker.on('message', (msg) => {
      const task = worker._currentTask;
      worker._busy = false;
      worker._currentTask = null;
      if (task) {
        if (msg.ok) {
          task.resolve(msg);
        } else {
          task.reject(new Error(msg.error || 'Parse failed'));
        }
      }
      this._drain();
    });
    return worker;
  }

  _getWorker() {
    const idle = this.workers.find((w) => !w._busy);
    if (idle) return idle;
    if (this.workers.length < this.workerCount) {
      const w = this._spawnWorker();
      this.workers.push(w);
      return w;
    }
    return null;
  }

  _drain() {
    while (this.queue.length > 0) {
      const worker = this._getWorker();
      if (!worker) break;
      const task = this.queue.shift();
      worker._busy = true;
      worker._currentTask = task;
      worker.postMessage({ filePath: task.filePath, relativePath: task.relativePath });
    }
  }

  parseFile(filePath, relativePath) {
    return new Promise((resolve, reject) => {
      this.queue.push({ filePath, relativePath, resolve, reject });
      this._drain();
    });
  }

  async parseFiles(fileEntries) {
    const results = await Promise.all(
      fileEntries.map(({ filePath, relativePath }) =>
        this.parseFile(filePath, relativePath).catch((err) => ({
          ok: false,
          relativePath,
          error: err.message,
          symbols: [],
          imports: [],
          summary: null,
          complexity: 1.0,
          layer: 'service'
        }))
      )
    );
    return results;
  }

  async destroy() {
    await Promise.all(this.workers.map((w) => w.terminate()));
    this.workers = [];
    this.queue = [];
  }
}
