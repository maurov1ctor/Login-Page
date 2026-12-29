import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const DATA_DIR = resolve(process.env.DATA_DIR ?? 'data')
export const UPLOAD_DIR = join(DATA_DIR, 'uploads')
mkdirSync(UPLOAD_DIR, { recursive: true })

export const db = new DatabaseSync(join(DATA_DIR, 'mesa.sqlite'))
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, login TEXT NOT NULL UNIQUE,
    pass TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('mestre','jogador')), created INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS tables (
    id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id), invite TEXT NOT NULL UNIQUE,
    state TEXT NOT NULL, created INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS members (
    table_id TEXT NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('mestre','jogador')), PRIMARY KEY (table_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS docs (
    id TEXT PRIMARY KEY, table_id TEXT NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
    kind TEXT NOT NULL, data TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS docs_table ON docs(table_id);
  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY, table_id TEXT NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
    ts INTEGER NOT NULL, data TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS messages_table ON messages(table_id, ts);
  CREATE TABLE IF NOT EXISTS assets (
    id TEXT PRIMARY KEY, table_id TEXT NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, created INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS assets_table ON assets(table_id);
`)
export const get = <T>(sql: string, ...args: any[]) => db.prepare(sql).get(...args) as T | undefined
export const all = <T>(sql: string, ...args: any[]) => db.prepare(sql).all(...args) as T[]
export const run = (sql: string, ...args: any[]) => db.prepare(sql).run(...args)
