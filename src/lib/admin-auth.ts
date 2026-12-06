import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

export const ADMIN_SESSION_COOKIE = "mydailypress-admin";
export const ADMIN_SESSION_MAX_AGE_SECONDS = 12 * 60 * 60;

function getAdminPassword(): string | null {
  const password = process.env.MYDAILYPRESS_ADMIN_PASSWORD;
  return password && password.length >= 32 ? password : null;
}

export function isSecureRequest(request: NextRequest): boolean {
  if (request.nextUrl.protocol === "https:") return true;
  return (
    process.env.MYDAILYPRESS_TRUST_PROXY_HTTPS === "true" &&
    request.headers.get("x-forwarded-proto")?.split(",")[0].trim() === "https"
  );
}

export function isAdminPasswordConfigured(): boolean {
  return getAdminPassword() !== null;
}

export function verifyAdminPassword(candidate: unknown): boolean {
  const password = getAdminPassword();
  if (!password || typeof candidate !== "string" || candidate.length > 256) return false;

  const expected = Buffer.from(password);
  const supplied = Buffer.from(candidate);
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

function signExpiry(expiry: string, password: string): string {
  return createHmac("sha256", password).update(expiry).digest("base64url");
}

export function createAdminSessionToken(now = Date.now()): string | null {
  const password = getAdminPassword();
  if (!password) return null;
  const expiry = String(now + ADMIN_SESSION_MAX_AGE_SECONDS * 1000);
  return `${expiry}.${signExpiry(expiry, password)}`;
}

export function isAdminAuthenticated(request: NextRequest, now = Date.now()): boolean {
  const password = getAdminPassword();
  const token = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  if (!password || !token) return false;

  const [expiry, signature, ...extra] = token.split(".");
  const expiryAt = Number(expiry);
  if (
    extra.length > 0 ||
    !signature ||
    !Number.isSafeInteger(expiryAt) ||
    expiryAt <= now ||
    expiryAt > now + (ADMIN_SESSION_MAX_AGE_SECONDS + 60) * 1000
  ) {
    return false;
  }

  const expected = Buffer.from(signExpiry(expiry, password));
  const supplied = Buffer.from(signature);
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}
