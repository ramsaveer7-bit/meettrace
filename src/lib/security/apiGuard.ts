import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getAppLimits } from "@/lib/config/limits";

export type EndpointScope = "ai" | "utility" | "auth";

export const PRESENTER_SESSION_COOKIE = "meettrace_presenter_session";
const PRESENTER_SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

interface RateBucket {
  count: number;
  resetAt: number;
}

interface DailyUsageBucket {
  dayKey: string;
  count: number;
}

const rateLimitStore = new Map<string, RateBucket>();
let dailyAiUsage: DailyUsageBucket = {
  dayKey: new Date().toISOString().slice(0, 10),
  count: 0,
};

export function resetRateLimitStore(): void {
  rateLimitStore.clear();
  dailyAiUsage = {
    dayKey: new Date().toISOString().slice(0, 10),
    count: 0,
  };
}

function getClientKey(request: Request, scope: EndpointScope): string {
  const forwarded = request.headers.get("x-forwarded-for") ?? "";
  const ip = forwarded.split(",")[0]?.trim() || "local-client";
  return `${scope}:${ip}`;
}

export function constantTimeMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function signSessionPayload(payloadB64: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`meettrace-presenter-v1:${payloadB64}`)
    .digest("base64url");
}

export function createPresenterSessionCookieValue(
  secret: string,
  nowMs = Date.now(),
): string {
  const payload = JSON.stringify({
    exp: nowMs + PRESENTER_SESSION_TTL_MS,
    nonce: randomBytes(12).toString("base64url"),
  });
  const payloadB64 = Buffer.from(payload, "utf8").toString("base64url");
  const sig = signSessionPayload(payloadB64, secret);
  return `${payloadB64}.${sig}`;
}

export function verifyPresenterSessionCookieValue(
  cookieValue: string | undefined,
  secret: string,
  nowMs = Date.now(),
): boolean {
  if (!cookieValue || !secret) return false;
  const dotIdx = cookieValue.indexOf(".");
  if (dotIdx <= 0) return false;

  const payloadB64 = cookieValue.slice(0, dotIdx);
  const sig = cookieValue.slice(dotIdx + 1);
  if (!payloadB64 || !sig) return false;

  const expectedSig = signSessionPayload(payloadB64, secret);
  if (!constantTimeMatch(sig, expectedSig)) {
    return false;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8"),
    ) as { exp?: unknown };
    return typeof parsed.exp === "number" && parsed.exp > nowMs;
  } catch {
    return false;
  }
}

function parseCookieMap(cookieHeader: string | null): Map<string, string> {
  const map = new Map<string, string>();
  if (!cookieHeader) return map;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const rawVal = part.slice(eq + 1).trim();
    if (!key) continue;
    try {
      map.set(key, decodeURIComponent(rawVal));
    } catch {
      map.set(key, rawVal);
    }
  }
  return map;
}

function extractRequestToken(request: Request): string {
  const headerToken = request.headers.get("x-meettrace-access-key")?.trim();
  if (headerToken) return headerToken;

  const auth = request.headers.get("authorization")?.trim() ?? "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return "";
}

export function isHostedDeployment(): boolean {
  return process.env.VERCEL === "1" || process.env.RENDER === "true";
}

export function getServerAccessToken(): string {
  return process.env.MEETTRACE_ACCESS_TOKEN?.trim() ?? "";
}

export function isAccessTokenConfigured(): boolean {
  return getServerAccessToken().length > 0;
}

export function isPublicAiDemoAllowed(): boolean {
  return process.env.ALLOW_PUBLIC_AI_DEMO === "true";
}

export function isAccessProtectionActive(): boolean {
  if (isAccessTokenConfigured()) return true;

  const isHosted = isHostedDeployment();
  return isHosted && !isPublicAiDemoAllowed();
}

export function isPresenterSessionAuthenticated(request: Request): boolean {
  const secret = getServerAccessToken();
  if (!secret) return false;

  const cookies = parseCookieMap(request.headers.get("cookie"));
  const cookieVal = cookies.get(PRESENTER_SESSION_COOKIE);
  if (verifyPresenterSessionCookieValue(cookieVal, secret)) {
    return true;
  }

  const headerToken = extractRequestToken(request);
  return headerToken.length > 0 && constantTimeMatch(headerToken, secret);
}

export function checkEndpointGuard(
  request: Request,
  options: { scope: EndpointScope; maxRequestsOverride?: number },
): NextResponse | null {
  const limits = getAppLimits();

  if (options.scope === "ai") {
    const requiredToken = getServerAccessToken();
    const isHosted = isHostedDeployment();
    const allowPublic = isPublicAiDemoAllowed();

    // Prevent unrestricted public paid API usage on hosted deployments when no token is configured
    if (!requiredToken && isHosted && !allowPublic) {
      return NextResponse.json(
        {
          ok: false,
          code: "PUBLIC_AI_RESTRICTED",
          error:
            "Public AI access is disabled on hosted deployments without MEETTRACE_ACCESS_TOKEN to protect Gemini API quota. Configure MEETTRACE_ACCESS_TOKEN on the server, reopen the Demo Backup JSON, or run locally.",
        },
        { status: 403 },
      );
    }

    if (requiredToken.length > 0) {
      const cookies = parseCookieMap(request.headers.get("cookie"));
      const sessionCookie = cookies.get(PRESENTER_SESSION_COOKIE);
      const validCookie = verifyPresenterSessionCookieValue(
        sessionCookie,
        requiredToken,
      );

      if (!validCookie) {
        const provided = extractRequestToken(request);
        if (!provided) {
          return NextResponse.json(
            {
              ok: false,
              code: "ACCESS_TOKEN_REQUIRED",
              error:
                "Presenter access code required for hosted AI processing. Unlock your presenter session to use Audio Transcription and Meeting Analysis.",
            },
            { status: 403 },
          );
        }

        if (!constantTimeMatch(provided, requiredToken)) {
          return NextResponse.json(
            {
              ok: false,
              code: "INVALID_ACCESS_TOKEN",
              error:
                "Invalid presenter access code. Verify the code matches MEETTRACE_ACCESS_TOKEN on the server.",
            },
            { status: 403 },
          );
        }
      }
    }
  }

  // Sliding-window IP rate limit
  const defaultLimit =
    options.scope === "ai"
      ? limits.rateLimits.defaultAiRequestsPerWindow
      : options.scope === "auth"
        ? limits.rateLimits.defaultAuthAttemptsPerWindow
        : limits.rateLimits.defaultUtilityRequestsPerWindow;
  const limit = options.maxRequestsOverride ?? defaultLimit;

  const key = getClientKey(request, options.scope);
  const now = Date.now();
  const existing = rateLimitStore.get(key);

  if (!existing || existing.resetAt <= now) {
    rateLimitStore.set(key, {
      count: 1,
      resetAt: now + limits.rateLimits.windowMs,
    });
  } else if (existing.count >= limit) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((existing.resetAt - now) / 1000),
    );
    return NextResponse.json(
      {
        ok: false,
        code: "RATE_LIMIT_EXCEEDED",
        error: `Too many requests to this endpoint. Please wait ${retryAfterSec}s before retrying.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(retryAfterSec) },
      },
    );
  } else {
    existing.count += 1;
  }

  // Daily server-wide quota guard against excessive Gemini usage on hosted deployments
  if (options.scope === "ai") {
    const todayKey = new Date(now).toISOString().slice(0, 10);
    if (dailyAiUsage.dayKey !== todayKey) {
      dailyAiUsage = { dayKey: todayKey, count: 0 };
    }
    if (dailyAiUsage.count >= limits.rateLimits.defaultDailyAiCap) {
      return NextResponse.json(
        {
          ok: false,
          code: "DAILY_QUOTA_PROTECTED",
          error:
            "Daily server-side AI request budget has been reached to protect Gemini API quota. Reopen the Demo Backup JSON or retry tomorrow.",
        },
        { status: 429 },
      );
    }
    dailyAiUsage.count += 1;
  }

  return null;
}
