import { getSavedArticlesDatabase } from "@/lib/saved-articles-db";
import type { SharedEditionSnapshot, TranslatedArticle } from "@/lib/types";

function getEditionDatabase() {
  const database = getSavedArticlesDatabase();
  database.exec(`
    CREATE TABLE IF NOT EXISTS current_edition (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      articles_json TEXT NOT NULL,
      generated_at TEXT NOT NULL
    )
  `);
  return database;
}

export function getCurrentEdition(): SharedEditionSnapshot {
  const row = getEditionDatabase()
    .prepare("SELECT articles_json, generated_at FROM current_edition WHERE id = 1")
    .get() as { articles_json: string; generated_at: string } | undefined;

  if (!row) return { articles: [], generatedAt: null };

  const articles: unknown = JSON.parse(row.articles_json);
  if (!Array.isArray(articles)) {
    throw new Error("La cache dell'edizione condivisa non contiene una lista valida.");
  }

  return {
    articles: articles as TranslatedArticle[],
    generatedAt: row.generated_at,
  };
}

export function saveCurrentEdition(articles: TranslatedArticle[]): SharedEditionSnapshot {
  const generatedAt = new Date().toISOString();
  getEditionDatabase()
    .prepare(
      `INSERT INTO current_edition (id, articles_json, generated_at)
       VALUES (1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         articles_json = excluded.articles_json,
         generated_at = excluded.generated_at`,
    )
    .run(JSON.stringify(articles), generatedAt);

  return { articles, generatedAt };
}
