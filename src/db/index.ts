import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

const url = process.env.DATABASE_URL ?? "./data/tiketku.db";
mkdirSync(dirname(url), { recursive: true });

const globalForDb = globalThis as unknown as {
  tiketkuSqlite?: Database.Database;
};

const sqlite = globalForDb.tiketkuSqlite ?? new Database(url);
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");
globalForDb.tiketkuSqlite = sqlite;

export const db = drizzle(sqlite, { schema });
export type Db = typeof db;
