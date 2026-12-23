import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { GET as healthGet } from "@/app/api/health/route";
import {
  checkEndpointGuard,
  isAccessProtectionActive,
  resetRateLimitStore,
} from "@/lib/security/apiGuard";

describe("Stage 12 API Protection, Rate Limiting & .gitignore Hygiene", () => {
  const origToken = process.env.MEETTRACE_ACCESS_TOKEN;
  const origVercel = process.env.VERCEL;
  const origAllowPublic = process.env.ALLOW_PUBLIC_AI_DEMO;

  afterEach(() => {
    resetRateLimitStore();
    if (origToken === undefined) delete process.env.MEETTRACE_ACCESS_TOKEN;
    else process.env.MEETTRACE_ACCESS_TOKEN = origToken;
    if (origVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = origVercel;
    if (origAllowPublic === undefined) delete process.env.ALLOW_PUBLIC_AI_DEMO;
    else process.env.ALLOW_PUBLIC_AI_DEMO = origAllowPublic;
  });

  it("fails closed on hosted Vercel deployments without MEETTRACE_ACCESS_TOKEN unless explicitly allowed", () => {
    delete process.env.MEETTRACE_ACCESS_TOKEN;
    delete process.env.ALLOW_PUBLIC_AI_DEMO;
    process.env.VERCEL = "1";

    expect(isAccessProtectionActive()).toBe(true);

    const req = new Request("https://example.vercel.app/api/analyze", {
      method: "POST",
    });
    const blocked = checkEndpointGuard(req, { scope: "ai" });
    expect(blocked).not.toBeNull();
    expect(blocked?.status).toBe(403);
  });

  it("validates MEETTRACE_ACCESS_TOKEN via header or Bearer token", async () => {
    process.env.MEETTRACE_ACCESS_TOKEN = "demo-secret-token";
    expect(isAccessProtectionActive()).toBe(true);

    const missingReq = new Request("http://localhost:3000/api/analyze", {
      method: "POST",
    });
    const missingRes = checkEndpointGuard(missingReq, { scope: "ai" });
    expect(missingRes?.status).toBe(403);

    const validReq = new Request("http://localhost:3000/api/analyze", {
      method: "POST",
      headers: { "x-meettrace-access-key": "demo-secret-token" },
    });
    expect(checkEndpointGuard(validReq, { scope: "ai" })).toBeNull();

    const healthRes = await healthGet();
    const healthJson = (await healthRes.json()) as {
      checks: { accessProtectionActive: boolean };
    };
    expect(healthJson.checks.accessProtectionActive).toBe(true);
    expect(JSON.stringify(healthJson)).not.toContain("demo-secret-token");
  });

  it("enforces sliding-window rate limiting per client IP with Retry-After header", () => {
    delete process.env.MEETTRACE_ACCESS_TOKEN;
    delete process.env.VERCEL;

    for (let i = 0; i < 3; i += 1) {
      const req = new Request("http://localhost:3000/api/analyze", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.42" },
      });
      expect(
        checkEndpointGuard(req, { scope: "ai", maxRequestsOverride: 3 }),
      ).toBeNull();
    }

    const throttledReq = new Request("http://localhost:3000/api/analyze", {
      method: "POST",
      headers: { "x-forwarded-for": "198.51.100.42" },
    });
    const throttledRes = checkEndpointGuard(throttledReq, {
      scope: "ai",
      maxRequestsOverride: 3,
    });
    expect(throttledRes?.status).toBe(429);
    expect(throttledRes?.headers.get("Retry-After")).toBeTruthy();
  });

  it("excludes secrets, private transcripts, recordings, build outputs, and private eval artifacts in .gitignore", () => {
    const gitignorePath = path.join(process.cwd(), ".gitignore");
    expect(existsSync(gitignorePath)).toBe(true);
    const content = readFileSync(gitignorePath, "utf8");

    expect(content).toContain(".env");
    expect(content).toContain(".env.*");
    expect(content).toContain("!.env.example");
    expect(content).toContain("/node_modules");
    expect(content).toContain("/.next/");
    expect(content).toContain("*.wav");
    expect(content).toContain("*.mp3");
    expect(content).toContain("*.m4a");
    expect(content).toContain("eval/annotations/*");
    expect(content).toContain("eval/predictions/*");
    expect(content).toContain("eval/results/*");
  });
});
