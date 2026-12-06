import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_MAX_AGE_SECONDS,
  createAdminSessionToken,
  isAdminAuthenticated,
  isAdminPasswordConfigured,
  isSecureRequest,
  verifyAdminPassword,
} from "@/lib/admin-auth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return NextResponse.json(
    {
      configured: isAdminPasswordConfigured(),
      authenticated: isAdminAuthenticated(request),
      secureConnection: isSecureRequest(request),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest) {
  if (!isAdminPasswordConfigured()) {
    return NextResponse.json(
      { error: "Accesso amministratore non configurato sul server." },
      { status: 503 },
    );
  }
  if (!isSecureRequest(request)) {
    return NextResponse.json(
      { error: "Accedi tramite HTTPS per proteggere la password." },
      { status: 426 },
    );
  }

  const body: unknown = await request.json().catch(() => null);
  const password =
    body && typeof body === "object" && "password" in body ? body.password : null;
  if (!verifyAdminPassword(password)) {
    return NextResponse.json({ error: "Password non valida." }, { status: 401 });
  }

  const token = createAdminSessionToken();
  if (!token) {
    return NextResponse.json(
      { error: "Accesso amministratore non configurato sul server." },
      { status: 503 },
    );
  }

  const response = NextResponse.json({ authenticated: true });
  response.cookies.set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: "/",
    maxAge: ADMIN_SESSION_MAX_AGE_SECONDS,
  });
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ authenticated: false });
  response.cookies.set(ADMIN_SESSION_COOKIE, "", {
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
  return response;
}
