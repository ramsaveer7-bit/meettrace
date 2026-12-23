import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { POST as analyzePost } from "@/app/api/analyze/route";
import { GET as healthGet } from "@/app/api/health/route";
import { handleTranscribeRequest } from "@/app/api/transcribe/route";
import {
  checkEndpointGuard,
  isAccessProtectionActive,
  resetRateLimitStore,
} from "@/lib/security/apiGuard";
import { buildAiRequestHeaders } from "@/lib/security/clientAccessToken";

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

  it("validates MEETTRACE_ACCESS_TOKEN via header or Bearer token for missing, invalid, and valid tokens", async () => {
    process.env.MEETTRACE_ACCESS_TOKEN = "demo-secret-token";
    expect(isAccessProtectionActive()).toBe(true);

    // 1. Missing token -> 403 ACCESS_TOKEN_REQUIRED
    const missingReq = new Request("http://localhost:3000/api/analyze", {
      method: "POST",
    });
    const missingRes = checkEndpointGuard(missingReq, { scope: "ai" });
    expect(missingRes?.status).toBe(403);
    const missingBody = (await missingRes?.json()) as { code: string };
    expect(missingBody.code).toBe("ACCESS_TOKEN_REQUIRED");

    // 2. Invalid token -> 403 INVALID_ACCESS_TOKEN
    const invalidReq = new Request("http://localhost:3000/api/analyze", {
      method: "POST",
      headers: { "x-meettrace-access-key": "wrong-token-value" },
    });
    const invalidRes = checkEndpointGuard(invalidReq, { scope: "ai" });
    expect(invalidRes?.status).toBe(403);
    const invalidBody = (await invalidRes?.json()) as { code: string };
    expect(invalidBody.code).toBe("INVALID_ACCESS_TOKEN");

    // 3. Valid custom header token & Bearer token -> allowed
    const validReq = new Request("http://localhost:3000/api/analyze", {
      method: "POST",
      headers: buildAiRequestHeaders({}, "demo-secret-token"),
    });
    expect(checkEndpointGuard(validReq, { scope: "ai" })).toBeNull();

    const bearerReq = new Request("http://localhost:3000/api/analyze", {
      method: "POST",
      headers: { Authorization: "Bearer demo-secret-token" },
    });
    expect(checkEndpointGuard(bearerReq, { scope: "ai" })).toBeNull();

    const healthRes = await healthGet();
    const healthJson = (await healthRes.json()) as {
      checks: {
        accessProtectionActive: boolean;
        accessTokenConfigured: boolean;
      };
    };
    expect(healthJson.checks.accessProtectionActive).toBe(true);
    expect(healthJson.checks.accessTokenConfigured).toBe(true);
    expect(JSON.stringify(healthJson)).not.toContain("demo-secret-token");
  });

  it("enforces token validation on /api/analyze and /api/transcribe routes for missing, invalid, and valid tokens", async () => {
    process.env.MEETTRACE_ACCESS_TOKEN = "route-guard-secret";
    process.env.VERCEL = "1";

    // Valid 128-byte ID3 MP3 buffer for audio validation
    const mp3Bytes = new Uint8Array(128);
    mp3Bytes[0] = 0x49; // I
    mp3Bytes[1] = 0x44; // D
    mp3Bytes[2] = 0x33; // 3
    const makeAudioReq = (headers: Record<string, string>) => {
      const form = new FormData();
      form.append(
        "audio",
        new File([mp3Bytes], "sample.mp3", { type: "audio/mpeg" }),
      );
      form.append("consent", "true");
      return new Request("https://meettrace.vercel.app/api/transcribe", {
        method: "POST",
        headers,
        body: form,
      });
    };

    const fakeProvider = {
      name: "fake-gemini-audio",
      transcribe: async () => ({
        transcript: "Speaker 1: Launch confirmed for Friday.",
        model: "gemini-3.5-flash-lite",
        provider: "fake-gemini-audio",
      }),
    };

    // Missing token on /api/transcribe -> 403 ACCESS_TOKEN_REQUIRED
    const tMissing = await handleTranscribeRequest(
      makeAudioReq({}),
      fakeProvider,
    );
    expect(tMissing.status).toBe(403);
    expect(((await tMissing.json()) as { code: string }).code).toBe(
      "ACCESS_TOKEN_REQUIRED",
    );

    // Invalid token on /api/transcribe -> 403 INVALID_ACCESS_TOKEN
    const tInvalid = await handleTranscribeRequest(
      makeAudioReq(buildAiRequestHeaders({}, "bad-token")),
      fakeProvider,
    );
    expect(tInvalid.status).toBe(403);
    expect(((await tInvalid.json()) as { code: string }).code).toBe(
      "INVALID_ACCESS_TOKEN",
    );

    // Valid token on /api/transcribe -> 200 OK with transcript
    const tValid = await handleTranscribeRequest(
      makeAudioReq(buildAiRequestHeaders({}, "route-guard-secret")),
      fakeProvider,
    );
    expect(tValid.status).toBe(200);
    const tBody = (await tValid.json()) as { ok: boolean; transcript: string };
    expect(tBody.ok).toBe(true);
    expect(tBody.transcript).toContain("Launch confirmed");

    // Missing / Invalid / Valid token on /api/analyze (valid clears auth guard to request validation 400)
    const aMissing = await analyzePost(
      new Request("https://meettrace.vercel.app/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: "" }),
      }),
    );
    expect(aMissing.status).toBe(403);

    const aInvalid = await analyzePost(
      new Request("https://meettrace.vercel.app/api/analyze", {
        method: "POST",
        headers: buildAiRequestHeaders(
          { "Content-Type": "application/json" },
          "bad-token",
        ),
        body: JSON.stringify({ transcript: "" }),
      }),
    );
    expect(aInvalid.status).toBe(403);

    const aValid = await analyzePost(
      new Request("https://meettrace.vercel.app/api/analyze", {
        method: "POST",
        headers: buildAiRequestHeaders(
          { "Content-Type": "application/json" },
          "route-guard-secret",
        ),
        body: JSON.stringify({ transcript: "" }),
      }),
    );
    expect(aValid.status).toBe(400);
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
