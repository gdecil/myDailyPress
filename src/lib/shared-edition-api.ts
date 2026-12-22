import type { EditionSelectionInfo, SharedEditionSnapshot, TranslatedArticle } from "@/lib/types";

function isSharedEditionSnapshot(value: unknown): value is SharedEditionSnapshot {
  if (!value || typeof value !== "object") return false;
  const snapshot = value as Record<string, unknown>;
  return (
    Array.isArray(snapshot.articles) &&
    (snapshot.generatedAt === null || typeof snapshot.generatedAt === "string")
  );
}

async function readSnapshot(response: Response): Promise<SharedEditionSnapshot> {
  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = result && typeof result === "object" && "error" in result
      ? (result as { error?: unknown }).error
      : null;
    throw new Error(typeof error === "string" ? error : `Errore ${response.status} dell'edizione condivisa.`);
  }
  if (!isSharedEditionSnapshot(result)) {
    throw new Error("Risposta non valida dall'edizione condivisa.");
  }
  return result;
}

export async function fetchSharedEdition(): Promise<SharedEditionSnapshot> {
  const response = await fetch("/api/edition", { cache: "no-store" });
  return readSnapshot(response);
}

export async function saveSharedEdition(
  articles: TranslatedArticle[],
  selection?: EditionSelectionInfo,
): Promise<SharedEditionSnapshot> {
  const response = await fetch("/api/edition", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(selection ? { articles, selection } : { articles }),
  });
  return readSnapshot(response);
}
