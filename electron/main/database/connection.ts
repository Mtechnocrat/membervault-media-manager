import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { INITIAL_MIGRATION, type Migration } from './migrations/001_initial';
import { DOWNLOAD_MANAGER_MIGRATION } from './migrations/002_download_manager';

const MIGRATIONS: Migration[] = [INITIAL_MIGRATION, DOWNLOAD_MANAGER_MIGRATION];

export class DatabaseManager {
  private db: Database.Database | null = null;
  private dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
  }

  public getPath(): string {
    return this.dbPath;
  }

  public open(): Database.Database {
    if (this.db) return this.db;

    if (this.dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    }

    const db = new Database(this.dbPath);
    db.pragma('foreign_keys = ON');
    if (this.dbPath !== ':memory:') {
      db.pragma('journal_mode = WAL');
    }
    this.runMigrations(db);
    this.db = db;
    return db;
  }

  public getDb(): Database.Database {
    if (!this.db) {
      return this.open();
    }
    return this.db;
  }

  public close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }

  public async backupTo(destinationPath: string): Promise<void> {
    const db = this.getDb();
    fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
    await db.backup(destinationPath);
  }

  private runMigrations(db: Database.Database): void {
    db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
    `);

    const appliedRows = db
      .prepare('SELECT version FROM schema_migrations')
      .all() as Array<{ version: number }>;
    const applied = new Set(appliedRows.map((r) => r.version));

    for (const migration of MIGRATIONS) {
      if (applied.has(migration.version)) continue;
      const run = db.transaction(() => {
        db.exec(migration.sql);
        db.prepare(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)'
        ).run(migration.version, migration.name, new Date().toISOString());
      });
      run();
    }
  }
}
