export function normalizePublicationDate(value: unknown, fallback: Date): string {
  if (typeof value === "string") {
    const timestamp = Date.parse(value);
    if (Number.isFinite(timestamp)) return new Date(timestamp).toISOString();
  }
  return fallback.toISOString();
}
