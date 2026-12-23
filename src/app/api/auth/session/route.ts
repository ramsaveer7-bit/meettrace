import { NextResponse } from "next/server";
import { z } from "zod";
import {
  checkEndpointGuard,
  constantTimeMatch,
  createPresenterSessionCookieValue,
  getServerAccessToken,
  isAccessProtectionActive,
  isAccessTokenConfigured,
  isHostedDeployment,
  isPresenterSessionAuthenticated,
  isPublicAiDemoAllowed,
  PRESENTER_SESSION_COOKIE,
} from "@/lib/security/apiGuard";

export const runtime = "nodejs";

const SessionLoginSchema = z.object({
  accessCode: z
    .string()
    .trim()
    .min(1, "Enter your presenter access code.")
    .max(256, "Access code is too long."),
});

function buildCookieOptions(request: Request, maxAgeSeconds: number) {
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  const isHttps =
    forwardedProto === "https" || request.url.startsWith("https://");
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: isHttps,
    maxAge: maxAgeSeconds,
  };
}

export async function GET(request: Request): Promise<NextResponse> {
  const accessTokenConfigured = isAccessTokenConfigured();
  const authenticated = isPresenterSessionAuthenticated(request);

  return NextResponse.json(
    {
      ok: true,
      authenticated,
      accessTokenConfigured,
      accessProtectionActive: isAccessProtectionActive(),
      hostedDeployment: isHostedDeployment(),
      publicAiDemoAllowed: isPublicAiDemoAllowed(),
    },
    { status: 200 },
  );
}

export async function POST(request: Request): Promise<NextResponse> {
  const blocked = checkEndpointGuard(request, { scope: "auth" });
  if (blocked) return blocked;

  const expectedToken = getServerAccessToken();
  if (!expectedToken) {
    return NextResponse.json(
      {
        ok: false,
        code: "ACCESS_TOKEN_NOT_CONFIGURED",
        error: isHostedDeployment()
          ? "Presenter access code is not yet configured on the server. Set MEETTRACE_ACCESS_TOKEN in deployment environment variables."
          : "Presenter access code is unnecessary locally unless MEETTRACE_ACCESS_TOKEN is configured.",
      },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_JSON",
        error: "Invalid JSON request body.",
      },
      { status: 400 },
    );
  }

  const parsed = SessionLoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "VALIDATION_ERROR",
        error: parsed.error.issues[0]?.message ?? "Enter your presenter access code.",
      },
      { status: 400 },
    );
  }

  if (!constantTimeMatch(parsed.data.accessCode, expectedToken)) {
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_ACCESS_TOKEN",
        error:
          "Invalid presenter access code. Verify the code matches MEETTRACE_ACCESS_TOKEN configured on the server.",
      },
      { status: 403 },
    );
  }

  const cookieValue = createPresenterSessionCookieValue(expectedToken);
  const response = NextResponse.json(
    {
      ok: true,
      authenticated: true,
      message: "Presenter session authenticated.",
    },
    { status: 200 },
  );
  response.cookies.set(
    PRESENTER_SESSION_COOKIE,
    cookieValue,
    buildCookieOptions(request, 8 * 60 * 60),
  );
  return response;
}

export async function DELETE(request: Request): Promise<NextResponse> {
  const response = NextResponse.json(
    {
      ok: true,
      authenticated: false,
      message: "Presenter session signed out.",
    },
    { status: 200 },
  );
  response.cookies.set(
    PRESENTER_SESSION_COOKIE,
    "",
    buildCookieOptions(request, 0),
  );
  return response;
}
