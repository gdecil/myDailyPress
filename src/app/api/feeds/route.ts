import { NextRequest, NextResponse } from "next/server";
import RssParser, { type Item } from "rss-parser";
import { normalizePublicationDate } from "@/lib/article-date";
import { articleId } from "@/lib/storage";
import { appendRunLog, errorReason } from "@/lib/run-log";
import { fetchPublicText } from "@/lib/safe-http";
import type { FeedSource, RawArticle } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const parser = new RssParser();
const MAX_ITEMS_PER_FEED = 40;

function repairTextEncoding(value: string): string {
  if (!/[ÃÂâ]/.test(value)) return value;
  const repaired = Buffer.from(value, "latin1").toString("utf8");
  return repaired !== value && !repaired.includes("\uFFFD") ? repaired : value;
}

function firstImage(item: Item): string | null {
  // SAFETY: rss-parser espone i tag RSS non standard (media:content, content:encoded)
  // via indici a stringa sull'oggetto Item; il cast è l'unico modo tipizzato possibile.
  const anyItem = item as unknown as Record<string, unknown>;
  const enc = anyItem.enclosure as { url?: string; type?: string } | undefined;
  if (enc?.url && /image|jpeg|png|webp/i.test(enc.type || "image")) {
    return enc.url;
  }

  const media =
    (anyItem["media:content"] as unknown[]) ??
    (anyItem["media:thumbnail"] as unknown[]) ??
    undefined;
  if (Array.isArray(media) && media.length > 0) {
    const first = media[0] as { $?: { url?: string; type?: string } };
    if (first?.$?.url) return first.$.url;
  }
  const encoded = anyItem["content:encoded"];
  if (typeof encoded === "string") {
    const m = encoded.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (m) return m[1];
  }
  return null;
}

function safeArticleLink(value: string): string {
  if (value.length > 2048) return "";
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

function itemTimestamp(item: Item): number {
  for (const value of [item.isoDate, item.pubDate]) {
    if (typeof value !== "string") continue;
    const timestamp = Date.parse(value);
    if (Number.isFinite(timestamp)) return timestamp;
  }
  return 0;
}

async function fetchFeed(feed: FeedSource): Promise<RawArticle[]> {
  const { text } = await fetchPublicText(feed.url, {
    maxBytes: 2_000_000,
    signal: AbortSignal.timeout(20000),
    headers: {
      Accept: "application/rss+xml, application/xml, text/xml, */*",
      "Accept-Language": "en-US,en;q=0.9,it;q=0.8",
    },
  });
  const parsed = await parser.parseString(repairTextEncoding(text));
  const fetchedAt = new Date();
  const newestFirst = [...parsed.items].sort((a, b) => {
    return itemTimestamp(b) - itemTimestamp(a);
  });
  return newestFirst.slice(0, MAX_ITEMS_PER_FEED).map((item: Item) => {
    const link = safeArticleLink(item.link ?? "");
    const publicationDate = [item.isoDate, item.pubDate].find(
      (value) => typeof value === "string" && Number.isFinite(Date.parse(value)),
    );
    return {
      id: articleId(link, item.title ?? ""),
      title: repairTextEncoding((item.title ?? "").trim()).slice(0, 300),
      link,
      description: repairTextEncoding(
        (item.contentSnippet ?? item.content ?? "").replace(/<[^>]+>/g, " "),
      ).slice(0, 600),
      pubDate: normalizePublicationDate(publicationDate, fetchedAt),
      imageUrl: safeArticleLink(firstImage(item) ?? "") || null,
      sourceName: feed.name,
      country: feed.country,
      category: feed.category,
      language: feed.language,
      fullTextFriendly: feed.fullTextFriendly,
    };
  });
}

/**
 * POST /api/feeds
 * Body: { feeds: FeedSource[] }
 * Ritorna: { articles: RawArticle[], errors: string[] }
 * Il fetch server-side evita i blocchi CORS del browser.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { feeds?: FeedSource[] } | null;
  if (!body || !Array.isArray(body.feeds) || body.feeds.length === 0) {
    return NextResponse.json({ error: "Nessuna fonte fornita." }, { status: 400 });
  }
  if (body.feeds.length > 30) {
    return NextResponse.json({ error: "È possibile aggiornare al massimo 30 fonti per richiesta." }, { status: 400 });
  }
  if (
    body.feeds.some(
      (feed) =>
        !feed ||
        typeof feed.name !== "string" ||
        feed.name.length > 200 ||
        typeof feed.country !== "string" ||
        feed.country.length > 100 ||
        typeof feed.url !== "string" ||
        feed.url.length > 2048 ||
        typeof feed.category !== "string" ||
        feed.category.length > 50 ||
        typeof feed.language !== "string" ||
        feed.language.length > 20 ||
        typeof feed.fullTextFriendly !== "boolean" ||
        (feed.enabled !== undefined && typeof feed.enabled !== "boolean"),
    )
  ) {
    return NextResponse.json({ error: "Formato delle fonti non valido." }, { status: 400 });
  }

  const enabled = body.feeds.filter((f) => f.enabled !== false);
  const articles: RawArticle[] = [];
  const errors: string[] = [];
  for (let i = 0; i < enabled.length; i += 5) {
    const batch = enabled.slice(i, i + 5);
    const results = await Promise.allSettled(batch.map(fetchFeed));
    for (let j = 0; j < results.length; j++) {
      const result = results[j];
      if (result.status === "fulfilled") articles.push(...result.value);
      else {
        const reason = errorReason(result.reason);
        errors.push(`${batch[j].name}: ${reason}`);
        void appendRunLog("feeds", `Fonte non raggiungibile: ${batch[j].name}`, {
          url: batch[j].url,
          error: reason,
        });
      }
    }
  }

  // Dedup per id (url+title)
  const seen = new Set<string>();
  const unique = articles.filter((a) => (seen.has(a.id) ? false : seen.add(a.id)));

  return NextResponse.json({ articles: unique, errors });
}
