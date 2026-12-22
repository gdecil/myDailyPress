import { ADDITIONAL_DEFAULT_FEEDS, DEFAULT_FEEDS } from "@/data/default-feeds";
import { normalizePublicationDate } from "./article-date";
import type { AppSettings, FeedSource, TranslatedArticle } from "./types";

const KEYS = {
  feeds: "mdp.feeds.v1",
  feedDefaultsVersion: "mdp.feed-defaults-version",
  settings: "mdp.settings.v1",
  cache: "mdp.cache.v1", // Map<id, TranslatedArticle>
} as const;

const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 ore

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function isFeedSource(value: unknown): value is FeedSource {
  if (!value || typeof value !== "object") return false;
  const feed = value as Record<string, unknown>;
  return (
    typeof feed.name === "string" &&
    typeof feed.url === "string" &&
    typeof feed.country === "string" &&
    typeof feed.language === "string" &&
    typeof feed.category === "string" &&
    typeof feed.fullTextFriendly === "boolean" &&
    (feed.enabled === undefined || typeof feed.enabled === "boolean")
  );
}

/* ---------------- Fonti ---------------- */

export function loadFeeds(): FeedSource[] {
  if (typeof window === "undefined") return DEFAULT_FEEDS;
  const storedRaw = localStorage.getItem(KEYS.feeds);
  if (!storedRaw) {
    localStorage.setItem(KEYS.feedDefaultsVersion, "5");
    return DEFAULT_FEEDS;
  }
  const stored = safeParse<unknown>(storedRaw, DEFAULT_FEEDS);
  if (!Array.isArray(stored)) return DEFAULT_FEEDS;
  let feeds = stored.filter(isFeedSource);
  if (feeds.length === 0) return DEFAULT_FEEDS;
  if (localStorage.getItem(KEYS.feedDefaultsVersion) !== "5") {
    const existingUrls = new Set(feeds.map((feed) => feed.url));
    feeds = [
      ...feeds,
      ...ADDITIONAL_DEFAULT_FEEDS.filter((feed) => !existingUrls.has(feed.url)),
    ];
    saveFeeds(feeds);
    localStorage.setItem(KEYS.feedDefaultsVersion, "5");
  }
  // Garantisce il flag enabled anche su fonti salvate da versioni precedenti
  return feeds.map((f) => ({ ...f, enabled: f.enabled ?? true }));
}

export function saveFeeds(feeds: FeedSource[]) {
  localStorage.setItem(KEYS.feeds, JSON.stringify(feeds));
}

/* ---------------- Impostazioni ---------------- */

export const DEFAULT_SETTINGS: AppSettings = {
  paperName: "MyDailyPress",
  model: "hf.co/Riyan200324200324/translategemma-12b-it-GGUF:Q6_K",
  darkMode: false,
  rankingMode: "date",
  interests: [],
  embeddingModel: "qwen3-embedding:latest",
};

export const FALLBACK_MODEL = "qwen3:14b";
export const DEFAULT_EMBEDDING_MODEL = "qwen3-embedding:latest";
export const DEFAULT_DEDUP_THRESHOLD = 0.65;

export function loadSettings(): AppSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  const saved = safeParse<Partial<AppSettings>>(localStorage.getItem(KEYS.settings), {});
  let s: AppSettings = {
    paperName: typeof saved.paperName === "string" ? saved.paperName.slice(0, 100) : DEFAULT_SETTINGS.paperName,
    model:
      typeof saved.model === "string" && saved.model.trim()
        ? saved.model.trim().slice(0, 128)
        : DEFAULT_SETTINGS.model,
    darkMode: typeof saved.darkMode === "boolean" ? saved.darkMode : DEFAULT_SETTINGS.darkMode,
    rankingMode:
      saved.rankingMode === "relevance" ? "relevance" : "date",
    interests: Array.isArray(saved.interests)
      ? saved.interests.filter((value): value is string => typeof value === "string").map((value) => value.slice(0, 80)).slice(0, 20)
      : [],
    embeddingModel:
      typeof saved.embeddingModel === "string" && saved.embeddingModel.trim()
        ? saved.embeddingModel.trim().slice(0, 128)
        : DEFAULT_SETTINGS.embeddingModel,
    dedupThreshold:
      typeof saved.dedupThreshold === "number" && Number.isFinite(saved.dedupThreshold)
        ? Math.max(0.5, Math.min(0.95, saved.dedupThreshold))
        : DEFAULT_DEDUP_THRESHOLD,
    weights: saved.weights && typeof saved.weights === "object" ? { ...saved.weights } : undefined,
  };
  const PREVIOUS_DEFAULT_MODELS = [
    "smtek/Qwen4-35B-A3B:IQ4_XS",
    "mgraffam/qwen3.8-35B-A3B-empero:latest",
    "qwen3:14b",
  ];
  if (PREVIOUS_DEFAULT_MODELS.includes(s.model)) {
    s = { ...s, model: DEFAULT_SETTINGS.model };
    saveSettings(s);
  }
  return s;
}

export function saveSettings(s: AppSettings) {
  localStorage.setItem(KEYS.settings, JSON.stringify(s));
}

/* ---------------- Cache traduzioni ---------------- */

type CacheEntry = TranslatedArticle & { cachedAt: number };

export function loadCache(): Map<string, TranslatedArticle> {
  const map = new Map<string, TranslatedArticle>();
  if (typeof window === "undefined") return map;
  const parsed = safeParse<unknown>(localStorage.getItem(KEYS.cache), {});
  const raw = parsed && typeof parsed === "object" && !Array.isArray(parsed)
    ? parsed as Record<string, CacheEntry>
    : {};
  const now = Date.now();
  for (const [id, entry] of Object.entries(raw)) {
    if (
      entry &&
      typeof entry.cachedAt === "number" &&
      entry.cachedAt <= now &&
      now - entry.cachedAt < CACHE_TTL_MS &&
      typeof entry.id === "string" &&
      typeof entry.model === "string" &&
      typeof entry.titolo_it === "string" &&
      typeof entry.riassunto_it === "string"
    ) {
      const { cachedAt: _cachedAt, ...article } = entry;
      map.set(id, {
        ...article,
        pubDate: normalizePublicationDate(article.pubDate, new Date(entry.cachedAt)),
      });
    }
  }
  return map;
}

export function saveToCache(articles: TranslatedArticle[]) {
  const raw = safeParse<Record<string, CacheEntry>>(localStorage.getItem(KEYS.cache), {});
  const now = Date.now();
  for (const a of articles) {
    raw[a.id] = { ...a, cachedAt: now };
  }
  // Limite di sicurezza: tiene le ultime ~400 traduzioni
  const entries = Object.values(raw).sort((x, y) => y.cachedAt - x.cachedAt).slice(0, 400);
  const trimmed: Record<string, CacheEntry> = {};
  for (const e of entries) trimmed[e.id] = e;
  try {
    localStorage.setItem(KEYS.cache, JSON.stringify(trimmed));
  } catch {
    // quota superata: svuota e riprova con l'ultimo lotto
    localStorage.removeItem(KEYS.cache);
    const minimal: Record<string, CacheEntry> = {};
    for (const a of articles.slice(-400)) minimal[a.id] = { ...a, cachedAt: now };
    try {
      localStorage.setItem(KEYS.cache, JSON.stringify(minimal));
    } catch {
      /* ignora */
    }
  }
}

/** Hash stabile e breve per id articolo (FNV-1a su url+title). */
export function articleId(url: string, title: string): string {
  const s = `${url}|${title}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}
