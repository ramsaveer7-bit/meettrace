import { NextResponse, type NextRequest } from "next/server";

const CORS_ALLOW_METHODS = "GET, POST, OPTIONS";
const CORS_ALLOW_HEADERS =
  "Content-Type, Authorization, X-MeetTrace-Access-Key";

export function parseAllowedOrigins(rawValue?: string): string[] {
  const source =
    rawValue ??
    process.env.ALLOWED_ORIGIN ??
    process.env.FRONTEND_ORIGIN ??
    "";
  return source
    .split(",")
    .map((entry) => entry.trim().replace(/\/+$/, ""))
    .filter((entry) => entry.length > 0);
}

export function resolveAllowedCorsOrigin(
  requestOrigin: string | null,
  allowedOrigins: string[],
): string | null {
  if (!requestOrigin || allowedOrigins.length === 0) return null;
  const normalized = requestOrigin.trim().replace(/\/+$/, "");
  if (allowedOrigins.includes(normalized)) {
    return normalized;
  }
  return null;
}

export function proxy(request: NextRequest) {
  const allowedOrigins = parseAllowedOrigins();
  const matchedOrigin = resolveAllowedCorsOrigin(
    request.headers.get("origin"),
    allowedOrigins,
  );

  if (request.method === "OPTIONS") {
    const preflightHeaders = new Headers();
    if (matchedOrigin) {
      preflightHeaders.set("Access-Control-Allow-Origin", matchedOrigin);
      preflightHeaders.set("Access-Control-Allow-Credentials", "true");
      preflightHeaders.set("Access-Control-Allow-Methods", CORS_ALLOW_METHODS);
      preflightHeaders.set("Access-Control-Allow-Headers", CORS_ALLOW_HEADERS);
      preflightHeaders.set("Access-Control-Max-Age", "86400");
      preflightHeaders.set("Vary", "Origin");
    }
    return new NextResponse(null, { status: 204, headers: preflightHeaders });
  }

  const response = NextResponse.next();
  if (matchedOrigin) {
    response.headers.set("Access-Control-Allow-Origin", matchedOrigin);
    response.headers.set("Access-Control-Allow-Credentials", "true");
    response.headers.set("Access-Control-Allow-Methods", CORS_ALLOW_METHODS);
    response.headers.set("Access-Control-Allow-Headers", CORS_ALLOW_HEADERS);
    response.headers.set("Vary", "Origin");
  }
  return response;
}

export const config = {
  matcher: "/api/:path*",
};
