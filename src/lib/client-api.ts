import type { RawArticle, TranslatedArticle } from "@/lib/types";

export const TRANSLATION_BATCH_SIZE = 5;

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
