"use client";

import Link from "next/link";
import { ArrowLeft, ExternalLink, Globe2, Loader2, Newspaper, RefreshCw } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import FullArticleDrawer from "@/components/FullArticleDrawer";
import SaveArticleButton from "@/components/SaveArticleButton";
import { DEFAULT_COUNTRIES, DEFAULT_FEEDS } from "@/data/default-feeds";
import { canonicalCountry, countryFlag, countrySlug, isSelectableCountry } from "@/lib/countries";
import { fetchFeeds, TRANSLATION_BATCH_SIZE, translateArticles } from "@/lib/client-api";
import { DEFAULT_SETTINGS, loadCache, loadFeeds, loadSettings, saveToCache } from "@/lib/storage";
import { fetchSharedEdition, saveSharedEdition } from "@/lib/shared-edition-api";
import type { AppSettings, FeedSource, RawArticle, TranslatedArticle } from "@/lib/types";

type CollectionPhase = "idle" | "fetching" | "translating" | "done" | "error";

function formatArticleDate(pubDate: string | null): string {
  if (!pubDate) return "Data e ora non disponibili";
  const date = new Date(pubDate);
  if (Number.isNaN(date.getTime())) return "Data e ora non disponibili";
  return new Intl.DateTimeFormat("it-IT", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Rome",
  }).format(date);
}

export default function CountryNewsPage() {
  const { country: countryParam } = useParams<{ country: string }>();
  const router = useRouter();
  const [feeds, setFeeds] = useState<FeedSource[]>(DEFAULT_FEEDS);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [articles, setArticles] = useState<TranslatedArticle[]>([]);
  const [readingArticle, setReadingArticle] = useState<TranslatedArticle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [collectionPhase, setCollectionPhase] = useState<CollectionPhase>("idle");
  const [collectionStatus, setCollectionStatus] = useState("");
  const [collectionError, setCollectionError] = useState("");
  const [retryToken, setRetryToken] = useState(0);
  const [configurationLoaded, setConfigurationLoaded] = useState(false);
  const articlesRef = useRef<TranslatedArticle[]>([]);
  const requestedCountriesRef = useRef(new Set<string>());

  useEffect(() => {
    setFeeds(loadFeeds());
    setSettings(loadSettings());
    setConfigurationLoaded(true);
    let active = true;
    void fetchSharedEdition()
      .then(({ articles: edition }) => {
        if (!active) return;
        articlesRef.current = edition;
        setArticles(edition);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "Impossibile caricare le notizie.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const availableCountries = useMemo(
    () => Array.from(new Set([
      ...DEFAULT_COUNTRIES,
      ...feeds.map((feed) => canonicalCountry(feed.country.trim())).filter(isSelectableCountry),
    ])).sort((a, b) => a.localeCompare(b, "it")),
    [feeds],
  );
  const country = availableCountries.find((name) => countrySlug(name) === countryParam);
  const countryForArticle = useCallback((article: TranslatedArticle) => {
    if (article.country?.trim()) return canonicalCountry(article.country.trim());
    return canonicalCountry(feeds.find((feed) => feed.name === article.sourceName)?.country ?? "Internazionale");
  }, [feeds]);
  const countryArticles = useMemo(
    () => country ? articles
      .filter((article) => countryForArticle(article) === country)
      .sort((a, b) => Date.parse(b.pubDate ?? "") - Date.parse(a.pubDate ?? ""))
      : [],
    [articles, country, countryForArticle],
  );
  const countriesWithArticles = useMemo(
    () => new Set(articles.map(countryForArticle)),
    [articles, countryForArticle],
  );

  useEffect(() => {
    setCollectionPhase("idle");
    setCollectionStatus("");
    setCollectionError("");
    if (country) requestedCountriesRef.current.delete(country);
  }, [country]);

  const appendAndSaveArticles = useCallback(async (incoming: TranslatedArticle[]) => {
    const merged = new Map(articlesRef.current.map((article) => [article.id, article]));
    for (const article of incoming) merged.set(article.id, article);
    const combined = Array.from(merged.values()).slice(-500);
    articlesRef.current = combined;
    setArticles(combined);

    const snapshot = await saveSharedEdition(combined);
    articlesRef.current = snapshot.articles;
    setArticles(snapshot.articles);
  }, []);

  const collectCountryNews = useCallback(async (targetCountry: string) => {
    const countryFeeds = feeds
      .filter((feed) => canonicalCountry(feed.country.trim()) === targetCountry)
      .map((feed) => ({ ...feed, enabled: true }));
    if (countryFeeds.length === 0) {
      setCollectionPhase("error");
      setCollectionError(`Non ci sono feed RSS configurati per ${targetCountry}.`);
      return;
    }

    setCollectionPhase("fetching");
    setCollectionStatus(`Ricerca notizie per ${targetCountry}…`);
    setCollectionError("");
    const failures: string[] = [];
    let foundArticles = 0;
    let failedTranslations = 0;
    const knownIds = new Set(articlesRef.current.map((article) => article.id));
    const cache = loadCache();

    setCollectionStatus(`Recupero ${countryFeeds.length} feed per ${targetCountry}…`);
    try {
      const result = await fetchFeeds(countryFeeds);
      failures.push(...(result.errors ?? []));
      foundArticles = result.articles.length;

      const cached: TranslatedArticle[] = [];
      const toTranslate: RawArticle[] = [];
      for (const article of result.articles) {
        if (knownIds.has(article.id)) continue;
        knownIds.add(article.id);
        const cachedArticle = cache.get(article.id);
        if (cachedArticle?.model === settings.model) {
          cached.push({ ...cachedArticle, ...article });
        } else {
          toTranslate.push(article);
        }
      }

      if (cached.length > 0) await appendAndSaveArticles(cached);

      for (let index = 0; index < toTranslate.length; index += TRANSLATION_BATCH_SIZE) {
        const batch = toTranslate.slice(index, index + TRANSLATION_BATCH_SIZE);
        setCollectionPhase("translating");
        setCollectionStatus(
          `Trovate ${foundArticles} notizie · traduco (${Math.min(index + batch.length, toTranslate.length)}/${toTranslate.length})…`,
        );
        try {
          const translation = await translateArticles(
            batch,
            settings.model,
            (completed, total) => setCollectionStatus(
              `Traduzione di ${completed} di ${total} notizie…`,
            ),
          );
          failedTranslations += translation.failed;
          if (translation.translated.length > 0) {
            saveToCache(translation.translated);
            await appendAndSaveArticles(translation.translated);
          }
        } catch (cause) {
          failures.push(
            `${targetCountry}: ${cause instanceof Error ? cause.message : String(cause)}`,
          );
        }
      }
    } catch (cause) {
      failures.push(
        `${targetCountry}: ${cause instanceof Error ? cause.message : String(cause)}`,
      );
    }

    setCollectionStatus("");
    if (failures.length > 0 || failedTranslations > 0) {
      const partialMessage = failures.length > 0
        ? `${failures.length} feed non raggiungibili o non traducibili.`
        : "";
      const translationMessage = failedTranslations > 0
        ? `${failedTranslations} notizie non tradotte.`
        : "";
      setCollectionError([partialMessage, translationMessage].filter(Boolean).join(" "));
      setCollectionPhase("error");
    } else {
      setCollectionPhase("done");
      if (foundArticles === 0) {
        setCollectionError(`Nessuna notizia trovata nei feed attivi per ${targetCountry}.`);
      }
    }
  }, [appendAndSaveArticles, feeds, settings.model]);

  useEffect(() => {
    if (
      loading ||
      !configurationLoaded ||
      !country ||
      countryArticles.length > 0 ||
      requestedCountriesRef.current.has(country)
    ) return;
    requestedCountriesRef.current.add(country);
    void collectCountryNews(country);
  }, [loading, configurationLoaded, country, countryArticles.length, retryToken, collectCountryNews]);

  function retryCollection() {
    if (!country) return;
    requestedCountriesRef.current.delete(country);
    setRetryToken((current) => current + 1);
  }

  function refreshCountryNews() {
    if (!country) return;
    requestedCountriesRef.current.delete(country);
    void collectCountryNews(country);
  }

  return (
    <div className="paper-grain min-h-screen">
      <nav className="no-print sticky top-0 z-30 flex items-center gap-3 overflow-x-auto whitespace-nowrap border-b border-[var(--rule)] bg-[var(--paper-bg)]/95 px-4 py-2 font-sans text-sm backdrop-blur">
        <Link
          href="/world"
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-[var(--ink)] px-2.5 py-1 text-xs font-semibold transition-colors hover:bg-[var(--ink)] hover:text-[var(--paper-bg)]"
        >
          <ArrowLeft size={13} /> Tutti i paesi
        </Link>
        <div className="flex-1" />
        <Link href="/ai" className="shrink-0 text-xs text-[var(--rule)] hover:text-[var(--ink)]">
          AI mondiale
        </Link>
        <Link href="/" className="shrink-0 text-xs text-[var(--rule)] hover:text-[var(--ink)]">
          Edizione classica
        </Link>
        {countryParam && (
          <button
            type="button"
            onClick={refreshCountryNews}
            disabled={collectionPhase === "fetching" || collectionPhase === "translating" || loading}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded border border-[var(--ink)] px-3 py-1.5 text-xs font-semibold uppercase tracking-wider transition-colors hover:bg-[var(--ink)] hover:text-[var(--paper-bg)] disabled:opacity-50"
          >
            {collectionPhase === "fetching" || collectionPhase === "translating"
              ? <Loader2 size={13} className="animate-spin" />
              : <RefreshCw size={13} />}
            <span className="hidden sm:inline">Aggiorna notizie</span>
            <span className="sm:hidden">Aggiorna</span>
          </button>
        )}
      </nav>

      <main className="mx-auto max-w-7xl px-4 py-8 md:px-8">
        {loading ? (
          <p role="status" className="flex items-center justify-center gap-2 py-24 font-sans text-sm">
            <Loader2 size={18} className="animate-spin" /> Caricamento delle notizie…
          </p>
        ) : !country ? (
          <div className="py-24 text-center">
            <Globe2 size={38} className="mx-auto mb-4 text-[var(--rule)]" />
            <h1 className="font-display text-3xl font-bold">Paese non disponibile</h1>
            <p className="mt-2 font-serif text-[var(--rule)]">
              Non esiste una rassegna configurata per questo paese.
            </p>
            <Link href="/world" className="mt-5 inline-block underline font-sans text-sm">
              Torna alla vista mondo
            </Link>
          </div>
        ) : (
          <>
            <header className="relative mb-8 overflow-hidden rounded-2xl bg-[#163d38] px-6 py-9 text-white md:px-10 md:py-12">
              <div className="absolute -right-8 -top-20 h-72 w-72 rounded-full border border-white/10 md:right-16" />
              <div className="relative flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="mb-3 font-sans text-[10px] uppercase tracking-[0.25em] text-emerald-100/75">
                    Rassegna internazionale · {countryArticles.length} notizie
                  </p>
                  <h1 className="font-display text-4xl font-bold leading-tight md:text-6xl">
                    {countryFlag(country)} {country}
                  </h1>
                  <p className="mt-4 max-w-xl font-serif text-base leading-relaxed text-white/75 md:text-lg">
                    Le ultime notizie dai feed di {country}, tradotte in italiano.
                  </p>
                </div>
                <select
                  value={country}
                  onChange={(event) => router.push(`/world/${countrySlug(event.target.value)}`)}
                  aria-label="Seleziona un paese"
                  className="rounded-full border border-white/30 bg-[#163d38] px-4 py-2 font-sans text-sm text-white"
                >
                  {availableCountries.map((option) => (
                    <option
                      key={option}
                      value={option}
                      className={countriesWithArticles.has(option) ? "text-emerald-700" : "text-[var(--rule)]"}
                      style={countriesWithArticles.has(option) ? { color: "#047857" } : undefined}
                    >
                      {countryFlag(option)} {option}{countriesWithArticles.has(option) ? " · con notizie" : ""}
                    </option>
                  ))}
                </select>
              </div>
            </header>

            {error && <p role="alert" className="mb-5 font-sans text-sm text-red-700 dark:text-red-300">{error}</p>}
            {collectionError && (
              <p role={collectionPhase === "error" ? "alert" : "status"} className="mb-5 font-sans text-sm text-amber-800 dark:text-amber-300">
                {collectionError}
              </p>
            )}

            {countryArticles.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--rule)] px-6 py-14 text-center">
                {collectionPhase === "fetching" || collectionPhase === "translating" ? (
                  <>
                    <Loader2 size={32} className="mx-auto mb-4 animate-spin text-[var(--rule)]" />
                    <h2 className="font-display text-2xl font-bold">Sto cercando notizie da {country}</h2>
                    <p role="status" className="mt-2 font-serif text-[var(--rule)]">
                      {collectionStatus} Le notizie tradotte appariranno qui man mano che sono pronte.
                    </p>
                  </>
                ) : (
                  <>
                    <Newspaper size={34} className="mx-auto mb-4 text-[var(--rule)]" />
                    <h2 className="font-display text-2xl font-bold">
                      {collectionPhase === "done"
                        ? `Nessuna notizia disponibile per ${country}`
                        : `Notizie da ${country} non disponibili`}
                    </h2>
                    <p className="mx-auto mt-2 max-w-lg font-serif text-[var(--rule)]">
                      Puoi riprovare il recupero dei feed oppure tornare alla vista mondo.
                    </p>
                    <div className="mt-5 flex flex-wrap justify-center gap-3">
                      <button
                        type="button"
                        onClick={retryCollection}
                        className="inline-flex items-center gap-2 rounded-full bg-[#163d38] px-5 py-2.5 font-sans text-sm font-semibold text-white hover:bg-[#20564e]"
                      >
                        <Newspaper size={14} /> Riprova
                      </button>
                      <Link
                        href="/world"
                        className="inline-flex items-center gap-2 rounded-full border border-[var(--rule)] px-5 py-2.5 font-sans text-sm hover:bg-black/5 dark:hover:bg-white/10"
                      >
                        <ArrowLeft size={14} /> Vai alla vista mondo
                      </Link>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <section aria-label={`Notizie da ${country}`} className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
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
                          <p className="mb-2 font-sans text-[9px] uppercase tracking-[0.16em] text-white/80">
                            {article.category} · {article.sourceName}
                          </p>
                          {(() => {
                            const publishedAt = formatArticleDate(article.pubDate);
                            const dateTime = article.pubDate && !Number.isNaN(new Date(article.pubDate).getTime())
                              ? new Date(article.pubDate).toISOString()
                              : undefined;
                            return dateTime ? (
                              <time
                                dateTime={dateTime}
                                className="mb-2 block font-sans text-[9px] uppercase tracking-[0.16em] text-white/70"
                              >
                                {publishedAt}
                              </time>
                            ) : (
                              <span className="mb-2 block font-sans text-[9px] uppercase tracking-[0.16em] text-white/70">
                                {publishedAt}
                              </span>
                            );
                          })()}
                          <h2 className="font-display text-xl font-bold leading-tight text-white group-hover:underline md:text-2xl">
                            {article.titolo_it}
                          </h2>
                        </div>
                      </div>
                      <div className="p-4 md:p-5">
                        {article.occhiello_it && (
                          <p className="mb-2 font-serif text-sm italic text-[var(--rule)]">{article.occhiello_it}</p>
                        )}
                        <p className="font-serif text-sm leading-relaxed text-[var(--ink)]/85">{article.riassunto_it}</p>
                      </div>
                    </button>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)]/60 px-4 py-2.5">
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
                        className="rounded-full bg-emerald-900/5 px-2.5 py-1.5 font-sans text-[10px] text-emerald-900 hover:bg-emerald-900/10 dark:bg-emerald-300/10 dark:text-emerald-200"
                      >
                        Traduci intero →
                      </button>
                    </div>
                  </article>
                ))}
              </section>
            )}
          </>
        )}
      </main>

      <FullArticleDrawer
        article={readingArticle}
        model={settings.model}
        onClose={() => setReadingArticle(null)}
      />
    </div>
  );
}
