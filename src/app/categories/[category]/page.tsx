"use client";

import Link from "next/link";
import { ArrowLeft, Loader2, Newspaper, Printer, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { notFound, useParams, useRouter } from "next/navigation";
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
import type { AppSettings, FeedSource, TranslatedArticle } from "@/lib/types";

const CATEGORIES = [
  { name: "Esteri", slug: "esteri", icon: "🌍" },
  { name: "Geopolitica", slug: "geopolitica", icon: "🏛️" },
  { name: "Economia", slug: "economia", icon: "📈" },
  { name: "Tecnologia", slug: "tecnologia", icon: "💻" },
  { name: "Scienza", slug: "scienza", icon: "🔬" },
];

type EditionPhase = "loading" | "idle" | "fetching" | "translating" | "ready" | "error";

export default function CategoryPage() {
  const params = useParams();
  const router = useRouter();
  const catObj = CATEGORIES.find((c) => c.slug === String(params.category));
  if (!catObj) notFound();
  const catSlug = catObj.slug;

  const [feeds, setFeeds] = useState<FeedSource[]>(DEFAULT_FEEDS);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [articles, setArticles] = useState<TranslatedArticle[]>([]);
  const [phase, setPhase] = useState<EditionPhase>("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [readingArticle, setReadingArticle] = useState<TranslatedArticle | null>(null);
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const { savedIds, loading: savedArticlesLoading } = useSavedArticles();

  const editionNumber = useMemo(() => {
    const start = new Date("2025-01-01").getTime();
    return Math.max(1, Math.floor((Date.now() - start) / 86_400_000));
  }, []);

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

  useEffect(() => saveFeeds(feeds), [feeds]);
  useEffect(() => {
    if (settings.model) saveSettings(settings);
  }, [settings]);
  useEffect(() => {
    document.documentElement.classList.toggle("dark-paper", settings.darkMode);
  }, [settings.darkMode]);

  const generateEdition = useCallback(async () => {
    setPhase("fetching");
    setErrorMsg("");
    setStatusMsg(`Recupero feed ${catObj.name}…`);

    try {
      const categoryFeeds = feeds.filter((f) => f.category.toLowerCase() === catSlug && f.enabled !== false);
      const { articles: fetched, errors } = await fetchFeeds(categoryFeeds);
      const rankingMode = settings.rankingMode ?? "date";
      const selectionContext = {
        mode: rankingMode,
        category: catObj.name,
        interests: settings.interests ?? [],
        weights: settings.weights,
        feeds: categoryFeeds,
      };
      let selection = selectArticlesDetailed(fetched, selectionContext);
      if (rankingMode === "relevance") {
        void logSelectionEvent("selection", "Selezione categoria per rilevanza completata", {
          category: catObj.name,
          fetched: fetched.length,
          selected: selection.articles.length,
        });
        if (selection.duplicates.length > 0) {
          void logSelectionEvent("dedup", `${selection.duplicates.length} titoli simili uniti`, {
            category: catObj.name,
            duplicates: selection.duplicates.length,
          });
        }
        const embeddingModel = settings.embeddingModel?.trim() || "qwen3-embedding:latest";
        const interestText = (settings.interests ?? []).concat(catObj.name).join(" ").trim() || catObj.name;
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
          }
        } else {
          void logSelectionEvent("embedding", "Embedding non disponibile, fallback euristico", {
            model: embeddingModel,
            category: catObj.name,
          });
        }
      }
      const raw = selection.articles;
      if (raw.length === 0) {
        throw new Error(
          errors.length > 0
            ? errors.join(" ")
            : "Nessun articolo trovato per questa categoria.",
        );
      }

      const cache = loadCache();
      const fresh = raw.filter((a) => cache.get(a.id)?.model !== settings.model);
      const translatedById = new Map<string, TranslatedArticle>();
      for (const article of raw) {
        const cached = cache.get(article.id);
        if (cached?.model === settings.model) translatedById.set(article.id, { ...cached, ...article, score: article.score, scoreParts: article.scoreParts, duplicateCount: article.duplicateCount });
      }
      const updateCategoryArticles = () => {
        const categoryArticles = raw.flatMap((article) => {
          const translated = translatedById.get(article.id);
          return translated ? [{ ...translated, score: article.score, scoreParts: article.scoreParts, duplicateCount: article.duplicateCount }] : [];
        });
        setArticles((current) => [
          ...current.filter((article) => article.category.toLowerCase() !== catSlug),
          ...categoryArticles,
        ]);
      };
      if (translatedById.size > 0) updateCategoryArticles();
      let failed = 0;

      if (fresh.length > 0) {
        setPhase("translating");
        setStatusMsg(`Traduzione di ${fresh.length} articoli ${catObj.name}…`);
        const gen = await translateArticles(
          fresh,
          settings.model,
          (completed, total) => {
            setStatusMsg(`Traduzione di ${completed} articoli su ${total}…`);
          },
          (batch) => {
            saveToCache(batch);
            for (const article of batch) translatedById.set(article.id, article);
            updateCategoryArticles();
          },
        );
        failed = gen.failed;
      }
      if (translatedById.size === 0) throw new Error("Nessuna traduzione valida generata per gli articoli recuperati.");
      const categoryArticles = raw.flatMap((article) => {
        const translated = translatedById.get(article.id);
        return translated ? [{ ...translated, score: article.score, scoreParts: article.scoreParts, duplicateCount: article.duplicateCount }] : [];
      });
      const edition = [
        ...articles.filter((article) => article.category.toLowerCase() !== catSlug),
        ...categoryArticles,
      ];
      const sharedEdition = await saveSharedEdition(edition);
      setArticles(sharedEdition.articles);
      setPhase("ready");
      setStatusMsg("");
      if (failed > 0) setErrorMsg(`${failed} articol${failed === 1 ? "o non tradotto" : "i non tradotti"}.`);
      if (errors.length > 0) {
        setErrorMsg((current) =>
          [current, `${errors.length} fonte/i non raggiungibile/i: la categoria è parziale.`]
            .filter(Boolean)
            .join(" "),
        );
      }
    } catch (err) {
      setErrorMsg((err as Error).message);
      setPhase("error");
    }
  }, [feeds, settings.model, settings.rankingMode, settings.interests, settings.weights, settings.embeddingModel, catObj, catSlug, articles]);

  const filtered = useMemo(() => {
    let list = articles;
    if (catSlug !== "all") {
      list = list.filter((a) => a.category.toLowerCase() === catSlug);
    }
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
  }, [articles, catSlug, keyword]);
  const pageArticles = filtered.slice((page - 1) * ARTICLES_PER_PAGE, page * ARTICLES_PER_PAGE);
  const displayArticles =
    phase === "ready" ||
    (filtered.length > 0 &&
      (phase === "fetching" || phase === "translating" || phase === "error"));

  useEffect(() => {
    setPage(1);
  }, [catSlug, keyword]);

  return (
    <div className="paper-grain min-h-screen">
      {/* Navigation superiore */}
      <nav className="no-print sticky top-0 z-30 bg-[var(--paper-bg)]/95 backdrop-blur border-b border-[var(--rule)] px-4 py-2 flex items-center gap-2 font-sans text-sm overflow-x-auto">
        <button
          onClick={() => router.push("/")}
          className="flex items-center gap-1 text-xs text-[var(--rule)] hover:text-[var(--ink)]"
        >
          <ArrowLeft size={14} /> Home
        </button>
        <div className="h-5 w-px bg-[var(--rule)]" />
        <span className="font-semibold text-xs">{catObj.icon} {catObj.name}</span>
        <div className="flex-1" />
        <Link
          href="/saved"
          className="inline-flex items-center gap-1 border border-[var(--rule)] rounded px-2 py-1 text-xs whitespace-nowrap"
        >
          Salvati{savedArticlesLoading ? "" : ` (${savedIds.size})`}
        </Link>
        <RemoteWritePasswordForm />
        {phase === "ready" && (
          <>
            <select
              value={catSlug}
              onChange={(e) => router.push(`/categories/${e.target.value}`)}
              className="border border-[var(--rule)] bg-transparent rounded px-2 py-1 text-xs"
            >
              {CATEGORIES.map((c) => (
                <option key={c.slug} value={c.slug}>{c.name}</option>
              ))}
            </select>
            <input
              type="search"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Cerca…"
              className="border border-[var(--rule)] bg-transparent rounded px-2 py-1 text-xs w-24 md:w-32"
            />
          </>
        )}
        <button
          onClick={() => void generateEdition()}
          disabled={phase === "loading" || phase === "fetching" || phase === "translating"}
          className="inline-flex items-center gap-1.5 border border-[var(--ink)] rounded px-3 py-1.5 text-xs font-semibold uppercase tracking-wider hover:bg-[var(--ink)] hover:text-[var(--paper-bg)] transition-colors disabled:opacity-50 whitespace-nowrap"
        >
          {phase === "fetching" || phase === "translating" ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <RefreshCw size={13} />
          )}
          Aggiorna {catObj.name}
        </button>
        {phase === "ready" && (
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 border border-[var(--rule)] rounded px-3 py-1.5 text-xs uppercase tracking-wider hover:bg-black/5 dark:hover:bg-white/10"
            title="Stampa"
          >
            <Printer size={13} />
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

        {phase === "ready" && articles.length > 0 && articles.length <= ARTICLES_PER_PAGE && (
          <div className="my-4 flex flex-wrap items-center justify-between gap-3 border border-[var(--rule)] p-3 font-sans text-sm">
            <p>
              Sono disponibili {articles.length} {articles.length === 1 ? "articolo" : "articoli"}.
              Aggiorna i feed per cercarne altri; la paginazione compare oltre 10 articoli.
            </p>
            <button
              onClick={() => void generateEdition()}
              className="inline-flex items-center gap-2 border border-[var(--ink)] rounded px-3 py-2 text-xs font-semibold uppercase tracking-wider hover:bg-[var(--ink)] hover:text-[var(--paper-bg)]"
            >
              <RefreshCw size={13} /> Aggiorna {catObj.name}
            </button>
          </div>
        )}

        {(phase === "loading" || phase === "fetching" || phase === "translating") && (
          <div role="status" className="my-4 flex items-center justify-center gap-3 font-sans text-sm">
            <Loader2 size={18} className="animate-spin text-[var(--rule)]" />
            <p>{phase === "loading" ? "Caricamento dell'edizione condivisa…" : statusMsg}</p>
          </div>
        )}

        {phase === "error" && (
          <div className="text-center py-16 max-w-xl mx-auto">
            <p className="font-sans text-red-700 dark:text-red-400 mb-3">{errorMsg}</p>
            <button onClick={() => void generateEdition()} className="underline font-sans text-sm hover:no-underline">
              Riprova
            </button>
          </div>
        )}

        {phase === "idle" && articles.length === 0 && (
          <div className="text-center py-24 max-w-lg mx-auto">
            <Newspaper size={40} className="mx-auto mb-5 text-[var(--rule)]" />
            <h2 className="font-display text-3xl font-bold mb-3">Nessun articolo {catObj.name}</h2>
            <p className="font-serif italic mb-6">
              Premi «Aggiorna {catObj.name}» per raccogliere le notizie da questa categoria.
            </p>
            <button
              onClick={() => void generateEdition()}
              className="border-2 border-[var(--ink)] px-6 py-2.5 font-sans text-sm font-semibold uppercase tracking-widest hover:bg-[var(--ink)] hover:text-[var(--paper-bg)] transition-colors"
            >
              Aggiorna {catObj.name}
            </button>
          </div>
        )}

        {displayArticles && errorMsg && (
          <p role="status" className="font-sans text-sm text-amber-800 dark:text-amber-300 mt-4">
            {errorMsg}
          </p>
        )}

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

        {displayArticles && filtered.length === 0 && articles.length > 0 && (
          <p className="text-center py-16 font-serif italic text-[var(--rule)]">
            Nessun articolo corrisponde al filtro attivo.
          </p>
        )}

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

        <footer className="mt-12 rule-double pt-3 pb-8 font-sans text-[10px] uppercase tracking-widest text-[var(--rule)] flex flex-wrap justify-between gap-2">
          <span>
            {settings.paperName} · {catObj.name} — traduzione tramite {settings.model || "nessun modello"}
          </span>
          <span>Feed e articoli sono richiesti via server; le traduzioni sono inviate a Ollama configurato.</span>
        </footer>
      </main>

      <FullArticleDrawer
        article={readingArticle}
        model={settings.model}
        onClose={() => setReadingArticle(null)}
      />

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
