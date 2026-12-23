import { apiUrl } from "@/lib/config/apiBase";

export const ACCESS_TOKEN_CHANGED_EVENT = "meettrace:access-token-changed";
export const ACCESS_TOKEN_HEADER = "x-meettrace-access-key";

/**
 * Security helper for client AI requests.
 *
 * Interactive browser users authenticate via POST /api/auth/session, which sets
 * an HttpOnly HMAC-signed cookie verified on the server (unreadable by browser JS).
 * Programmatic callers or unit tests may optionally supply an explicit header override.
 */
export function notifyAccessStatusChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(ACCESS_TOKEN_CHANGED_EVENT));
}

export function buildAiRequestHeaders(
  baseHeaders: Record<string, string> = {},
  explicitToken?: string,
): Record<string, string> {
  const headers: Record<string, string> = { ...baseHeaders };
  const token = (explicitToken ?? "").trim();
  if (token.length > 0) {
    headers[ACCESS_TOKEN_HEADER] = token;
  }
  return headers;
}

export async function authenticatePresenterSession(
  accessCode: string,
): Promise<{ ok: true } | { ok: false; code?: string; error: string }> {
  try {
    const res = await fetch(apiUrl("/api/auth/session"), {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accessCode }),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      code?: string;
      error?: string;
    };
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        code: json.code,
        error: json.error ?? `Authentication failed (HTTP ${res.status}).`,
      };
    }
    notifyAccessStatusChanged();
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: "Unable to contact server authentication endpoint.",
    };
  }
}

export async function logoutPresenterSession(): Promise<void> {
  try {
    await fetch(apiUrl("/api/auth/session"), {
      method: "DELETE",
      credentials: "include",
    });
  } finally {
    notifyAccessStatusChanged();
  }
}
