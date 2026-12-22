"use client";

import Link from "next/link";
import { Bookmark, Loader2, Newspaper, Printer, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import ArticleCard from "@/components/ArticleCard";
import ArticlePagination from "@/components/ArticlePagination";
import FrontPageGrid from "@/components/FrontPageGrid";
import FullArticleDrawer from "@/components/FullArticleDrawer";
import Masthead from "@/components/Masthead";
import RemoteWritePasswordForm from "@/components/RemoteWritePasswordForm";
import { useSavedArticles } from "@/components/SavedArticlesProvider";
import SettingsPanel from "@/components/SettingsPanel";
import { DEFAULT_FEEDS } from "@/data/default-feeds";
import { ARTICLES_PER_PAGE } from "@/lib/article-selection";
import { applyEmbeddings, embeddingText, selectArticlesDetailed } from "@/lib/article-ranking";
import { embedTexts, fetchFeeds, logSelectionEvent, translateArticles } from "@/lib/client-api";
import {
  DEFAULT_SETTINGS,
  loadCache,
  loadFeeds,
  loadSettings,
  saveFeeds,
  saveSettings,
  saveToCache,
} from "@/lib/storage";
import { fetchSharedEdition, saveSharedEdition } from "@/lib/shared-edition-api";
import type { AppSettings, EditionSelectionInfo, FeedSource, TranslatedArticle } from "@/lib/types";

type EditionPhase = "loading" | "idle" | "fetching" | "translating" | "ready" | "error";

export default function FrontPage() {
  const [feeds, setFeeds] = useState<FeedSource[]>(DEFAULT_FEEDS);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [articles, setArticles] = useState<TranslatedArticle[]>([]);
  const [phase, setPhase] = useState<EditionPhase>("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [readingArticle, setReadingArticle] = useState<TranslatedArticle | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>("Tutte");
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const { savedIds, loading: savedArticlesLoading } = useSavedArticles();

  // Id di edizione stabile (numero progressivo basato sulla data)
  const editionNumber = useMemo(() => {
    const start = new Date("2025-01-01").getTime();
    return Math.max(1, Math.floor((Date.now() - start) / 86_400_000));
  }, []);

  // Carica stato persistito al mount
  useEffect(() => {
    setFeeds(loadFeeds());
    setSettings(loadSettings());
    let active = true;
    setPhase("loading");
    void fetchSharedEdition()
      .then(({ articles: edition }) => {
        if (!active) return;
        setArticles(edition);
        setPhase(edition.length > 0 ? "ready" : "idle");
      })
      .catch((err: unknown) => {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : "Impossibile caricare l'edizione condivisa.");
        setPhase("error");
      });
    return () => {
      active = false;
    };
  }, []);

  // Persiste modifiche
  useEffect(() => saveFeeds(feeds), [feeds]);
  useEffect(() => {
    if (settings.model) saveSettings(settings);
  }, [settings]);

  // Applica la modalità lettura scura al documento
  useEffect(() => {
    document.documentElement.classList.toggle("dark-paper", settings.darkMode);
  }, [settings.darkMode]);

  const generateEdition = useCallback(async () => {
    setPage(1);
    setPhase("fetching");
    setErrorMsg("");
    setStatusMsg("Recupero dei feed RSS…");

    try {
      // 1. Fetch feed via API route (niente CORS)
      const { articles: fetched, errors } = await fetchFeeds(feeds);
      const rankingMode = settings.rankingMode ?? "date";
      const selectionContext = {
        mode: rankingMode,
        interests: settings.interests ?? [],
        weights: settings.weights,
        feeds,
      };
      let selection = selectArticlesDetailed(fetched, selectionContext);
      if (rankingMode === "relevance") {
        void logSelectionEvent("selection", "Selezione per rilevanza completata", {
          mode: rankingMode,
          fetched: fetched.length,
          selected: selection.articles.length,
        });
        if (selection.duplicates.length > 0) {
          void logSelectionEvent("dedup", `${selection.duplicates.length} titoli simili uniti`, {
            duplicates: selection.duplicates.length,
            representatives: selection.articles.length,
          });
        }
        const embeddingModel = settings.embeddingModel?.trim() || "qwen3-embedding:latest";
        const interestText = (settings.interests ?? []).join(" ").trim() || "notizie importanti";
        const embedResult = await embedTexts(
          [interestText, ...selection.articles.map((article) => embeddingText(article))],
          embeddingModel,
        );
        if (embedResult.available) {
          const interestVector = embedResult.embeddings.get(interestText);
          if (interestVector) {
            selection = {
              ...selection,
              articles: applyEmbeddings(selection.articles, interestVector, embedResult.embeddings, selectionContext),
            };
            void logSelectionEvent("embedding", "Punteggio aggiornato con embeddings", {
              model: embeddingModel,
              articles: selection.articles.length,
            });
          }
        } else {
          void logSelectionEvent("embedding", "Embedding non disponibile, fallback euristico", {
            model: embeddingModel,
          });
        }
      }
      const raw = selection.articles;
      if (raw.length === 0) {
        throw new Error(
          errors.length > 0
            ? errors.join(" ")
            : "Nessun articolo recuperato dalle fonti attive.",
        );
      }

      // 2. Cache: scarta ciò che è già tradotto
      const cache = loadCache();
      const fresh = raw.filter((a) => cache.get(a.id)?.model !== settings.model);
      const translatedById = new Map<string, TranslatedArticle>();
      for (const article of raw) {
        const cached = cache.get(article.id);
        if (cached?.model === settings.model) translatedById.set(article.id, { ...cached, ...article, score: article.score, scoreParts: article.scoreParts, duplicateCount: article.duplicateCount });
      }
      const updateArticles = () => {
        const edition = raw.flatMap((article) => {
          const translated = translatedById.get(article.id);
          return translated ? [{ ...translated, score: article.score, scoreParts: article.scoreParts, duplicateCount: article.duplicateCount }] : [];
        });
        if (edition.length > 0) setArticles(edition);
      };
      if (translatedById.size > 0) updateArticles();
      let failed = 0;

      if (fresh.length > 0) {
        setPhase("translating");
        setStatusMsg(`Traduzione di ${fresh.length} articoli con ${settings.model}…`);
        const gen = await translateArticles(
          fresh,
          settings.model,
          (completed, total) => {
            setStatusMsg(`Traduzione di ${completed} articoli su ${total}…`);
          },
          (batch) => {
            saveToCache(batch);
            for (const article of batch) translatedById.set(article.id, article);
            updateArticles();
          },
        );
        failed = gen.failed;
      }

      if (translatedById.size === 0) throw new Error("Nessuna traduzione valida generata per gli articoli recuperati.");
      const edition = raw.flatMap((article) => {
        const translated = translatedById.get(article.id);
        return translated ? [{ ...translated, score: article.score, scoreParts: article.scoreParts, duplicateCount: article.duplicateCount }] : [];
      });
      const selectionInfo: EditionSelectionInfo | undefined = rankingMode === "relevance"
        ? {
            mode: rankingMode,
            generatedAt: new Date().toISOString(),
            scores: Object.fromEntries(selection.articles.map((article) => [article.id, article.score])),
            dedupCount: selection.duplicates.length,
            embeddingModel: settings.embeddingModel?.trim() || "qwen3-embedding:latest",
            interests: settings.interests ?? [],
          }
        : undefined;
      const sharedEdition = await saveSharedEdition(edition, selectionInfo);
      setArticles(sharedEdition.articles);
      setPhase("ready");
      setStatusMsg("");
      if (failed > 0) setErrorMsg(`${failed} articol${failed === 1 ? "o non tradotto" : "i non tradotti"}; gli altri sono disponibili.`);
      if (errors.length > 0) {
        setErrorMsg((current) =>
          [current, `${errors.length} fonte/i non raggiungibile/i: l'edizione è parziale.`]
            .filter(Boolean)
            .join(" "),
        );
      }
    } catch (err) {
      setErrorMsg((err as Error).message);
      setPhase("error");
    }
  }, [feeds, settings.model, settings.rankingMode, settings.interests, settings.weights, settings.embeddingModel]);

  // Filtri categoria + keyword
  const filtered = useMemo(() => {
    let list = articles;
    if (categoryFilter !== "Tutte") list = list.filter((a) => a.category === categoryFilter);
    if (keyword.trim()) {
      const k = keyword.trim().toLowerCase();
      list = list.filter(
        (a) =>
          a.titolo_it.toLowerCase().includes(k) ||
          a.riassunto_it.toLowerCase().includes(k) ||
          a.sourceName.toLowerCase().includes(k)
      );
    }
    return list;
  }, [articles, categoryFilter, keyword]);

  const categories = useMemo(
    () => ["Tutte", ...Array.from(new Set(articles.map((a) => a.category)))],
    [articles]
  );
  const pageCount = Math.ceil(filtered.length / ARTICLES_PER_PAGE);
  const pageArticles = filtered.slice((page - 1) * ARTICLES_PER_PAGE, page * ARTICLES_PER_PAGE);
  const displayArticles =
    phase === "ready" ||
    (filtered.length > 0 &&
      (phase === "fetching" || phase === "translating" || phase === "error"));

  useEffect(() => {
    setPage(1);
  }, [categoryFilter, keyword]);

  return (
    <div className="paper-grain min-h-screen">
      {/* Barra azioni (nascosta in stampa) */}
      <nav className="no-print sticky top-0 z-30 bg-[var(--paper-bg)]/95 backdrop-blur border-b border-[var(--rule)] px-4 py-2 flex items-center gap-3 font-sans text-sm">
        <Newspaper size={16} />
        <span className="font-semibold hidden sm:inline">MyDailyPress</span>
        <div className="flex-1" />
        <Link
          href="/world"
          className="inline-flex items-center gap-1 border border-[var(--ink)] rounded px-2.5 py-1 text-xs font-semibold hover:bg-[var(--ink)] hover:text-[var(--paper-bg)] transition-colors"
        >
          Vista mondo
        </Link>
        <Link
          href="/ai"
          className="inline-flex items-center gap-1 border border-[var(--ink)] rounded px-2.5 py-1 text-xs font-semibold hover:bg-[var(--ink)] hover:text-[var(--paper-bg)] transition-colors whitespace-nowrap"
        >
          AI mondiale
        </Link>
        <Link
          href="/saved"
          className="inline-flex items-center gap-1 border border-[var(--rule)] rounded px-2 py-1 text-xs"
        >
          <Bookmark size={13} />
          Salvati{savedArticlesLoading ? "" : ` (${savedIds.size})`}
        </Link>
        <RemoteWritePasswordForm />
        {phase === "ready" && (
          <>
            {/* Filtro categoria */}
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="border border-[var(--rule)] bg-transparent rounded px-2 py-1 text-xs"
              aria-label="Filtra per categoria"
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            {/* Filtro keyword */}
            <input
              type="search"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Cerca…"
              className="border border-[var(--rule)] bg-transparent rounded px-2 py-1 text-xs w-28 md:w-40"
            />
          </>
        )}
        <button
          onClick={() => void generateEdition()}
          disabled={phase === "loading" || phase === "fetching" || phase === "translating"}
          className="inline-flex items-center gap-1.5 border border-[var(--ink)] rounded px-3 py-1.5 text-xs font-semibold uppercase tracking-wider hover:bg-[var(--ink)] hover:text-[var(--paper-bg)] transition-colors disabled:opacity-50"
        >
          {phase === "fetching" || phase === "translating" ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <RefreshCw size={13} />
          )}
          Genera edizione
        </button>
        {phase === "ready" && (
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 border border-[var(--rule)] rounded px-3 py-1.5 text-xs uppercase tracking-wider hover:bg-black/5 dark:hover:bg-white/10"
            title="Esporta / stampa in PDF"
          >
            <Printer size={13} /> <span className="hidden md:inline">Esporta PDF</span>
          </button>
        )}
      </nav>

      <main className="max-w-6xl mx-auto px-4 md:px-8 py-6">
        <Masthead
          paperName={settings.paperName}
          editionNumber={editionNumber}
          model={settings.model}
          darkMode={settings.darkMode}
          onToggleDark={() => setSettings({ ...settings, darkMode: !settings.darkMode })}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        {/* Stati di caricamento / errore */}
        {(phase === "loading" || phase === "fetching" || phase === "translating") && (
          <div role="status" className="my-4 flex items-center justify-center gap-3 font-sans text-sm">
            <Loader2 size={18} className="animate-spin text-[var(--rule)]" />
            <p>{phase === "loading" ? "Caricamento dell'edizione condivisa…" : statusMsg}</p>
          </div>
        )}

        {phase === "error" && (
          <div className="text-center py-16 max-w-xl mx-auto">
            <p className="font-sans text-red-700 dark:text-red-400 mb-3">{errorMsg}</p>
            <button
              onClick={() => void generateEdition()}
              className="underline font-sans text-sm hover:no-underline"
            >
              Riprova
            </button>
          </div>
        )}

        {phase === "idle" && articles.length === 0 && (
          <div className="text-center py-24 max-w-lg mx-auto">
            <Newspaper size={40} className="mx-auto mb-5 text-[var(--rule)]" />
            <h2 className="font-display text-3xl font-bold mb-3">Benvenuto in edizione vuota</h2>
            <p className="font-serif italic mb-6">
              Premi «Genera edizione» per raccogliere le notizie dai feed attivi e tradurle con il
              il tuo modello configurato tramite Ollama. Le traduzioni restano in cache: ricaricando la pagina non
              verranno ricalcolate.
            </p>
            <button
              onClick={() => void generateEdition()}
              className="border-2 border-[var(--ink)] px-6 py-2.5 font-sans text-sm font-semibold uppercase tracking-widest hover:bg-[var(--ink)] hover:text-[var(--paper-bg)] transition-colors"
            >
              Genera edizione
            </button>
          </div>
        )}

        {/* La prima pagina */}
        {displayArticles && filtered.length > 0 && (
          <>
            <ArticlePagination
              total={filtered.length}
              page={page}
              pageSize={ARTICLES_PER_PAGE}
              onPageChange={setPage}
            />
            <FrontPageGrid articles={pageArticles} onOpen={setReadingArticle} />
            <ArticlePagination
              total={filtered.length}
              page={page}
              pageSize={ARTICLES_PER_PAGE}
              onPageChange={setPage}
            />
          </>
        )}
        {displayArticles && errorMsg && (
          <p role="status" className="font-sans text-sm text-amber-800 dark:text-amber-300 mt-4">
            {errorMsg}
          </p>
        )}

        {displayArticles && filtered.length === 0 && articles.length > 0 && (
          <p className="text-center py-16 font-serif italic text-[var(--rule)]">
            Nessun articolo corrisponde ai filtri attivi.
          </p>
        )}

        {/* Colonna "dal mondo" quando ci sono pochi articoli: mostra comunque la griglia */}
        {displayArticles && filtered.length > 0 && filtered.length < 3 && (
          <div className="mt-8 rule-thin pt-4">
            <p className="font-sans text-xs uppercase tracking-widest text-[var(--rule)] mb-3">
              Nota di redazione
            </p>
            {filtered.map((a) => (
              <ArticleCard key={a.id} article={a} onOpen={setReadingArticle} />
            ))}
          </div>
        )}

        {/* Footer edizione */}
        <footer className="mt-12 rule-double pt-3 pb-8 font-sans text-[10px] uppercase tracking-widest text-[var(--rule)] flex flex-wrap justify-between gap-2">
          <span>
            {settings.paperName} — traduzione tramite {settings.model || "modello non selezionato"}
          </span>
          <span>Feed e articoli sono richiesti via server; le traduzioni sono inviate a Ollama configurato.</span>
        </footer>
      </main>

      {/* Drawer lettura integrale */}
      <FullArticleDrawer
        article={readingArticle}
        model={settings.model}
        onClose={() => setReadingArticle(null)}
      />

      {/* Impostazioni */}
      <SettingsPanel
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        feeds={feeds}
        onFeedsChange={setFeeds}
        settings={settings}
        onSettingsChange={setSettings}
      />
    </div>
  );
}
