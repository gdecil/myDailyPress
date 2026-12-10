import type { FeedSource, RawArticle, TranslatedArticle } from "@/lib/types";

export const TRANSLATION_BATCH_SIZE = 5;
export const FEED_REQUEST_BATCH_SIZE = 30;

export async function fetchFeeds(
  feeds: FeedSource[],
): Promise<{ articles: RawArticle[]; errors: string[] }> {
  const articles: RawArticle[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < feeds.length; i += FEED_REQUEST_BATCH_SIZE) {
    const batch = feeds.slice(i, i + FEED_REQUEST_BATCH_SIZE);
    const response = await fetch("/api/feeds", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ feeds: batch }),
    });
    const result = (await response.json().catch(() => null)) as
      | { articles?: RawArticle[]; errors?: string[]; error?: string }
      | null;
    if (!response.ok || !Array.isArray(result?.articles)) {
      throw new Error(result?.error ?? `Errore ${response.status} nel recupero dei feed RSS.`);
    }
    for (const article of result.articles) {
      if (!seen.has(article.id)) {
        seen.add(article.id);
        articles.push(article);
      }
    }
    if (Array.isArray(result.errors)) errors.push(...result.errors);
  }

  return { articles, errors };
}

export async function translateArticles(
  articles: RawArticle[],
  model: string,
  onProgress?: (completed: number, total: number) => void,
  onBatchTranslated?: (articles: TranslatedArticle[]) => void,
): Promise<{ translated: TranslatedArticle[]; failed: number }> {
  const translated: TranslatedArticle[] = [];
  let failed = 0;

  for (let i = 0; i < articles.length; i += TRANSLATION_BATCH_SIZE) {
    const batch = articles.slice(i, i + TRANSLATION_BATCH_SIZE);
    const response = await fetch("/api/generate-edition", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ articles: batch, model }),
    });
    const result = (await response.json().catch(() => null)) as
      | { translated?: TranslatedArticle[]; failed?: number; error?: string }
      | null;
    if (!response.ok) {
      throw new Error(result?.error ?? `Errore ${response.status} dal motore AI.`);
    }
    if (!result || !Array.isArray(result.translated)) {
      throw new Error("Risposta non valida dal motore AI.");
    }
    translated.push(...result.translated);
    failed += result.failed ?? batch.length - result.translated.length;
    onBatchTranslated?.(result.translated);
    onProgress?.(Math.min(i + batch.length, articles.length), articles.length);
  }

  return { translated, failed };
}
