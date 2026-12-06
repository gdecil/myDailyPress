import { NextRequest, NextResponse } from "next/server";
import { isTranslatedArticle } from "@/lib/article-validation";
import { getCurrentEdition, saveCurrentEdition } from "@/lib/edition-cache-db";

export const runtime = "nodejs";

const MAX_EDITION_ARTICLES = 500;

export async function GET() {
  return NextResponse.json(getCurrentEdition(), {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function PUT(request: NextRequest) {
  const body: unknown = await request.json().catch(() => null);
  if (
    !body ||
    typeof body !== "object" ||
    !("articles" in body) ||
    !Array.isArray(body.articles) ||
    body.articles.length === 0 ||
    body.articles.length > MAX_EDITION_ARTICLES ||
    body.articles.some((article) => !isTranslatedArticle(article)) ||
    new Set(body.articles.map((article) => article.id)).size !== body.articles.length
  ) {
    return NextResponse.json({ error: "Edizione non valida." }, { status: 400 });
  }

  const snapshot = saveCurrentEdition(body.articles);
  return NextResponse.json(snapshot, {
    headers: { "Cache-Control": "no-store" },
  });
}
