import { lstatSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute, join, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { LearningLinkSnapshot, LearningLinkStore } from './standalone-learning-links.js';

const bytes = 8 * 1024 * 1024;
const fail = () => new Error('Private learning-link storage unavailable');

/** Dedicated private mount only; never expose this SQLite file via an application route. */
export class SqliteLearningLinkStore implements LearningLinkStore {
  private readonly db: DatabaseSync;
  constructor(directory: string) {
    if (!isAbsolute(directory) || (process.platform === 'win32' && process.env.NODE_ENV !== 'test')) throw fail();
    const initial = lstatSync(directory);
    if (initial.isSymbolicLink() || !initial.isDirectory() ||
      (process.platform !== 'win32' && ((initial.mode & 0o077) !== 0 || initial.uid !== process.getuid?.()))) {
      throw fail();
    }
    const canonical = realpathSync(directory);
    const portable = (path: string) => process.platform === 'win32' ? path.toLowerCase() : path;
    if (portable(canonical) !== portable(resolve(directory))) throw fail();
    const dbPath = join(canonical, 'standalone-learning-links.sqlite');
    const present = lstatSync(dbPath, { throwIfNoEntry: false });
    if (present && (!present.isFile() || present.isSymbolicLink() || present.nlink !== 1 ||
      (process.platform !== 'win32' && present.uid !== process.getuid?.()))) throw fail();
    // Lazy load: an unconfigured or HTTP-only bridge need not initialize node:sqlite.
    const { DatabaseSync: SQLite } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
    this.db = new SQLite(dbPath);
    this.db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = DELETE; PRAGMA synchronous = FULL; PRAGMA trusted_schema = OFF;');
    this.db.exec('CREATE TABLE IF NOT EXISTS link_state (id INTEGER PRIMARY KEY CHECK(id = 1), body TEXT NOT NULL CHECK(length(CAST(body AS BLOB)) <= 8388608));');
  }

  async transact<T>(update: (draft: LearningLinkSnapshot) => T): Promise<T> {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const existing = this.db.prepare('SELECT body FROM link_state WHERE id=1 AND length(CAST(body AS BLOB)) <= ?').get(bytes)?.body;
      const exists = this.db.prepare('SELECT 1 FROM link_state WHERE id=1').get();
      if (exists && typeof existing !== 'string') throw fail();
      const draft: LearningLinkSnapshot = typeof existing === 'string' ? JSON.parse(existing) : { links: {}, attempts: {} };
      if (!draft || typeof draft.links !== 'object' || !draft.links || Array.isArray(draft.links) ||
          typeof draft.attempts !== 'object' || !draft.attempts || Array.isArray(draft.attempts)) throw fail();
      const before = JSON.stringify(draft);
      const out = update(draft);
      const after = JSON.stringify(draft);
      if (Buffer.byteLength(after) > bytes) throw fail();
      if (before !== after) this.db.prepare('INSERT INTO link_state(id, body) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET body=excluded.body').run(after);
      this.db.exec('COMMIT');
      return out;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  close() { this.db.close(); }
}
