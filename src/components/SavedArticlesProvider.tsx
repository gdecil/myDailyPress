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
import type { SavedArticle, TranslatedArticle } from "@/lib/types";

interface SavedArticlesContextValue {
  articles: SavedArticle[];
  savedIds: ReadonlySet<string>;
  loading: boolean;
  error: string;
  authLoading: boolean;
  adminConfigured: boolean;
  secureConnection: boolean;
  canManageSavedArticles: boolean;
  authError: string;
  login: (password: string) => Promise<void>;
  logout: () => Promise<void>;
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
  const [authLoading, setAuthLoading] = useState(true);
  const [adminConfigured, setAdminConfigured] = useState(false);
  const [secureConnection, setSecureConnection] = useState(false);
  const [canManageSavedArticles, setCanManageSavedArticles] = useState(false);
  const [authError, setAuthError] = useState("");

  useEffect(() => {
    let active = true;
    void fetch("/api/admin-session")
      .then(async (response) => {
        const result = (await response.json().catch(() => null)) as
          | {
              configured?: boolean;
              authenticated?: boolean;
              secureConnection?: boolean;
              error?: string;
            }
          | null;
        if (
          !response.ok ||
          typeof result?.configured !== "boolean" ||
          typeof result.authenticated !== "boolean" ||
          typeof result.secureConnection !== "boolean"
        ) {
          throw new Error(result?.error ?? `Errore ${response.status} nel controllo accessi.`);
        }
        if (active) {
          setAdminConfigured(result.configured);
          setCanManageSavedArticles(result.authenticated);
          setSecureConnection(result.secureConnection);
        }
      })
      .catch((cause: unknown) => {
        if (active) setAuthError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });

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

  const login = useCallback(async (password: string) => {
    setAuthError("");
    try {
      const response = await fetch("/api/admin-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const result = (await response.json().catch(() => null)) as
        | { authenticated?: boolean; error?: string }
        | null;
      if (!response.ok || result?.authenticated !== true) {
        throw new Error(result?.error ?? `Errore ${response.status} durante l'accesso.`);
      }
      setCanManageSavedArticles(true);
      setAuthError("");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setAuthError(message);
      throw cause;
    }
  }, []);

  const logout = useCallback(async () => {
    setAuthError("");
    try {
      const response = await fetch("/api/admin-session", { method: "DELETE" });
      if (!response.ok) throw new Error(`Errore ${response.status} durante la disconnessione.`);
      setCanManageSavedArticles(false);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setAuthError(message);
      throw cause;
    }
  }, []);

  const toggleSaved = useCallback(
    async (article: TranslatedArticle) => {
      if (!canManageSavedArticles) {
        throw new Error("Accedi come amministratore per modificare gli articoli salvati.");
      }
      const alreadySaved = articles.some((entry) => entry.article.id === article.id);
      const response = await fetch(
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
      if (response.status === 401) {
        setCanManageSavedArticles(false);
        setAuthError(result?.error ?? "Sessione scaduta. Accedi di nuovo.");
      }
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
    [articles, canManageSavedArticles],
  );

  const saveFullArticleTranslation = useCallback(
    async (article: TranslatedArticle, translation: string, model: string) => {
      if (!canManageSavedArticles) {
        throw new Error("Accedi come amministratore per salvare la traduzione.");
      }
      const response = await fetch("/api/saved-articles", {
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
      if (response.status === 401) {
        setCanManageSavedArticles(false);
        setAuthError(result?.error ?? "Sessione scaduta. Accedi di nuovo.");
      }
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
    [canManageSavedArticles],
  );

  const savedIds = useMemo(() => new Set(articles.map((entry) => entry.article.id)), [articles]);
  const value = useMemo(
    () => ({
      articles,
      savedIds,
      loading,
      error,
      authLoading,
      adminConfigured,
      secureConnection,
      canManageSavedArticles,
      authError,
      login,
      logout,
      toggleSaved,
      saveFullArticleTranslation,
    }),
    [
      articles,
      savedIds,
      loading,
      error,
      authLoading,
      adminConfigured,
      secureConnection,
      canManageSavedArticles,
      authError,
      login,
      logout,
      toggleSaved,
      saveFullArticleTranslation,
    ],
  );

  return <SavedArticlesContext.Provider value={value}>{children}</SavedArticlesContext.Provider>;
}

export function useSavedArticles(): SavedArticlesContextValue {
  const context = useContext(SavedArticlesContext);
  if (!context) throw new Error("useSavedArticles deve essere usato dentro SavedArticlesProvider.");
  return context;
}
