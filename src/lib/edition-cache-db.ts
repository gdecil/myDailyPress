import { getSavedArticlesDatabase } from "@/lib/saved-articles-db";
import type { EditionSelectionInfo, SharedEditionSnapshot, TranslatedArticle } from "@/lib/types";

function getEditionDatabase() {
  const database = getSavedArticlesDatabase();
  database.exec(`
    CREATE TABLE IF NOT EXISTS current_edition (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      articles_json TEXT NOT NULL,
      generated_at TEXT NOT NULL
    )
  `);
  // Migrazione additiva: le cache vecchie restano leggibili senza selection_json.
  const columns = database.prepare("PRAGMA table_info(current_edition)").all() as Array<{ name: string }>;
  if (!columns.some((column) => column.name === "selection_json")) {
    database.exec("ALTER TABLE current_edition ADD COLUMN selection_json TEXT");
  }
  return database;
}

function parseSelection(value: unknown): EditionSelectionInfo | undefined {
  if (typeof value !== "string" || !value) return undefined;
  try {
    const parsed = JSON.parse(value) as EditionSelectionInfo;
    if (!parsed || typeof parsed !== "object" || typeof parsed.mode !== "string") return undefined;
    return parsed;
  } catch {
    return undefined;
  }
}

export function getCurrentEdition(): SharedEditionSnapshot {
  const row = getEditionDatabase()
    .prepare("SELECT articles_json, generated_at, selection_json FROM current_edition WHERE id = 1")
    .get() as { articles_json: string; generated_at: string; selection_json?: string | null } | undefined;

  if (!row) return { articles: [], generatedAt: null };

  const articles: unknown = JSON.parse(row.articles_json);
  if (!Array.isArray(articles)) {
    throw new Error("La cache dell'edizione condivisa non contiene una lista valida.");
  }

  const selection = parseSelection(row.selection_json);
  const snapshot: SharedEditionSnapshot = {
    articles: articles as TranslatedArticle[],
    generatedAt: row.generated_at,
  };
  if (selection) snapshot.selection = selection;
  return snapshot;
}

export function saveCurrentEdition(
  articles: TranslatedArticle[],
  selection?: EditionSelectionInfo,
): SharedEditionSnapshot {
  const generatedAt = new Date().toISOString();
  getEditionDatabase()
    .prepare(
      `INSERT INTO current_edition (id, articles_json, generated_at, selection_json)
       VALUES (1, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         articles_json = excluded.articles_json,
         generated_at = excluded.generated_at,
         selection_json = excluded.selection_json`,
    )
    .run(JSON.stringify(articles), generatedAt, selection ? JSON.stringify(selection) : null);

  const snapshot: SharedEditionSnapshot = { articles, generatedAt };
  if (selection) snapshot.selection = selection;
  return snapshot;
}
