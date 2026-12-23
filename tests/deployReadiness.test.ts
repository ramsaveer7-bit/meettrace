import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { apiUrl, getApiBaseUrl } from "@/lib/config/apiBase";
import { parseAllowedOrigins, resolveAllowedCorsOrigin } from "@/proxy";
import {
  checkEndpointGuard,
  isAccessProtectionActive,
  resetRateLimitStore,
} from "@/lib/security/apiGuard";

describe("Deployment Readiness (Render + Vercel + Environment Configuration)", () => {
  const origRender = process.env.RENDER;
  const origVercel = process.env.VERCEL;
  const origToken = process.env.MEETTRACE_ACCESS_TOKEN;
  const origAllowPublic = process.env.ALLOW_PUBLIC_AI_DEMO;

  afterEach(() => {
    resetRateLimitStore();
    if (origRender === undefined) delete process.env.RENDER;
    else process.env.RENDER = origRender;
    if (origVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = origVercel;
    if (origToken === undefined) delete process.env.MEETTRACE_ACCESS_TOKEN;
    else process.env.MEETTRACE_ACCESS_TOKEN = origToken;
    if (origAllowPublic === undefined) delete process.env.ALLOW_PUBLIC_AI_DEMO;
    else process.env.ALLOW_PUBLIC_AI_DEMO = origAllowPublic;
  });

  it("resolves relative same-origin API paths by default and prefixes configured NEXT_PUBLIC_API_BASE_URL cleanly", () => {
    expect(getApiBaseUrl("")).toBe("");
    expect(apiUrl("/api/health", "")).toBe("/api/health");
    expect(apiUrl("api/analyze", "")).toBe("/api/analyze");

    expect(
      getApiBaseUrl("https://meettrace-api.onrender.com///"),
    ).toBe("https://meettrace-api.onrender.com");
    expect(
      apiUrl("/api/analyze", "https://meettrace-api.onrender.com/"),
    ).toBe("https://meettrace-api.onrender.com/api/analyze");
  });

  it("parses ALLOWED_ORIGIN allowlists and matches production frontend origins strictly", () => {
    const allowed = parseAllowedOrigins(
      "https://meettrace.vercel.app/, https://preview-meettrace.vercel.app",
    );
    expect(allowed).toEqual([
      "https://meettrace.vercel.app",
      "https://preview-meettrace.vercel.app",
    ]);

    expect(
      resolveAllowedCorsOrigin("https://meettrace.vercel.app", allowed),
    ).toBe("https://meettrace.vercel.app");
    expect(resolveAllowedCorsOrigin("https://evil.example.com", allowed)).toBeNull();
    expect(resolveAllowedCorsOrigin(null, allowed)).toBeNull();
  });

  it("fails closed on hosted Render deployments when MEETTRACE_ACCESS_TOKEN is unset and public demo is disabled", () => {
    delete process.env.MEETTRACE_ACCESS_TOKEN;
    delete process.env.ALLOW_PUBLIC_AI_DEMO;
    delete process.env.VERCEL;
    process.env.RENDER = "true";

    expect(isAccessProtectionActive()).toBe(true);

    const req = new Request("https://meettrace.onrender.com/api/analyze", {
      method: "POST",
    });
    const res = checkEndpointGuard(req, { scope: "ai" });
    expect(res?.status).toBe(403);
  });

  it("includes Render start script binding 0.0.0.0 and PORT plus production build scripts", () => {
    const pkgRaw = readFileSync(path.join(process.cwd(), "package.json"), "utf8");
    const pkg = JSON.parse(pkgRaw) as { scripts?: Record<string, string> };
    expect(pkg.scripts?.build).toBe("next build");
    expect(pkg.scripts?.start).toBe("next start");
    expect(pkg.scripts?.["start:render"]).toBe("node scripts/start-render.mjs");

    const renderRunnerPath = path.join(
      process.cwd(),
      "scripts",
      "start-render.mjs",
    );
    expect(existsSync(renderRunnerPath)).toBe(true);
    const runnerContent = readFileSync(renderRunnerPath, "utf8");
    expect(runnerContent).toContain("process.env.PORT");
    expect(runnerContent).toContain("0.0.0.0");
  });
});
