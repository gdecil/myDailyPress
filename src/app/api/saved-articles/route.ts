import { NextRequest, NextResponse } from "next/server";
import { normalizePublicationDate } from "@/lib/article-date";
import { getSavedArticlesDatabase } from "@/lib/saved-articles-db";
import type { SavedArticle, TranslatedArticle } from "@/lib/types";

export const runtime = "nodejs";
const MAX_FULL_ARTICLE_LENGTH = 1_000_000;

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

export async function GET(request: NextRequest) {
  const database = getSavedArticlesDatabase();
  const translationFor = request.nextUrl.searchParams.get("translationFor");
  if (translationFor !== null) {
    if (!translationFor || translationFor.length > 128) {
      return NextResponse.json({ error: "Identificativo articolo non valido." }, { status: 400 });
    }
    const savedTranslation = database
      .prepare(
        "SELECT full_article_translation, full_article_model FROM saved_articles WHERE id = ?",
      )
      .get(translationFor) as
      | { full_article_translation: string | null; full_article_model: string | null }
      | undefined;
    if (!savedTranslation?.full_article_translation) {
      return NextResponse.json({ error: "Traduzione integrale non trovata nell'archivio." }, { status: 404 });
    }
    return NextResponse.json(
      {
        translation: savedTranslation.full_article_translation,
        model: savedTranslation.full_article_model,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const rows = database
    .prepare(
      `SELECT article_json, saved_at, full_article_translation IS NOT NULL AS has_full_text_translation
       FROM saved_articles ORDER BY saved_at DESC`,
    )
    .all() as Array<{
    article_json: string;
    saved_at: string;
    has_full_text_translation: number;
  }>;
  const articles: SavedArticle[] = rows.map((row) => {
    const article = JSON.parse(row.article_json) as TranslatedArticle;
    return {
      article: {
        ...article,
        pubDate: normalizePublicationDate(article.pubDate, new Date(row.saved_at)),
      },
      savedAt: row.saved_at,
      hasFullTextTranslation: Boolean(row.has_full_text_translation),
    };
  });
  return NextResponse.json({ articles }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as {
    article?: unknown;
    fullArticleTranslation?: unknown;
    fullArticleModel?: unknown;
  } | null;
  if (!body || !isTranslatedArticle(body.article)) {
    return NextResponse.json({ error: "Articolo non valido." }, { status: 400 });
  }
  const hasFullArticleTranslation = body.fullArticleTranslation !== undefined;
  if (
    hasFullArticleTranslation &&
    (typeof body.fullArticleTranslation !== "string" ||
      !body.fullArticleTranslation.trim() ||
      body.fullArticleTranslation.length > MAX_FULL_ARTICLE_LENGTH ||
      typeof body.fullArticleModel !== "string" ||
      body.fullArticleModel.length === 0 ||
      body.fullArticleModel.length > 128)
  ) {
    return NextResponse.json({ error: "Traduzione integrale non valida o troppo lunga." }, { status: 400 });
  }

  const savedAt = new Date().toISOString();
  const article: TranslatedArticle = {
    ...body.article,
    pubDate: normalizePublicationDate(body.article.pubDate, new Date(savedAt)),
  };
  const fullArticleTranslation =
    typeof body.fullArticleTranslation === "string" ? body.fullArticleTranslation : null;
  const fullArticleModel =
    typeof body.fullArticleModel === "string" ? body.fullArticleModel : null;
  const database = getSavedArticlesDatabase();
  database
    .prepare(
      `INSERT INTO saved_articles (
         id, article_json, saved_at, full_article_translation, full_article_model
       ) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         article_json = excluded.article_json,
         saved_at = excluded.saved_at,
         full_article_translation = COALESCE(
           excluded.full_article_translation,
           saved_articles.full_article_translation
         ),
         full_article_model = COALESCE(excluded.full_article_model, saved_articles.full_article_model)`,
    )
    .run(
      article.id,
      JSON.stringify(article),
      savedAt,
      fullArticleTranslation,
      fullArticleModel,
    );

  const savedTranslation = database
    .prepare("SELECT full_article_translation IS NOT NULL AS has_full_text_translation FROM saved_articles WHERE id = ?")
    .get(article.id) as { has_full_text_translation: number };
  return NextResponse.json({
    article,
    savedAt,
    hasFullTextTranslation: Boolean(savedTranslation.has_full_text_translation),
  });
}

export async function DELETE(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id");
  if (!id || id.length > 128) {
    return NextResponse.json({ error: "Identificativo articolo non valido." }, { status: 400 });
  }

  getSavedArticlesDatabase().prepare("DELETE FROM saved_articles WHERE id = ?").run(id);
  return NextResponse.json({ success: true });
}
