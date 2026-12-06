"use client";

const REMOTE_PASSWORD_KEY = "mdp.remoteWritePassword";
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function getRemoteWritePassword(): string {
  if (typeof window === "undefined") return "";
  return sessionStorage.getItem(REMOTE_PASSWORD_KEY) || "";
}

export function saveRemoteWritePassword(password: string): void {
  sessionStorage.setItem(REMOTE_PASSWORD_KEY, password);
}

export function clearRemoteWritePassword(): void {
  sessionStorage.removeItem(REMOTE_PASSWORD_KEY);
}

export async function apiFetch(
  url: string,
  options: RequestInit = {},
): Promise<Response> {
  const requestUrl = new URL(url, window.location.href);
  const method = (options.method || "GET").toUpperCase();
  const isLocalApi =
    requestUrl.origin === window.location.origin &&
    requestUrl.pathname.startsWith("/api/");
  if (!isLocalApi) return fetch(url, options);

  const headers = new Headers(options.headers || {});
  if (MUTATING_METHODS.has(method)) {
    const password = getRemoteWritePassword();
    if (password) headers.set("x-admin-password", password);
  }

  const response = await fetch(url, { ...options, headers });
  if (MUTATING_METHODS.has(method) && response.status === 401) {
    window.dispatchEvent(new Event("mdp:remote-write-auth-error"));
  }
  return response;
}
