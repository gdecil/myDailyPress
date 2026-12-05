import { NextRequest, NextResponse } from "next/server";
import { normalizePublicationDate } from "@/lib/article-date";
import { getSavedArticlesDatabase } from "@/lib/saved-articles-db";
import type { SavedArticle, TranslatedArticle } from "@/lib/types";

export const runtime = "nodejs";

function isTranslatedArticle(value: unknown): value is TranslatedArticle {
  if (!value || typeof value !== "object") return false;
  const article = value as Record<string, unknown>;
  const boundedString = (key: string, maxLength: number) =>
    typeof article[key] === "string" &&
    (article[key] as string).length <= maxLength;
  const optionalText = (key: string, maxLength: number) =>
    article[key] === null ||
    (typeof article[key] === "string" && (article[key] as string).length <= maxLength);
  const linkIsValid =
    typeof article.link === "string" &&
    article.link.length <= 2048 &&
    (() => {
      if (!article.link) return true;
      try {
        const url = new URL(article.link);
        return url.protocol === "http:" || url.protocol === "https:";
      } catch {
        return false;
      }
    })();

  return (
    boundedString("id", 128) &&
    article.id !== "" &&
    boundedString("title", 300) &&
    linkIsValid &&
    boundedString("description", 1000) &&
    optionalText("pubDate", 100) &&
    optionalText("imageUrl", 2048) &&
    boundedString("sourceName", 200) &&
    boundedString("category", 50) &&
    boundedString("language", 20) &&
    typeof article.fullTextFriendly === "boolean" &&
    boundedString("titolo_it", 300) &&
    boundedString("occhiello_it", 500) &&
    boundedString("riassunto_it", 5000) &&
    boundedString("model", 128)
  );
}

export async function GET() {
  const rows = getSavedArticlesDatabase()
    .prepare("SELECT article_json, saved_at FROM saved_articles ORDER BY saved_at DESC")
    .all() as Array<{ article_json: string; saved_at: string }>;
  const articles: SavedArticle[] = rows.map((row) => {
    const article = JSON.parse(row.article_json) as TranslatedArticle;
    return {
      article: {
        ...article,
        pubDate: normalizePublicationDate(article.pubDate, new Date(row.saved_at)),
      },
      savedAt: row.saved_at,
    };
  });
  return NextResponse.json({ articles }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { article?: unknown } | null;
  if (!body || !isTranslatedArticle(body.article)) {
    return NextResponse.json({ error: "Articolo non valido." }, { status: 400 });
  }

  const savedAt = new Date().toISOString();
  const article: TranslatedArticle = {
    ...body.article,
    pubDate: normalizePublicationDate(body.article.pubDate, new Date(savedAt)),
  };
  getSavedArticlesDatabase()
    .prepare(
      `INSERT INTO saved_articles (id, article_json, saved_at)
       VALUES (?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         article_json = excluded.article_json,
         saved_at = excluded.saved_at`,
    )
    .run(article.id, JSON.stringify(article), savedAt);

  return NextResponse.json({ article, savedAt });
}

export async function DELETE(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id");
  if (!id || id.length > 128) {
    return NextResponse.json({ error: "Identificativo articolo non valido." }, { status: 400 });
  }

  getSavedArticlesDatabase().prepare("DELETE FROM saved_articles WHERE id = ?").run(id);
  return NextResponse.json({ success: true });
}
