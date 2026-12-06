import { createHash, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") return true;
  const match = /^192\.168\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  return Boolean(match && Number(match[1]) <= 255 && Number(match[2]) <= 255);
}

function passwordMatches(provided: string | null, expected: string): boolean {
  if (!provided || !expected) return false;
  const providedHash = createHash("sha256").update(provided).digest();
  const expectedHash = createHash("sha256").update(expected).digest();
  return timingSafeEqual(providedHash, expectedHash);
}

export function isAuthorizedSavedArticleWrite(request: NextRequest): boolean {
  const hostHeader = request.headers.get("host");
  let hostname = "";
  if (hostHeader) {
    try {
      hostname = new URL(`http://${hostHeader}`).hostname;
    } catch {
      hostname = "";
    }
  }
  if (isLocalHost(hostname)) return true;
  return passwordMatches(
    request.headers.get("x-admin-password"),
    process.env.ADMIN_PASSWORD || "",
  );
}

export function savedArticleWriteError(): string {
  return process.env.ADMIN_PASSWORD
    ? "Password non valida: inserisci la password per le modifiche remote."
    : "Modifiche remote disabilitate: configura ADMIN_PASSWORD sul server.";
}
