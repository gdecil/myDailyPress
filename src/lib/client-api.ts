import { FALLBACK_MODEL } from "@/lib/storage";
import type { FeedSource, RankingMode, RawArticle, TranslatedArticle } from "@/lib/types";

export const TRANSLATION_BATCH_SIZE = 5;
export const FEED_REQUEST_BATCH_SIZE = 30;
export const EMBEDDING_BATCH_SIZE = 32;

/** Helper: selection engine lives client-side, so logs are sent best-effort to a server route. */
export async function logSelectionEvent(
  scope: "selection" | "dedup" | "embedding",
  message: string,
  details?: Record<string, unknown>,
): Promise<void> {
  try {
    await fetch("/api/log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scope, message, ...(details ? { details } : {}) }),
    });
  } catch {
    /* il logging non deve mai bloccare la richiesta */
  }
}

const EMBEDDINGS_CACHE_LIMIT = 600;

function hashText(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function embeddingCacheKey(model: string): string {
  return `mdp.embeddings.v2:${model.slice(0, 80)}`;
}

function loadEmbeddingCache(model: string): Map<string, number[]> {
  const map = new Map<string, number[]>();
  if (typeof window === "undefined") return map;
  try {
    const parsed = JSON.parse(localStorage.getItem(embeddingCacheKey(model)) ?? "{}") as Record<string, unknown>;
    for (const [key, value] of Object.entries(parsed)) {
      if (Array.isArray(value) && value.every((item) => typeof item === "number")) {
        map.set(key, value as number[]);
      }
    }
  } catch {
    /* cache corrotta: la si ignora */
  }
  return map;
}

function saveEmbeddingCache(model: string, map: Map<string, number[]>): void {
  if (typeof window === "undefined") return;
  try {
    const entries = Array.from(map.entries()).slice(-EMBEDDINGS_CACHE_LIMIT);
    localStorage.setItem(embeddingCacheKey(model), JSON.stringify(Object.fromEntries(entries)));
  } catch {
    /* quota LocalStorage piena: la cache è opzionale */
  }
}

/**
 * Embeddings con cache locale e degradazione silenziosa: se /api/embed segnala
 * che il modello non è disponibile, restituisce available:false e il chiamante
 * continua con il punteggio euristico.
 */
export async function embedTexts(
  texts: string[],
  model: string,
): Promise<{ available: boolean; embeddings: Map<string, number[]> }> {
  const unique = Array.from(new Set(texts.filter(Boolean)));
  const embeddings = new Map<string, number[]>();
  if (unique.length === 0 || !model) return { available: false, embeddings };

  const cache = loadEmbeddingCache(model);
  const missing: string[] = [];
  for (const text of unique) {
    const vector = cache.get(hashText(text));
    if (vector) embeddings.set(text, vector);
    else missing.push(text);
  }

  for (let i = 0; i < missing.length; i += EMBEDDING_BATCH_SIZE) {
    const batch = missing.slice(i, i + EMBEDDING_BATCH_SIZE);
    try {
      const response = await fetch("/api/embed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, input: batch }),
      });
      const result = (await response.json().catch(() => null)) as
        | { available?: boolean; embeddings?: number[][] }
        | null;
      if (!response.ok || !result?.available || !Array.isArray(result.embeddings)) {
        return { available: false, embeddings };
      }
      batch.forEach((text, index) => {
        const vector = result.embeddings?.[index];
        if (!Array.isArray(vector)) return;
        embeddings.set(text, vector);
        cache.set(hashText(text), vector);
      });
    } catch {
      return { available: false, embeddings };
    }
  }

  if (missing.length > 0) saveEmbeddingCache(model, cache);
  return { available: true, embeddings };
}

/** Configurazione di selezione condivisa dalle pagine. */
export function rankingContext(settings: {
  rankingMode?: RankingMode;
  interests?: string[];
  weights?: Record<string, number>;
  embeddingModel?: string | null;
}, extras: { category?: string; country?: string; feeds?: FeedSource[] } = {}) {
  return {
    mode: settings.rankingMode ?? "date",
    interests: settings.interests ?? [],
    weights: settings.weights,
    embeddingModel: settings.embeddingModel,
    ...extras,
  };
}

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

  const callBatch = async (batch: RawArticle[], useModel: string) => {
    const response = await fetch("/api/generate-edition", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ articles: batch, model: useModel }),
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
    return result;
  };

  for (let i = 0; i < articles.length; i += TRANSLATION_BATCH_SIZE) {
    const batch = articles.slice(i, i + TRANSLATION_BATCH_SIZE);
    let result: { translated?: TranslatedArticle[]; failed?: number };
    try {
      result = await callBatch(batch, model);
    } catch (err) {
      if (model === FALLBACK_MODEL) throw err;
      // Il modello primario ha fallito: prova il fallback
      console.warn(`Modello ${model} fallito, provo fallback ${FALLBACK_MODEL}:`, err);
      result = await callBatch(batch, FALLBACK_MODEL);
    }
    const batchTranslated = result.translated ?? [];
    translated.push(...batchTranslated);
    failed += result.failed ?? batch.length - batchTranslated.length;
    onBatchTranslated?.(batchTranslated);
    onProgress?.(Math.min(i + batch.length, articles.length), articles.length);
  }

  return { translated, failed };
}
