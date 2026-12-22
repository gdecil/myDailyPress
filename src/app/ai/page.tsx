"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  Bot,
  BrainCircuit,
  ExternalLink,
  Loader2,
  Newspaper,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import FullArticleDrawer from "@/components/FullArticleDrawer";
import RemoteWritePasswordForm from "@/components/RemoteWritePasswordForm";
import SaveArticleButton from "@/components/SaveArticleButton";
import { useSavedArticles } from "@/components/SavedArticlesProvider";
import SettingsPanel from "@/components/SettingsPanel";
import { AI_FEEDS, AI_OPEN_SOURCE_FEEDS } from "@/data/ai-feeds";
import { fetchFeeds, TRANSLATION_BATCH_SIZE, translateArticles } from "@/lib/client-api";
import { DEFAULT_SETTINGS, loadCache, loadFeeds, loadSettings, saveFeeds, saveSettings, saveToCache } from "@/lib/storage";
import { fetchSharedEdition, saveSharedEdition } from "@/lib/shared-edition-api";
import type { AppSettings, FeedSource, RawArticle, TranslatedArticle } from "@/lib/types";

type Phase = "loading" | "idle" | "fetching" | "translating" | "ready" | "error";
type Topic = "Modelli" | "App e strumenti" | "Ricerca e industria" | "Open source";

const AI_FEED_NAMES = new Set([...AI_FEEDS, ...AI_OPEN_SOURCE_FEEDS].map((feed) => feed.name));

function selectAiArticles<T extends RawArticle>(articles: T[]): T[] {
  const aiArticles = new Map<string, T>();
  const openSourceArticles = new Map<string, T>();
  for (const article of articles) {
    const collection = article.category === "Open source AI" ? openSourceArticles : aiArticles;
    if (!collection.has(article.id)) collection.set(article.id, article);
  }
  const newestFirst = (items: T[]) => items.sort(
    (a, b) => Date.parse(b.pubDate ?? "") - Date.parse(a.pubDate ?? ""),
  );
  const selectedAi = newestFirst(Array.from(aiArticles.values())).slice(0, 30);
  const aiIds = new Set(selectedAi.map((article) => article.id));
  const selectedOpenSource = newestFirst(Array.from(openSourceArticles.values()))
    .filter((article) => !aiIds.has(article.id))
    .slice(0, 20);
  return [...selectedAi, ...selectedOpenSource];
}

function getTopic(article: TranslatedArticle): Topic {
  if (article.category === "Open source AI") return "Open source";
  const text = `${article.title} ${article.titolo_it} ${article.description}`.toLowerCase();
  if (/\b(models?|modell[io]|llms?|gpt|claude|gemini|llama|mistral|deepseek|qwen|weights|benchmarks?)\b/.test(text)) {
    return "Modelli";
  }
  if (/\b(apps?|applications?|applicazion[ei]|tools?|strument[oi]|products?|prodott[oi]|platforms?|piattaform[ae]|agents?|agent[ei]|assistants?|assistente|assistenti|copilot|launch|lancio)\b/.test(text)) {
    return "App e strumenti";
  }
  return "Ricerca e industria";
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

function AiNewsContent() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [feeds, setFeeds] = useState<FeedSource[]>([]);
  const [articles, setArticles] = useState<TranslatedArticle[]>([]);
  const [phase, setPhase] = useState<Phase>("loading");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [readingArticle, setReadingArticle] = useState<TranslatedArticle | null>(null);
  const [search, setSearch] = useState("");
  const [topic, setTopic] = useState("Tutti");
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const firstFetchStarted = useRef(false);
  const { savedIds, loading: savedLoading } = useSavedArticles();

  useEffect(() => {
    setSettings(loadSettings());
    setFeeds(loadFeeds());
    setPreferencesLoaded(true);
  }, []);

  useEffect(() => saveFeeds(feeds), [feeds]);
  useEffect(() => {
    if (settings.model) saveSettings(settings);
  }, [settings]);
  useEffect(() => {
    document.documentElement.classList.toggle("dark-paper", settings.darkMode);
  }, [settings.darkMode]);

  const refreshAiNews = useCallback(async () => {
    setPhase("fetching");
    setError("");
    setStatus("Recupero le notizie dai feed specializzati in AI…");

    try {
      const result = await fetchFeeds([...AI_FEEDS, ...AI_OPEN_SOURCE_FEEDS]);

      const selected = selectAiArticles(result.articles);
      if (selected.length === 0) {
        throw new Error(
          result.errors?.length
            ? result.errors.join(" ")
            : "Nessun articolo AI trovato nei feed disponibili.",
        );
      }

      const cache = loadCache();
      const translatedById = new Map<string, TranslatedArticle>();
      const fresh: RawArticle[] = [];
      for (const article of selected) {
        const cached = cache.get(article.id);
        if (cached?.model === settings.model) {
          translatedById.set(article.id, { ...cached, ...article });
        } else {
          fresh.push(article);
        }
      }
      const publishAvailable = () => {
        setArticles(selected.flatMap((article) => {
          const translated = translatedById.get(article.id);
          return translated ? [translated] : [];
        }));
      };
      publishAvailable();

      let failed = 0;
      for (let index = 0; index < fresh.length; index += TRANSLATION_BATCH_SIZE) {
        const batch = fresh.slice(index, index + TRANSLATION_BATCH_SIZE);
        setPhase("translating");
        setStatus(`Traduzione in corso: ${Math.min(index + batch.length, fresh.length)} di ${fresh.length}…`);
        const translation = await translateArticles(
          batch,
          settings.model,
          (completed, total) => setStatus(
            `Traduzione in corso: ${Math.min(index + completed, fresh.length)} di ${fresh.length}…`,
          ),
        );
        failed += translation.failed;
        if (translation.translated.length > 0) {
          saveToCache(translation.translated);
          for (const article of translation.translated) translatedById.set(article.id, article);
          publishAvailable();
        }
      }

      if (translatedById.size === 0) {
        throw new Error("Nessuna traduzione valida generata per le notizie AI.");
      }

      // Condivide la rassegna AI con le altre sessioni/IP: al prossimo accesso
      // non sarà necessario riscaricare e ritradurre gli stessi articoli.
      const aiTranslated = selected.flatMap((article) => {
        const translated = translatedById.get(article.id);
        return translated ? [translated] : [];
      });
      try {
        const current = await fetchSharedEdition();
        const otherArticles = current.articles.filter((article) => !AI_FEED_NAMES.has(article.sourceName));
        const merged = [...aiTranslated, ...otherArticles].slice(0, 500);
        await saveSharedEdition(merged, current.selection);
      } catch {
        /* la condivisione è best-effort: non blocca la visualizzazione locale */
      }

      setPhase("ready");
      setStatus("");
      const messages = [
        result.errors?.length
          ? `${result.errors.length} feed non raggiungibili: raccolta parziale.`
          : "",
        failed > 0 ? `${failed} articoli non tradotti.` : "",
      ].filter(Boolean);
      setError(messages.join(" "));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setPhase("error");
      setStatus("");
    }
  }, [settings.model]);

  useEffect(() => {
    if (!preferencesLoaded || firstFetchStarted.current) return;
    firstFetchStarted.current = true;
    let active = true;
    setPhase("loading");

    // Nessun aggiornamento automatico: legge l'edizione condivisa (anche da un altro IP)
    // o la cache locale. Il refresh avviene solo con il bottone "Aggiorna AI".
    void fetchSharedEdition()
      .then(({ articles: shared }) => {
        if (!active) return;
        const sharedAi = selectAiArticles(shared.filter((article) => AI_FEED_NAMES.has(article.sourceName)));
        const cachedAi = selectAiArticles(
          Array.from(loadCache().values()).filter((article) => AI_FEED_NAMES.has(article.sourceName)),
        );
        const available = sharedAi.length > 0 ? sharedAi : cachedAi;
        setArticles(available);
        setPhase(available.length > 0 ? "ready" : "idle");
        setStatus("");
      })
      .catch(() => {
        if (!active) return;
        const cachedAi = selectAiArticles(
          Array.from(loadCache().values()).filter((article) => AI_FEED_NAMES.has(article.sourceName)),
        );
        setArticles(cachedAi);
        setPhase(cachedAi.length > 0 ? "ready" : "idle");
        setStatus("");
      });

    return () => {
      active = false;
    };
  }, [preferencesLoaded]);

  const filteredArticles = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("it");
    return articles.filter((article) => {
      const matchesTopic = topic === "Tutti" || getTopic(article) === topic;
      const matchesSearch = !query || [
        article.titolo_it,
        article.occhiello_it,
        article.riassunto_it,
        article.sourceName,
      ].some((value) => value.toLocaleLowerCase("it").includes(query));
      return matchesTopic && matchesSearch;
    });
  }, [articles, search, topic]);

  return (
    <div className="paper-grain min-h-screen">
      <nav className="no-print sticky top-0 z-30 flex items-center gap-3 overflow-x-auto whitespace-nowrap border-b border-[var(--rule)] bg-[var(--paper-bg)]/95 px-4 py-2 font-sans text-sm backdrop-blur">
        <Link href="/" className="shrink-0 rounded border border-[var(--rule)] px-2.5 py-1 text-xs hover:bg-black/5 dark:hover:bg-white/10">
          Edizione classica
        </Link>
        <Link href="/world" className="shrink-0 rounded border border-[var(--rule)] px-2.5 py-1 text-xs hover:bg-black/5 dark:hover:bg-white/10">
          Vista mondo
        </Link>
        <span className="shrink-0 rounded border border-[var(--ink)] bg-[var(--ink)] px-2.5 py-1 text-xs text-[var(--paper-bg)]">
          AI mondiale
        </span>
        <div className="min-w-3 flex-1" />
        <Link href="/saved" className="shrink-0 text-xs hover:underline">
          Salvati{savedLoading ? "" : ` (${savedIds.size})`}
        </Link>
        <RemoteWritePasswordForm />
        <button
          type="button"
          onClick={() => void refreshAiNews()}
          disabled={phase === "fetching" || phase === "translating" || phase === "loading"}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded border border-[var(--ink)] px-3 py-1.5 text-xs font-semibold uppercase tracking-wider hover:bg-[var(--ink)] hover:text-[var(--paper-bg)] disabled:opacity-50"
        >
          {phase === "fetching" || phase === "translating"
            ? <Loader2 size={13} className="animate-spin" />
            : <RefreshCw size={13} />}
          Aggiorna AI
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
        <header className="relative my-6 overflow-hidden rounded-2xl bg-[#17172f] px-6 py-9 text-white md:px-10 md:py-12">
          <div className="absolute -right-10 -top-20 h-80 w-80 rounded-full border border-fuchsia-200/10" />
          <div className="absolute right-8 top-12 h-44 w-44 rounded-full border border-cyan-100/10" />
          <div className="relative max-w-3xl">
            <p className="mb-3 inline-flex items-center gap-2 font-sans text-[10px] uppercase tracking-[0.25em] text-fuchsia-100/75">
              <Sparkles size={13} /> AI · modelli · app · ricerca
            </p>
            <h1 className="font-display text-4xl font-bold leading-tight md:text-6xl">
              L’intelligenza artificiale, oggi.
            </h1>
            <p className="mt-4 max-w-2xl font-serif text-base leading-relaxed text-white/75 md:text-lg">
              Nuovi modelli, prodotti e applicazioni AI selezionati da fonti internazionali e tradotti in italiano.
            </p>
            <div className="mt-6 flex flex-wrap gap-2 font-sans text-xs">
              <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5">
                {articles.filter((article) => article.category !== "Open source AI").length} / 30 notizie AI
              </span>
              <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5">
                {articles.filter((article) => article.category === "Open source AI").length} / 20 open source
              </span>
              <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5">
                Tradotti con {settings.model}
              </span>
            </div>
          </div>
        </header>

        {(phase === "loading" || phase === "fetching" || phase === "translating") && (
          <div role="status" className="my-5 flex items-center justify-center gap-3 font-sans text-sm">
            <Loader2 size={18} className="animate-spin text-[var(--rule)]" />
            <p>{status || "Preparazione della rassegna AI…"}</p>
          </div>
        )}

        {error && (
          <p role={phase === "error" ? "alert" : "status"} className="my-4 font-sans text-sm text-amber-800 dark:text-amber-300">
            {error}
          </p>
        )}

        {articles.length === 0 && (phase === "error" || phase === "idle") && (
          <div className="my-12 rounded-2xl border border-dashed border-[var(--rule)] px-6 py-12 text-center">
            <Bot size={36} className="mx-auto mb-4 text-[var(--rule)]" />
            <h2 className="font-display text-2xl font-bold">La rassegna AI non è disponibile</h2>
            <p className="mt-2 font-serif text-sm text-[var(--rule)]">
              Usa «Aggiorna AI» per raccogliere e tradurre le notizie di oggi.
            </p>
            <button
              type="button"
              onClick={() => void refreshAiNews()}
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#17172f] px-5 py-2.5 font-sans text-sm font-semibold text-white hover:bg-[#29294b]"
            >
              <RefreshCw size={14} /> Aggiorna AI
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
                  placeholder="Cerca tra le notizie AI…"
                  aria-label="Cerca tra le notizie AI"
                  className="w-full rounded-full border border-[var(--rule)] bg-transparent py-2 pl-9 pr-4 font-sans text-sm"
                />
              </div>
              <select
                value={topic}
                onChange={(event) => setTopic(event.target.value)}
                aria-label="Filtra per argomento AI"
                className="rounded-full border border-[var(--rule)] bg-[var(--paper-bg)] px-4 py-2 font-sans text-xs"
              >
                <option value="Tutti">Tutti gli argomenti</option>
                <option value="Modelli">Modelli</option>
                <option value="App e strumenti">App e strumenti</option>
                <option value="Ricerca e industria">Ricerca e industria</option>
                <option value="Open source">Open source</option>
              </select>
              <span className="font-sans text-xs text-[var(--rule)]">
                {filteredArticles.length} risultati · massimo 50
              </span>
            </div>

            {filteredArticles.length === 0 ? (
              <p className="py-16 text-center font-serif italic text-[var(--rule)]">
                Nessun articolo corrisponde alla ricerca.
              </p>
            ) : (
              <section aria-label="Ultime notizie sull'intelligenza artificiale" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {filteredArticles.map((article, index) => {
                  const articleTopic = getTopic(article);
                  return (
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
                        <div className={`relative overflow-hidden bg-gradient-to-br from-indigo-950 via-violet-900 to-fuchsia-800 ${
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
                              {articleTopic === "Modelli"
                                ? <BrainCircuit size={index === 0 ? 72 : 54} className="text-white/35" />
                                : <Bot size={index === 0 ? 72 : 54} className="text-white/35" />}
                            </div>
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
                          <div className="absolute inset-x-0 bottom-0 p-4 md:p-5">
                            <div className="mb-2 flex flex-wrap items-center gap-2 font-sans text-[9px] uppercase tracking-[0.16em] text-white/80">
                              <span className="rounded-full bg-white/20 px-2 py-1 backdrop-blur">{articleTopic}</span>
                              <span>{formatDate(article.pubDate)}</span>
                              <span>{article.sourceName}</span>
                            </div>
                            <h2 className={`font-display font-bold leading-tight text-white group-hover:underline decoration-1 underline-offset-4 ${
                              index === 0 ? "text-2xl md:text-3xl" : "text-lg"
                            }`}>
                              {article.titolo_it}
                            </h2>
                          </div>
                        </div>
                        <div className="p-4 md:p-5">
                          {article.occhiello_it && (
                            <p className="mb-2 font-serif text-sm italic text-[var(--rule)]">{article.occhiello_it}</p>
                          )}
                          <p className="font-serif text-sm leading-relaxed text-[var(--ink)]/85">
                            {article.riassunto_it}
                          </p>
                        </div>
                      </button>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)]/60 px-4 py-2.5">
                        {article.link ? (
                          <a
                            href={article.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-sans text-[10px] text-[var(--rule)] hover:text-[var(--ink)] hover:underline"
                          >
                            Articolo originale <ExternalLink size={11} />
                          </a>
                        ) : <span />}
                        <SaveArticleButton article={article} />
                        <button
                          type="button"
                          onClick={() => setReadingArticle(article)}
                          className="inline-flex items-center gap-1 rounded-full bg-violet-900/5 px-2.5 py-1.5 font-sans text-[10px] text-violet-900 hover:bg-violet-900/10 dark:bg-violet-300/10 dark:text-violet-200"
                        >
                          Leggi e traduci <ArrowUpRight size={12} />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </section>
            )}
          </>
        )}

        <footer className="mt-14 border-t border-[var(--rule)] py-5 font-sans text-[10px] uppercase tracking-widest text-[var(--rule)]">
          Rassegna AI internazionale · 30 notizie AI + 20 open source · titoli e sintesi tradotti con {settings.model}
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

export default AiNewsContent;
