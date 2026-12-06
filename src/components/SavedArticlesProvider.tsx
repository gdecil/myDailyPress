"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { apiFetch } from "@/lib/api-fetch";
import type { SavedArticle, TranslatedArticle } from "@/lib/types";

interface SavedArticlesContextValue {
  articles: SavedArticle[];
  savedIds: ReadonlySet<string>;
  loading: boolean;
  error: string;
  toggleSaved: (article: TranslatedArticle) => Promise<void>;
  saveFullArticleTranslation: (
    article: TranslatedArticle,
    translation: string,
    model: string,
  ) => Promise<void>;
}

const SavedArticlesContext = createContext<SavedArticlesContextValue | null>(null);

export default function SavedArticlesProvider({ children }: { children: ReactNode }) {
  const [articles, setArticles] = useState<SavedArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void fetch("/api/saved-articles")
      .then(async (response) => {
        const result = (await response.json().catch(() => null)) as
          | { articles?: SavedArticle[]; error?: string }
          | null;
        if (!response.ok || !result || !Array.isArray(result.articles)) {
          throw new Error(result?.error ?? `Errore ${response.status} nel caricamento dei salvati.`);
        }
        if (active) setArticles(result.articles);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const toggleSaved = useCallback(
    async (article: TranslatedArticle) => {
      const alreadySaved = articles.some((entry) => entry.article.id === article.id);
      const response = await apiFetch(
        alreadySaved ? `/api/saved-articles?id=${encodeURIComponent(article.id)}` : "/api/saved-articles",
        {
          method: alreadySaved ? "DELETE" : "POST",
          ...(alreadySaved
            ? {}
            : {
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ article }),
              }),
        },
      );
      const result = (await response.json().catch(() => null)) as
        | {
            article?: TranslatedArticle;
            savedAt?: string;
            hasFullTextTranslation?: boolean;
            error?: string;
          }
        | null;
      if (!response.ok || (!alreadySaved && (!result?.article || !result.savedAt))) {
        throw new Error(result?.error ?? `Errore ${response.status} nel salvataggio dell'articolo.`);
      }

      const savedEntry =
        !alreadySaved && result?.article && result.savedAt
          ? {
              article: result.article,
              savedAt: result.savedAt,
              hasFullTextTranslation: result.hasFullTextTranslation ?? false,
            }
          : null;
      setArticles((current) =>
        alreadySaved
          ? current.filter((entry) => entry.article.id !== article.id)
          : savedEntry
            ? [savedEntry, ...current.filter((entry) => entry.article.id !== article.id)]
            : current,
      );
      setError("");
    },
    [articles],
  );

  const saveFullArticleTranslation = useCallback(
    async (article: TranslatedArticle, translation: string, model: string) => {
      const response = await apiFetch("/api/saved-articles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          article,
          fullArticleTranslation: translation,
          fullArticleModel: model,
        }),
      });
      const result = (await response.json().catch(() => null)) as
        | {
            article?: TranslatedArticle;
            savedAt?: string;
            hasFullTextTranslation?: boolean;
            error?: string;
          }
        | null;
      if (
        !response.ok ||
        !result?.article ||
        !result.savedAt ||
        !result.hasFullTextTranslation
      ) {
        throw new Error(result?.error ?? `Errore ${response.status} nel salvataggio della traduzione.`);
      }

      const savedEntry: SavedArticle = {
        article: result.article,
        savedAt: result.savedAt,
        hasFullTextTranslation: true,
      };
      setArticles((current) => [
        savedEntry,
        ...current.filter((entry) => entry.article.id !== article.id),
      ]);
      setError("");
    },
    [],
  );

  const savedIds = useMemo(() => new Set(articles.map((entry) => entry.article.id)), [articles]);
  const value = useMemo(
    () => ({
      articles,
      savedIds,
      loading,
      error,
      toggleSaved,
      saveFullArticleTranslation,
    }),
    [articles, savedIds, loading, error, toggleSaved, saveFullArticleTranslation],
  );

  return <SavedArticlesContext.Provider value={value}>{children}</SavedArticlesContext.Provider>;
}

export function useSavedArticles(): SavedArticlesContextValue {
  const context = useContext(SavedArticlesContext);
  if (!context) throw new Error("useSavedArticles deve essere usato dentro SavedArticlesProvider.");
  return context;
}
