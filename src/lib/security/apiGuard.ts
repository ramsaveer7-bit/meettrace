import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

export type EndpointScope = "ai" | "utility";

interface RateBucket {
  count: number;
  resetAt: number;
}

const WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const DEFAULT_AI_LIMIT = 25;
const DEFAULT_UTILITY_LIMIT = 60;

const rateLimitStore = new Map<string, RateBucket>();

export function resetRateLimitStore(): void {
  rateLimitStore.clear();
}

function getClientKey(request: Request, scope: EndpointScope): string {
  const forwarded = request.headers.get("x-forwarded-for") ?? "";
  const ip = forwarded.split(",")[0]?.trim() || "local-client";
  return `${scope}:${ip}`;
}

function constantTimeMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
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

export function isAccessTokenConfigured(): boolean {
  return (process.env.MEETTRACE_ACCESS_TOKEN?.trim() ?? "").length > 0;
}

export function isPublicAiDemoAllowed(): boolean {
  return process.env.ALLOW_PUBLIC_AI_DEMO === "true";
}

export function isAccessProtectionActive(): boolean {
  if (isAccessTokenConfigured()) return true;

  const isHosted = isHostedDeployment();
  return isHosted && !isPublicAiDemoAllowed();
}

export function checkEndpointGuard(
  request: Request,
  options: { scope: EndpointScope; maxRequestsOverride?: number },
): NextResponse | null {
  if (options.scope === "ai") {
    const requiredToken = process.env.MEETTRACE_ACCESS_TOKEN?.trim() ?? "";
    const isHosted = isHostedDeployment();
    const allowPublic = isPublicAiDemoAllowed();

    // Prevent unrestricted public paid API usage on hosted deployments when no token is configured
    if (!requiredToken && isHosted && !allowPublic) {
      return NextResponse.json(
        {
          ok: false,
          code: "PUBLIC_AI_RESTRICTED",
          error:
            "Public AI access is disabled on hosted deployments without MEETTRACE_ACCESS_TOKEN to protect Gemini API quota. Reopen the pre-analyzed Demo Backup JSON or run locally.",
        },
        { status: 403 },
      );
    }

    if (requiredToken.length > 0) {
      const provided = extractRequestToken(request);
      if (!provided) {
        return NextResponse.json(
          {
            ok: false,
            code: "ACCESS_TOKEN_REQUIRED",
            error:
              "Server access token required for hosted AI processing. Enter your MEETTRACE access token to unlock Audio Transcription and Meeting Analysis.",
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
              "Invalid server access token. Check that your entered token matches MEETTRACE_ACCESS_TOKEN on the server.",
          },
          { status: 403 },
        );
      }
    }
  }

  // Sliding-window IP rate limit
  const envMax = Number(process.env.AI_RATE_LIMIT_MAX ?? "0");
  const limit =
    options.maxRequestsOverride ??
    (options.scope === "ai"
      ? envMax > 0
        ? envMax
        : DEFAULT_AI_LIMIT
      : DEFAULT_UTILITY_LIMIT);

  const key = getClientKey(request, options.scope);
  const now = Date.now();
  const existing = rateLimitStore.get(key);

  if (!existing || existing.resetAt <= now) {
    rateLimitStore.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return null;
  }

  if (existing.count >= limit) {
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
  }

  existing.count += 1;
  return null;
}
