import { mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { dirname, join, resolve } from "node:path";

const globalForDatabase = globalThis as typeof globalThis & {
  myDailyPressSavedArticlesDb?: DatabaseSync;
};

export function getSavedArticlesDatabase(): DatabaseSync {
  if (globalForDatabase.myDailyPressSavedArticlesDb) {
    return globalForDatabase.myDailyPressSavedArticlesDb;
  }

  const configuredPath = process.env.MYDAILYPRESS_DB_PATH;
  const databasePath =
    configuredPath === ":memory:"
      ? configuredPath
      : resolve(configuredPath || join(process.cwd(), "data", "mydailypress.sqlite"));
  if (databasePath !== ":memory:") mkdirSync(dirname(databasePath), { recursive: true });

  const database = new DatabaseSync(databasePath);
  database.exec(`
    CREATE TABLE IF NOT EXISTS saved_articles (
      id TEXT PRIMARY KEY,
      article_json TEXT NOT NULL,
      saved_at TEXT NOT NULL
    )
  `);
  globalForDatabase.myDailyPressSavedArticlesDb = database;
  return database;
}
