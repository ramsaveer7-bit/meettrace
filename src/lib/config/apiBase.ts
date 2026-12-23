/**
 * Client-safe API base URL resolution.
 *
 * When deployed as a single Next.js application (e.g., Vercel or local dev),
 * NEXT_PUBLIC_API_BASE_URL is omitted so browser requests stay same-origin (`/api/...`).
 * When frontend is hosted separately from a backend server (e.g., Vercel UI + Render API),
 * set NEXT_PUBLIC_API_BASE_URL=https://<service>.onrender.com in frontend env.
 */
export function getApiBaseUrl(
  overrideBase?: string | undefined,
): string {
  const raw = (
    overrideBase ??
    process.env.NEXT_PUBLIC_API_BASE_URL ??
    ""
  ).trim();

  if (!raw) return "";
  return raw.replace(/\/+$/, "");
}

export function apiUrl(
  path: string,
  overrideBase?: string | undefined,
): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const base = getApiBaseUrl(overrideBase);
  return base ? `${base}${normalizedPath}` : normalizedPath;
}
