import { limitArticlesPerCategory } from "./article-selection";
import type {
  FeedSource,
  RankingMeta,
  RankingMode,
  RankingWeights,
  RawArticle,
  ScoreParts,
} from "@/lib/types";

/**
 * Selezione editoriale opzionale: dedup per titolo simile, punteggio di rilevanza
 * e bilanciamento per fonte. Funzioni pure (nessun I/O), così da poter essere
 * testate e chiamate sia lato client sia dalle API route.
 */

export const DEFAULT_WEIGHTS: RankingWeights = {
  freshness: 0.35,
  topic: 0.25,
  corroboration: 0.15,
  source: 0.1,
  richness: 0.1,
  locality: 0.05,
};

export const DEFAULT_MAX_PER_SOURCE = 6;
export const DEFAULT_MAX_PER_CATEGORY = 50;
export const DEDUP_WINDOW_MS = 48 * 60 * 60 * 1000;
export const DEDUP_JACCARD = 0.65;
export const DEDUP_CONTAINMENT = 0.8;
export const FRESHNESS_HALF_LIFE_HOURS = 24;

export type Ranked<T extends RawArticle = RawArticle> = T & RankingMeta & {
  score: number;
  scoreParts: ScoreParts;
  duplicateCount: number;
};

export interface DuplicateInfo {
  id: string;
  title: string;
  representativeId: string;
  jaccard: number;
  containment: number;
  reason: string;
}

export interface SelectionContext {
  mode?: RankingMode;
  category?: string;
  country?: string;
  interests?: string[];
  feeds?: FeedSource[];
  weights?: Partial<RankingWeights>;
  maxPerCategory?: number;
  maxPerSource?: number;
  now?: number;
}

const STOPWORDS = new Set([
  // italiano
  "il", "lo", "la", "i", "gli", "le", "un", "uno", "una", "di", "da", "del", "della", "dei", "delle",
  "al", "alla", "ai", "alle", "col", "con", "sul", "sulla", "sui", "sulle", "per", "tra", "fra",
  "che", "chi", "cosa", "come", "dove", "quando", "perche", "anche", "non", "piu", "molto", "sono",
  "sono", "sta", "stan", "stato", "stata", "stati", "state", "ha", "hanno", "sar", "sara", "sarebbe",
  "nel", "nella", "nei", "nelle", "e", "ed", "o", "la", "su", "per", "ma", "se", "dal", "dalla",
  // inglese
  "the", "and", "for", "with", "from", "that", "this", "have", "has", "had", "are", "was", "were",
  "will", "would", "its", "his", "her", "their", "into", "about", "after", "before", "over", "under",
  "new", "news", "says", "said", "say", "on", "in", "at", "to", "of", "a", "an", "by", "as", "is", "be",
]);

function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value));
}

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Rimuove suffissi di fonte tipo "Titolo - Reuters" o "Titolo | ANSA". */
function titleWithoutSourceSuffix(title: string): string {
  return title.replace(/\s+[-|–—]\s+[^-|–—]{1,40}$/u, "").trim();
}

export function tokenize(value: string): string[] {
  return Array.from(
    new Set(
      normalizeText(value)
        .split(" ")
        .filter((token) => token.length >= 3 && !STOPWORDS.has(token)),
    ),
  ).sort();
}

export function titleTokens(article: RawArticle): string[] {
  return tokenize(titleWithoutSourceSuffix(article.title));
}

function jaccard(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setB = new Set(b);
  const shared = a.filter((token) => setB.has(token)).length;
  return shared / (a.length + b.length - shared);
}

function containment(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setB = new Set(b);
  const shared = a.filter((token) => setB.has(token)).length;
  return shared / Math.min(a.length, b.length);
}

function publishedAt(article: RawArticle): number | null {
  const value = Date.parse(article.pubDate ?? "");
  return Number.isFinite(value) ? value : null;
}

function isWithinWindow(a: RawArticle, b: RawArticle, windowMs: number): boolean {
  const timeA = publishedAt(a);
  const timeB = publishedAt(b);
  if (timeA === null || timeB === null) return true;
  return Math.abs(timeA - timeB) <= windowMs;
}

function sourceWeight(article: RawArticle, feeds?: FeedSource[]): number {
  const feed = feeds?.find((item) => item.name === article.sourceName);
  const weight = typeof feed?.weight === "number" && Number.isFinite(feed.weight)
    ? feed.weight
    : 1;
  return clamp(0.75 + (weight - 1) * 0.15);
}

/** Unisce titoli quasi identici, tenendo il più recente come rappresentante. */
export function dedupArticles<T extends RawArticle>(
  articles: T[],
  options: {
    windowMs?: number;
    jaccard?: number;
    containment?: number;
    feeds?: FeedSource[];
  } = {},
): { kept: T[]; duplicates: DuplicateInfo[]; groups: Map<string, string[]> } {
  const windowMs = options.windowMs ?? DEDUP_WINDOW_MS;
  const jaccardLimit = options.jaccard ?? DEDUP_JACCARD;
  const containmentLimit = options.containment ?? DEDUP_CONTAINMENT;
  const kept: T[] = [];
  const duplicates: DuplicateInfo[] = [];
  const groups = new Map<string, string[]>();
  const representativeByArticle = new Map<string, string>();

  const betterRepresentative = (candidate: T, current: T): boolean => {
    const candidateDate = publishedAt(candidate) ?? 0;
    const currentDate = publishedAt(current) ?? 0;
    if (candidateDate !== currentDate) return candidateDate > currentDate;
    if (candidate.description.length !== current.description.length) {
      return candidate.description.length > current.description.length;
    }
    return sourceWeight(candidate, options.feeds) > sourceWeight(current, options.feeds);
  };

  for (const article of articles) {
    const tokens = titleTokens(article);
    if (tokens.length < 3) {
      kept.push(article);
      groups.set(article.id, [article.id]);
      representativeByArticle.set(article.id, article.id);
      continue;
    }

    let representative: T | undefined;
    let bestScore = 0;
    let bestContainment = 0;
    for (const candidate of kept) {
      const candidateTokens = titleTokens(candidate);
      if (candidateTokens.length < 3 || !isWithinWindow(article, candidate, windowMs)) continue;
      const j = jaccard(tokens, candidateTokens);
      const c = containment(tokens, candidateTokens);
      if (j >= jaccardLimit || c >= containmentLimit) {
        const strength = Math.max(j, c);
        if (strength > bestScore) {
          bestScore = strength;
          bestContainment = c;
          representative = candidate;
        }
      }
    }

    if (!representative) {
      kept.push(article);
      groups.set(article.id, [article.id]);
      representativeByArticle.set(article.id, article.id);
      continue;
    }

    const groupId = representativeByArticle.get(representative.id) ?? representative.id;
    if (betterRepresentative(article, representative)) {
      const oldId = representative.id;
      const oldTitle = titleWithoutSourceSuffix(representative.title);
      kept[kept.indexOf(representative)] = article;
      const members = (groups.get(groupId) ?? []).filter((id) => id !== oldId);
      members.push(oldId);
      members.push(article.id);
      groups.set(article.id, Array.from(new Set(members)));
      groups.delete(groupId);
      for (const id of members) representativeByArticle.set(id, article.id);
      duplicates.push({
        id: oldId,
        title: oldTitle,
        representativeId: article.id,
        jaccard: bestScore,
        containment: bestContainment,
        reason: "rappresentante sostituito dal titolo più recente",
      });
    } else {
      groups.get(groupId)?.push(article.id);
      representativeByArticle.set(article.id, groupId);
      duplicates.push({
        id: article.id,
        title: titleWithoutSourceSuffix(article.title),
        representativeId: groupId,
        jaccard: bestScore,
        containment: bestContainment,
        reason: "titolo simile nella finestra di 48h",
      });
    }
  }

  return { kept, duplicates, groups };
}

function mergedWeights(weights?: Partial<RankingWeights>): RankingWeights {
  return { ...DEFAULT_WEIGHTS, ...(weights ?? {}) };
}

function interestTokens(context: SelectionContext): string[] {
  const parts = [
    ...(context.interests ?? []),
    context.category ?? "",
    context.country ?? "",
  ];
  return tokenize(parts.join(" "));
}

function freshnessScore(article: RawArticle, now: number): number {
  const published = publishedAt(article);
  if (published === null) return 0.3;
  const ageHours = Math.max(0, (now - published) / (60 * 60 * 1000));
  return clamp(Math.pow(0.5, ageHours / FRESHNESS_HALF_LIFE_HOURS));
}

function topicScore(article: RawArticle, interests: string[]): number {
  if (interests.length === 0) return 0.3;
  const tokens = tokenize(`${article.title}. ${article.description}`);
  if (tokens.length === 0) return 0;
  const interestSet = new Set(interests);
  const matches = tokens.filter((token) => interestSet.has(token)).length;
  return clamp(matches / Math.max(2, Math.min(interestSet.size, 6)));
}

function richnessScore(article: RawArticle): number {
  return clamp(
    (article.imageUrl ? 0.35 : 0) +
      (article.description.length >= 80 ? 0.35 : 0) +
      (article.fullTextFriendly ? 0.3 : 0),
  );
}

function localityScore(article: RawArticle, country?: string): number {
  if (!country) return 0.5;
  const wanted = normalizeText(country);
  const actual = normalizeText(article.country ?? "");
  if (!actual) return 0.5;
  return actual === wanted ? 1 : 0.15;
}

export function scoreArticle<T extends RawArticle>(
  article: T,
  context: SelectionContext,
  duplicateCount = 0,
): Ranked<T> {
  const weights = mergedWeights(context.weights);
  const parts: ScoreParts = {
    freshness: freshnessScore(article, context.now ?? Date.now()),
    topic: topicScore(article, interestTokens(context)),
    corroboration: clamp(duplicateCount / 3),
    source: sourceWeight(article, context.feeds),
    richness: richnessScore(article),
    locality: localityScore(article, context.country),
  };
  const totalWeight = Object.values(weights).reduce((sum, value) => sum + value, 0) || 1;
  const score = clamp(
    Object.entries(parts).reduce((sum, [key, value]) => sum + value * (weights[key as keyof RankingWeights] ?? 0), 0) /
      totalWeight,
  );
  return { ...article, score, scoreParts: parts, duplicateCount };
}

export function scoreArticles<T extends RawArticle>(
  articles: T[],
  context: SelectionContext,
  groups?: Map<string, string[]>,
): Ranked<T>[] {
  const countByRepresentative = new Map<string, number>();
  for (const members of groups?.values() ?? []) {
    if (members.length > 1) countByRepresentative.set(members[0], members.length - 1);
  }
  return articles.map((article) =>
    scoreArticle(article, context, countByRepresentative.get(article.id) ?? 0),
  );
}

function compareRanked(a: Ranked, b: Ranked): number {
  if (a.score !== b.score) return b.score - a.score;
  return publishedAt(b) ?? 0 - (publishedAt(a) ?? 0);
}

/** Cap morbido per fonte nei primi articoli di ogni categoria. */
export function balanceBySource<T extends Ranked>(
  articles: T[],
  context: SelectionContext,
): T[] {
  const cap = Math.max(1, context.maxPerSource ?? DEFAULT_MAX_PER_SOURCE);
  const limit = Math.max(1, context.maxPerCategory ?? DEFAULT_MAX_PER_CATEGORY);
  const counts = new Map<string, number>();
  const selected: T[] = [];
  for (const article of articles) {
    if (selected.length >= limit) break;
    const count = counts.get(article.sourceName) ?? 0;
    const configuredCap = context.feeds?.find((feed) => feed.name === article.sourceName)?.maxPerEdition;
    const sourceCap = typeof configuredCap === "number" && Number.isFinite(configuredCap)
      ? configuredCap
      : cap;
    if (count >= Math.max(1, sourceCap)) continue;
    counts.set(article.sourceName, count + 1);
    selected.push(article);
  }
  return selected;
}

/** Riordina e ribilancia dopo aver aggiornato i punteggi con gli embeddings. */
export function rerankRanked<T extends Ranked>(articles: T[], context: SelectionContext): T[] {
  const byCategory = new Map<string, T[]>();
  for (const article of [...articles].sort(compareRanked)) {
    const key = article.category.trim().toLowerCase();
    const list = byCategory.get(key) ?? [];
    list.push(article);
    byCategory.set(key, list);
  }
  return Array.from(byCategory.values())
    .flatMap((list) => balanceBySource(list, context))
    .sort(compareRanked);
}

export interface SelectionResult<T extends RawArticle> {
  articles: Ranked<T>[];
  duplicates: DuplicateInfo[];
  groups: Map<string, string[]>;
}

/**
 * In modalità "date" conserva esattamente il comportamento precedente:
 * ordinamento per data e limite per categoria, senza dedup né punteggi reali.
 */
export function selectArticlesDetailed<T extends RawArticle>(
  articles: T[],
  context: SelectionContext = {},
): SelectionResult<T> {
  const items = limitArticlesPerCategory(articles);
  if ((context.mode ?? "date") !== "relevance") {
    return {
      articles: items.map((article) => ({
        ...article,
        score: 0,
        scoreParts: { ...DEFAULT_WEIGHTS },
        duplicateCount: 0,
      })),
      duplicates: [],
      groups: new Map(items.map((article) => [article.id, [article.id]])),
    };
  }

  const { kept, groups, duplicates } = dedupArticles(items, {
    windowMs: DEDUP_WINDOW_MS,
    jaccard: context.maxPerCategory ? DEDUP_JACCARD : DEDUP_JACCARD,
    containment: DEDUP_CONTAINMENT,
    feeds: context.feeds,
  });
  return {
    articles: rerankRanked(scoreArticles(kept, context, groups), context),
    duplicates,
    groups,
  };
}

export function selectArticles<T extends RawArticle>(
  articles: T[],
  context: SelectionContext = {},
): Ranked<T>[] {
  return selectArticlesDetailed(articles, context).articles;
}

/** Testo usato per gli embeddings: titolo + descrizione, troncato. */
export function embeddingText(article: RawArticle): string {
  return `${article.title}. ${article.description}`.replace(/\s+/g, " ").trim().slice(0, 600);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const length = Math.min(a.length, b.length);
  if (length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return clamp(dot / (Math.sqrt(normA) * Math.sqrt(normB)));
}

/**
 * Sostituisce il componente "topic" con il coseno degli embeddings,
 * ricalcolando il punteggio e riordinando. Nessun I/O: i vettori sono passati dal chiamante.
 */
export function applyEmbeddings<T extends Ranked>(
  articles: T[],
  interestVector: number[],
  vectors: Map<string, number[]>,
  context: SelectionContext,
): T[] {
  const topicWeight = mergedWeights(context.weights).topic;
  const updated = articles.map((article) => {
    const vector = vectors.get(article.id);
    if (!vector) return article;
    const similarity = cosineSimilarity(interestVector, vector);
    const scoreParts: ScoreParts = { ...article.scoreParts, topicEmbedding: similarity };
    const score = clamp(article.score - topicWeight * article.scoreParts.topic + topicWeight * similarity);
    return { ...article, score, scoreParts };
  });
  return rerankRanked(updated, context);
}

/** Aggiunge i metadati di ranking a un articolo tradotto senza mutare l'originale. */
export function withRanking<T extends RawArticle>(
  article: T,
  ranked: Ranked<T> | undefined,
): T & RankingMeta {
  if (!ranked) return article;
  return {
    ...article,
    score: ranked.score,
    scoreParts: ranked.scoreParts,
    duplicateCount: ranked.duplicateCount,
    representativeId: ranked.representativeId,
  };
}
