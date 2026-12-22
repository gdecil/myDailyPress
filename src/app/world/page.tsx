"use client";

import Link from "next/link";
import {
  ArrowLeft,
  ExternalLink,
  Globe2,
  Loader2,
  RefreshCw,
  Search,
  Settings,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import FullArticleDrawer from "@/components/FullArticleDrawer";
import Masthead from "@/components/Masthead";
import RemoteWritePasswordForm from "@/components/RemoteWritePasswordForm";
import SaveArticleButton from "@/components/SaveArticleButton";
import { useSavedArticles } from "@/components/SavedArticlesProvider";
import SettingsPanel from "@/components/SettingsPanel";
import { DEFAULT_COUNTRIES, DEFAULT_FEEDS } from "@/data/default-feeds";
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
import { canonicalCountry, countryFlag, countrySlug, isSelectableCountry } from "@/lib/countries";
import type { AppSettings, EditionSelectionInfo, FeedSource, TranslatedArticle } from "@/lib/types";

type Phase = "loading" | "idle" | "fetching" | "translating" | "ready" | "error";

function getCountryVisual(country: string): { flag: string; label: string } {
  if (country.toLowerCase().includes("globale") || country.toLowerCase().includes("internazionale")) {
    return { flag: "🌐", label: country };
  }
  return { flag: countryFlag(country), label: country };
}

function formatDate(pubDate: string | null): string {
  if (!pubDate) return "Data non disponibile";
  const date = new Date(pubDate);
  if (Number.isNaN(date.getTime())) return "Data non disponibile";
  return new Intl.DateTimeFormat("it-IT", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export default function WorldPage() {
  const router = useRouter();
  const [feeds, setFeeds] = useState<FeedSource[]>(DEFAULT_FEEDS);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [articles, setArticles] = useState<TranslatedArticle[]>([]);
  const [phase, setPhase] = useState<Phase>("loading");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [readingArticle, setReadingArticle] = useState<TranslatedArticle | null>(null);
  const [selectedCategory, setSelectedCategory] = useState("Tutte");
  const [search, setSearch] = useState("");
  const { savedIds, loading: savedArticlesLoading } = useSavedArticles();

  const editionNumber = useMemo(() => {
    const start = new Date("2025-01-01").getTime();
    return Math.max(1, Math.floor((Date.now() - start) / 86_400_000));
  }, []);

  useEffect(() => {
    setFeeds(loadFeeds());
    setSettings(loadSettings());
    let active = true;
    void fetchSharedEdition()
      .then(({ articles: edition }) => {
        if (!active) return;
        setArticles(edition);
        setPhase(edition.length > 0 ? "ready" : "idle");
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "Impossibile caricare le notizie.");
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

  const refreshNews = useCallback(async () => {
    setPhase("fetching");
    setError("");
    setStatus("Recupero delle notizie dai feed RSS…");
    try {
      const feedResult = await fetchFeeds(feeds);
      const rankingMode = settings.rankingMode ?? "date";
      const selectionContext = {
        mode: rankingMode,
        interests: settings.interests ?? [],
        weights: settings.weights,
        feeds,
      };
      let selection = selectArticlesDetailed(feedResult.articles, selectionContext);
      if (rankingMode === "relevance") {
        void logSelectionEvent("selection", "Selezione mondo per rilevanza completata", {
          fetched: feedResult.articles.length,
          selected: selection.articles.length,
        });
        if (selection.duplicates.length > 0) {
          void logSelectionEvent("dedup", `${selection.duplicates.length} titoli simili uniti`, {
            duplicates: selection.duplicates.length,
          });
        }
        const embeddingModel = settings.embeddingModel?.trim() || "qwen3-embedding:latest";
        const interestText = (settings.interests ?? []).join(" ").trim() || "notizie internazionali";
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
          void logSelectionEvent("embedding", "Embedding non disponibile, fallback euristico", { model: embeddingModel });
        }
      }
      const raw = selection.articles;
      if (raw.length === 0) {
        throw new Error(
          feedResult.errors?.length
            ? feedResult.errors.join(" ")
            : "Nessun articolo recuperato dalle fonti attive.",
        );
      }

      const cache = loadCache();
      const translatedById = new Map<string, TranslatedArticle>();
      const fresh = raw.filter((article) => cache.get(article.id)?.model !== settings.model);
      for (const article of raw) {
        const cached = cache.get(article.id);
        if (cached?.model === settings.model) {
          translatedById.set(article.id, { ...cached, ...article, score: article.score, scoreParts: article.scoreParts, duplicateCount: article.duplicateCount });
        }
      }
      const updateArticles = () => {
        setArticles(raw.flatMap((article) => {
          const translated = translatedById.get(article.id);
          return translated ? [{ ...translated, score: article.score, scoreParts: article.scoreParts, duplicateCount: article.duplicateCount }] : [];
        }));
      };
      updateArticles();

      let failed = 0;
      if (fresh.length > 0) {
        setPhase("translating");
        setStatus(`Traduzione di ${fresh.length} notizie…`);
        const result = await translateArticles(
          fresh,
          settings.model,
          (completed, total) => setStatus(`Traduzione di ${completed} notizie su ${total}…`),
          (batch) => {
            saveToCache(batch);
            for (const article of batch) translatedById.set(article.id, article);
            updateArticles();
          },
        );
        failed = result.failed;
      }

      if (translatedById.size === 0) {
        throw new Error("Nessuna traduzione valida generata per le notizie recuperate.");
      }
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
      const snapshot = await saveSharedEdition(edition, selectionInfo);
      setArticles(snapshot.articles);
      setPhase("ready");
      setStatus("");
      const messages = [
        failed > 0 ? `${failed} notizie non tradotte.` : "",
        feedResult.errors?.length
          ? `${feedResult.errors.length} fonti non raggiungibili: la raccolta è parziale.`
          : "",
      ].filter(Boolean);
      setError(messages.join(" "));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setPhase("error");
    }
  }, [feeds, settings.model, settings.rankingMode, settings.interests, settings.weights, settings.embeddingModel]);

  const countryForArticle = useCallback((article: TranslatedArticle) => {
    if (article.country?.trim()) return canonicalCountry(article.country.trim());
    return canonicalCountry(feeds.find((feed) => feed.name === article.sourceName)?.country ?? "Internazionale");
  }, [feeds]);

  const availableCountries = useMemo(
    () => Array.from(new Set([
      ...DEFAULT_COUNTRIES,
      ...feeds.map((feed) => feed.country.trim()).filter(isSelectableCountry),
    ])).sort((a, b) => a.localeCompare(b, "it")),
    [feeds],
  );
  const categories = useMemo(
    () => Array.from(new Set(articles.map((article) => article.category))).sort((a, b) => a.localeCompare(b, "it")),
    [articles],
  );
  const filteredArticles = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("it");
    return articles.filter((article) => {
      const matchesCategory = selectedCategory === "Tutte" || article.category === selectedCategory;
      const matchesSearch = !query || [
        article.titolo_it,
        article.occhiello_it,
        article.riassunto_it,
        article.sourceName,
      ].some((value) => value.toLocaleLowerCase("it").includes(query));
      return matchesCategory && matchesSearch;
    });
  }, [articles, search, selectedCategory]);
  const groupedArticles = useMemo(() => {
    const groups = new Map<string, TranslatedArticle[]>();
    for (const article of filteredArticles) {
      const country = countryForArticle(article);
      const group = groups.get(country) ?? [];
      group.push(article);
      groups.set(country, group);
    }
    return Array.from(groups.entries())
      .map(([country, countryArticles]) => ({
        country,
        articles: countryArticles.sort(
          (a, b) => Date.parse(b.pubDate ?? "") - Date.parse(a.pubDate ?? ""),
        ),
      }))
      .sort((a, b) => b.articles.length - a.articles.length || a.country.localeCompare(b.country, "it"));
  }, [countryForArticle, filteredArticles]);
  const countriesWithArticles = useMemo(
    () => new Set(filteredArticles.map(countryForArticle)),
    [filteredArticles, countryForArticle],
  );

  return (
    <div className="paper-grain min-h-screen">
      <nav className="no-print sticky top-0 z-30 flex items-center gap-3 overflow-x-auto whitespace-nowrap border-b border-[var(--rule)] bg-[var(--paper-bg)]/95 px-4 py-2 font-sans text-sm backdrop-blur">
        <Link
          href="/"
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-[var(--ink)] px-2.5 py-1 text-xs font-semibold transition-colors hover:bg-[var(--ink)] hover:text-[var(--paper-bg)]"
        >
          <ArrowLeft size={13} /> Edizione classica
        </Link>
        <span className="hidden shrink-0 items-center gap-1 whitespace-nowrap text-xs text-[var(--rule)] sm:inline-flex">
          <Globe2 size={14} /> Vista mondo
        </span>
        <Link
          href="/ai"
          className="shrink-0 rounded border border-[var(--rule)] px-2.5 py-1 text-xs hover:bg-black/5 dark:hover:bg-white/10"
        >
          AI mondiale
        </Link>
        <div className="min-w-3 flex-1" />
        <Link
          href="/saved"
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-[var(--rule)] px-2 py-1 text-xs"
        >
          Salvati{savedArticlesLoading ? "" : ` (${savedIds.size})`}
        </Link>
        <RemoteWritePasswordForm />
        <button
          type="button"
          onClick={() => void refreshNews()}
          disabled={phase === "fetching" || phase === "translating" || phase === "loading"}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded border border-[var(--ink)] px-3 py-1.5 text-xs font-semibold uppercase tracking-wider transition-colors hover:bg-[var(--ink)] hover:text-[var(--paper-bg)] disabled:opacity-50"
        >
          {phase === "fetching" || phase === "translating"
            ? <Loader2 size={13} className="animate-spin" />
            : <RefreshCw size={13} />}
          <span className="hidden sm:inline">Aggiorna notizie</span>
          <span className="sm:hidden">Aggiorna</span>
        </button>
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          aria-label="Impostazioni"
          className="shrink-0 rounded p-1.5 hover:bg-black/5 dark:hover:bg-white/10"
        >
          <Settings size={15} />
        </button>
      </nav>

      <main className="mx-auto max-w-7xl px-4 py-6 md:px-8">
        <Masthead
          paperName={settings.paperName}
          editionNumber={editionNumber}
          model={settings.model}
          darkMode={settings.darkMode}
          onToggleDark={() => setSettings({ ...settings, darkMode: !settings.darkMode })}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <header className="relative my-8 overflow-hidden rounded-2xl bg-[#163d38] px-6 py-9 text-white md:px-10 md:py-12">
          <div className="absolute -right-8 -top-20 h-72 w-72 rounded-full border border-white/10 md:right-16" />
          <div className="absolute -right-2 -top-14 h-60 w-60 rounded-full border border-white/10 md:right-24" />
          <div className="relative max-w-2xl">
            <p className="mb-3 font-sans text-[10px] uppercase tracking-[0.25em] text-emerald-100/75">
              Notizie senza confini · {articles.length} articoli · {availableCountries.length} paesi
            </p>
            <h1 className="font-display text-4xl font-bold leading-tight md:text-6xl">
              Il mondo,<br className="sm:hidden" /> in primo piano.
            </h1>
            <p className="mt-4 max-w-xl font-serif text-base leading-relaxed text-white/75 md:text-lg">
              Una finestra sulle notizie dai feed internazionali, organizzate per paese e tradotte in italiano.
            </p>
          </div>
          <div className="relative mt-7 flex flex-wrap gap-2 font-sans text-xs">
            <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5">
              {availableCountries.length} paesi monitorati
            </span>
            <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5">
              Titoli e sintesi in italiano
            </span>
            <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5">
              Traduzione integrale su richiesta
            </span>
          </div>
        </header>

        <div className="no-print mb-6 flex flex-col gap-2 sm:flex-row sm:items-center">
          <label htmlFor="country-page-select" className="font-sans text-xs uppercase tracking-widest text-[var(--rule)]">
            Apri la rassegna di un paese
          </label>
          <select
            id="country-page-select"
            defaultValue=""
            onChange={(event) => {
              const country = event.target.value;
              if (country) router.push(`/world/${countrySlug(country)}`);
            }}
            className="w-full rounded-full border border-[var(--rule)] bg-[var(--paper-bg)] px-4 py-2 font-sans text-sm sm:ml-auto sm:w-auto sm:min-w-64"
          >
            <option value="">Seleziona un paese…</option>
            {availableCountries.map((country) => (
              <option
                key={country}
                value={country}
                className={countriesWithArticles.has(country) ? "text-emerald-700" : "text-[var(--rule)]"}
                style={countriesWithArticles.has(country) ? { color: "#047857" } : undefined}
              >
                {countryFlag(country)} {country}{countriesWithArticles.has(country) ? " · con notizie" : ""}
              </option>
            ))}
          </select>
        </div>

        {(phase === "loading" || phase === "fetching" || phase === "translating") && (
          <div role="status" className="my-6 flex items-center justify-center gap-3 font-sans text-sm">
            <Loader2 size={18} className="animate-spin text-[var(--rule)]" />
            <p>{phase === "loading" ? "Caricamento delle notizie condivise…" : status}</p>
          </div>
        )}

        {(phase === "error" || (phase === "ready" && error)) && (
          <p role="status" className="my-4 font-sans text-sm text-amber-800 dark:text-amber-300">
            {error}
          </p>
        )}

        {phase === "idle" && (
          <div className="my-12 rounded-2xl border border-dashed border-[var(--rule)] px-6 py-12 text-center">
            <Globe2 size={34} className="mx-auto mb-4 text-[var(--rule)]" />
            <h2 className="font-display text-2xl font-bold">La rassegna mondiale ti aspetta</h2>
            <p className="mx-auto mt-2 max-w-lg font-serif text-[var(--rule)]">
              Recupera i feed RSS attivi per creare la prima raccolta di notizie tradotte.
            </p>
            <button
              type="button"
              onClick={() => void refreshNews()}
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#163d38] px-5 py-2.5 font-sans text-sm font-semibold text-white hover:bg-[#20564e]"
            >
              <RefreshCw size={14} /> Raccogli le notizie
            </button>
          </div>
        )}

        {articles.length > 0 && (
          <>
            <div className="no-print mb-7 flex flex-col gap-3 border-b border-[var(--rule)] pb-5 md:flex-row md:items-center">
              <div className="relative min-w-48 flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--rule)]" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Cerca tra le notizie…"
                  aria-label="Cerca tra le notizie"
                  className="w-full rounded-full border border-[var(--rule)] bg-transparent py-2 pl-9 pr-4 font-sans text-sm"
                />
              </div>
              <div className="flex gap-2">
                <select
                  value={selectedCategory}
                  onChange={(event) => setSelectedCategory(event.target.value)}
                  aria-label="Filtra per argomento"
                  className="min-w-36 rounded-full border border-[var(--rule)] bg-[var(--paper-bg)] px-3 py-2 font-sans text-xs"
                >
                  <option value="Tutte">Tutti gli argomenti</option>
                  {categories.map((category) => <option key={category}>{category}</option>)}
                </select>
              </div>
              <span className="font-sans text-xs text-[var(--rule)] md:text-right">
                {filteredArticles.length} risultati
              </span>
            </div>

            {groupedArticles.length === 0 ? (
              <p className="py-16 text-center font-serif italic text-[var(--rule)]">
                Nessuna notizia corrisponde ai filtri scelti.
              </p>
            ) : (
              <div className="space-y-12">
                {groupedArticles.map(({ country, articles: countryArticles }) => {
                  const visual = getCountryVisual(country);
                  return (
                    <section key={country} aria-labelledby={`country-${country}`} className="scroll-mt-24">
                      <div className="mb-4 flex items-end justify-between border-b-2 border-[var(--ink)] pb-2">
                        <div className="flex items-center gap-3">
                          <span aria-hidden className="text-3xl">{visual.flag}</span>
                          <div>
                            <p className="font-sans text-[9px] uppercase tracking-[0.2em] text-[var(--rule)]">
                              Dalle redazioni
                            </p>
                            <h2 id={`country-${country}`} className="font-display text-2xl font-bold md:text-3xl">
                              {visual.label}
                            </h2>
                          </div>
                        </div>
                        <span className="font-sans text-[10px] uppercase tracking-widest text-[var(--rule)]">
                          {countryArticles.length} {countryArticles.length === 1 ? "notizia" : "notizie"}
                        </span>
                      </div>

                      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        {countryArticles.map((article, index) => (
                          <article
                            key={article.id}
                            className={`group overflow-hidden rounded-xl border border-[var(--rule)]/70 bg-white/30 transition-all hover:-translate-y-1 hover:shadow-lg dark:bg-white/[0.03] ${
                              index === 0 ? "sm:col-span-2 lg:col-span-2" : ""
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setReadingArticle(article)}
                              className="block w-full text-left"
                            >
                              <div className={`relative overflow-hidden bg-gradient-to-br from-emerald-900 to-teal-700 ${
                                index === 0 ? "h-56 md:h-72" : "h-44"
                              }`}>
                                {article.imageUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={article.imageUrl}
                                    alt=""
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                                  />
                                ) : (
                                  <div className="flex h-full items-center justify-center">
                                    <Globe2 size={index === 0 ? 72 : 54} className="text-white/30" />
                                  </div>
                                )}
                                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
                                <div className="absolute inset-x-0 bottom-0 p-4 md:p-5">
                                  <div className="mb-2 flex flex-wrap items-center gap-2 font-sans text-[9px] uppercase tracking-[0.16em] text-white/80">
                                    <span className="rounded-full bg-white/20 px-2 py-1 backdrop-blur">{article.category}</span>
                                    <span>{formatDate(article.pubDate)}</span>
                                  </div>
                                  <h3 className={`font-display font-bold leading-tight text-white group-hover:underline decoration-1 underline-offset-4 ${
                                    index === 0 ? "text-2xl md:text-3xl" : "text-lg"
                                  }`}>
                                    {article.titolo_it}
                                  </h3>
                                </div>
                              </div>
                              <div className="p-4 md:p-5">
                                {article.occhiello_it && (
                                  <p className="mb-2 font-serif text-sm italic text-[var(--rule)]">
                                    {article.occhiello_it}
                                  </p>
                                )}
                                <p className="font-serif text-sm leading-relaxed text-[var(--ink)]/85">
                                  {article.riassunto_it}
                                </p>
                              </div>
                            </button>
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)]/60 px-4 py-2.5 font-sans text-[10px]">
                              <span className="min-w-0 flex-1 truncate font-medium text-[var(--rule)]">{article.sourceName}</span>
                              {article.link && (
                                <a
                                  href={article.link}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex shrink-0 items-center gap-1 text-[var(--rule)] hover:text-[var(--ink)] hover:underline"
                                >
                                  Fonte originale <ExternalLink size={11} />
                                </a>
                              )}
                              <SaveArticleButton article={article} />
                              <button
                                type="button"
                                onClick={() => setReadingArticle(article)}
                                className="shrink-0 rounded-full bg-emerald-900/5 px-2.5 py-1.5 text-emerald-900 hover:bg-emerald-900/10 dark:bg-emerald-300/10 dark:text-emerald-200"
                              >
                                Traduci intero →
                              </button>
                            </div>
                          </article>
                        ))}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
          </>
        )}

        <footer className="mt-14 border-t border-[var(--rule)] py-5 font-sans text-[10px] uppercase tracking-widest text-[var(--rule)]">
          Notizie da feed RSS internazionali · Titoli e sintesi tradotti con {settings.model}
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
