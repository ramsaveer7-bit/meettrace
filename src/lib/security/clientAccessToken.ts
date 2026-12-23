const SESSION_ACCESS_TOKEN_KEY = "meettrace_runtime_access_key_v1";
export const ACCESS_TOKEN_CHANGED_EVENT = "meettrace:access-token-changed";
export const ACCESS_TOKEN_HEADER = "x-meettrace-access-key";

/**
 * Reads a user-entered runtime access token from browser sessionStorage.
 *
 * Security rule: MEETTRACE_ACCESS_TOKEN lives strictly on the server.
 * Frontend code never reads or embeds any server secret environment variable.
 */
export function getRuntimeAccessToken(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.sessionStorage.getItem(SESSION_ACCESS_TOKEN_KEY)?.trim() ?? "";
  } catch {
    return "";
  }
}

export function setRuntimeAccessToken(token: string): void {
  if (typeof window === "undefined") return;
  const trimmed = token.trim();
  try {
    if (trimmed.length > 0) {
      window.sessionStorage.setItem(SESSION_ACCESS_TOKEN_KEY, trimmed);
    } else {
      window.sessionStorage.removeItem(SESSION_ACCESS_TOKEN_KEY);
    }
    window.dispatchEvent(new Event(ACCESS_TOKEN_CHANGED_EVENT));
  } catch {
    // Ignore storage quota / privacy mode failures safely
  }
}

export function clearRuntimeAccessToken(): void {
  setRuntimeAccessToken("");
}

export function buildAiRequestHeaders(
  baseHeaders: Record<string, string> = {},
  explicitToken?: string,
): Record<string, string> {
  const headers: Record<string, string> = { ...baseHeaders };
  const token = (explicitToken ?? getRuntimeAccessToken()).trim();
  if (token.length > 0) {
    headers[ACCESS_TOKEN_HEADER] = token;
  }
  return headers;
}
