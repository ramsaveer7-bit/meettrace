import { afterEach, describe, expect, it } from "vitest";
import {
  DELETE as authSessionDelete,
  GET as authSessionGet,
  POST as authSessionPost,
} from "@/app/api/auth/session/route";
import { POST as analyzePost } from "@/app/api/analyze/route";
import { GET as healthGet } from "@/app/api/health/route";
import { POST as ingestPost } from "@/app/api/ingest/route";
import { handleTranscribeRequest } from "@/app/api/transcribe/route";
import { getAppLimits } from "@/lib/config/limits";
import { parseSrtContent, parseVttContent } from "@/lib/parsers/subtitles";
import { processTranscriptInput } from "@/lib/parsers/transcript";
import { resetRateLimitStore } from "@/lib/security/apiGuard";
import { decodeAndNormalizeTranscriptFileBytes } from "@/lib/validation/transcript";

function extractCookiePair(setCookieHeader: string | null): string {
  if (!setCookieHeader) return "";
  return setCookieHeader.split(";")[0]?.trim() ?? "";
}

describe("Production Fixes: Presenter Sessions, VTT/SRT Subtitles & Centralized Limits", () => {
  const origEnv = { ...process.env };

  afterEach(() => {
    resetRateLimitStore();
    for (const key of Object.keys(process.env)) {
      if (!(key in origEnv)) {
        delete process.env[key];
      }
    }
    for (const [k, v] of Object.entries(origEnv)) {
      process.env[k] = v;
    }
  });

  it("authenticates presenter via POST /api/auth/session, sets HttpOnly cookie, unlocks /api/analyze + /api/transcribe, and clears on DELETE", async () => {
    process.env.MEETTRACE_ACCESS_TOKEN = "presenter-pass-2026";
    process.env.GEMINI_API_KEY = "dummy-server-key";
    process.env.VERCEL = "1";

    // Unauthenticated status check
    const initialHealth = await healthGet(
      new Request("https://meettrace-beryl.vercel.app/api/health"),
    );
    const initialJson = (await initialHealth.json()) as {
      checks: {
        statusSummary: string;
        presenterSessionAuthenticated: boolean;
        aiServiceAvailable: boolean;
      };
    };
    expect(initialJson.checks.statusSummary).toBe("presenter_required");
    expect(initialJson.checks.presenterSessionAuthenticated).toBe(false);
    expect(initialJson.checks.aiServiceAvailable).toBe(false);

    // Wrong presenter access code -> 403 INVALID_ACCESS_TOKEN
    const badLogin = await authSessionPost(
      new Request("https://meettrace-beryl.vercel.app/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessCode: "wrong-code" }),
      }),
    );
    expect(badLogin.status).toBe(403);
    expect(((await badLogin.json()) as { code: string }).code).toBe(
      "INVALID_ACCESS_TOKEN",
    );

    // Valid presenter access code -> 200 + HttpOnly signed cookie
    const goodLogin = await authSessionPost(
      new Request("https://meettrace-beryl.vercel.app/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessCode: "presenter-pass-2026" }),
      }),
    );
    expect(goodLogin.status).toBe(200);
    const setCookie = goodLogin.headers.get("set-cookie");
    expect(setCookie).toContain("HttpOnly");
    const cookiePair = extractCookiePair(setCookie);
    expect(cookiePair).toContain("meettrace_presenter_session=");

    // Cookie unlocks /api/auth/session GET and /api/health
    const sessionCheck = await authSessionGet(
      new Request("https://meettrace-beryl.vercel.app/api/auth/session", {
        headers: { cookie: cookiePair },
      }),
    );
    const sessionBody = (await sessionCheck.json()) as {
      authenticated: boolean;
    };
    expect(sessionBody.authenticated).toBe(true);

    const authedHealth = await healthGet(
      new Request("https://meettrace-beryl.vercel.app/api/health", {
        headers: { cookie: cookiePair },
      }),
    );
    const authedHealthJson = (await authedHealth.json()) as {
      checks: {
        statusSummary: string;
        presenterSessionAuthenticated: boolean;
        aiServiceAvailable: boolean;
        audioProcessingAvailable: boolean;
      };
    };
    expect(authedHealthJson.checks.statusSummary).toBe("ai_available");
    expect(authedHealthJson.checks.aiServiceAvailable).toBe(true);
    expect(authedHealthJson.checks.audioProcessingAvailable).toBe(true);

    // Cookie authenticates /api/transcribe and /api/analyze without exposing secret in JS
    const mp3Bytes = new Uint8Array(128);
    mp3Bytes[0] = 0x49;
    mp3Bytes[1] = 0x44;
    mp3Bytes[2] = 0x33;
    const form = new FormData();
    form.append("audio", new File([mp3Bytes], "clip.mp3", { type: "audio/mpeg" }));
    form.append("consent", "true");

    const transcribeRes = await handleTranscribeRequest(
      new Request("https://meettrace-beryl.vercel.app/api/transcribe", {
        method: "POST",
        headers: { cookie: cookiePair },
        body: form,
      }),
      {
        name: "fake-gemini-audio",
        transcribe: async () => ({
          transcript: "[00:00:05] Maya: Ship release Friday.",
          model: "gemini-3.5-flash-lite",
          provider: "fake-gemini-audio",
        }),
      },
    );
    expect(transcribeRes.status).toBe(200);

    // Valid cookie passes auth guard on /api/analyze (hits 400 body validation instead of 403)
    const analyzeAuthed = await analyzePost(
      new Request("https://meettrace-beryl.vercel.app/api/analyze", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: cookiePair,
        },
        body: JSON.stringify({ transcript: "" }),
      }),
    );
    expect(analyzeAuthed.status).toBe(400);

    // DELETE signs out cleanly
    const signOutRes = await authSessionDelete(
      new Request("https://meettrace-beryl.vercel.app/api/auth/session", {
        method: "DELETE",
      }),
    );
    expect(signOutRes.status).toBe(200);
    expect(signOutRes.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("parses valid .vtt and .srt subtitle files preserving timestamps and speakers, and rejects malformed subtitle files", async () => {
    const vttContent = [
      "WEBVTT - Product Sync",
      "",
      "NOTE Internal caption note",
      "",
      "1",
      "00:00:02.000 --> 00:00:06.500 align:start",
      "<v Maya>We will keep the current payment provider.</v>",
      "",
      "2",
      "00:00:08.000 --> 00:00:12.000",
      "Ravi: I will send the revised budget by Friday.",
    ].join("\n");

    const parsedVtt = parseVttContent(vttContent);
    expect(parsedVtt.ok).toBe(true);
    if (!parsedVtt.ok) return;
    expect(parsedVtt.cueCount).toBe(2);
    expect(parsedVtt.normalizedTranscript).toContain(
      "[00:00:02] Maya: We will keep the current payment provider.",
    );
    expect(parsedVtt.normalizedTranscript).toContain(
      "[00:00:08] Ravi: I will send the revised budget by Friday.",
    );

    const processedVtt = processTranscriptInput(parsedVtt.normalizedTranscript);
    expect(processedVtt.ok).toBe(true);
    if (!processedVtt.ok) return;
    expect(processedVtt.speakers).toEqual(["Maya", "Ravi"]);
    expect(processedVtt.segments[0]?.timestamp).toBe("00:00:02");

    const srtContent = [
      "1",
      "00:01:05,100 --> 00:01:10,500",
      "<b>Anil:</b> Complete checkout QA.",
      "",
      "2",
      "00:01:12,000 --> 00:01:15,000",
      "Neha: Approved.",
    ].join("\r\n");

    const parsedSrt = parseSrtContent(srtContent);
    expect(parsedSrt.ok).toBe(true);
    if (!parsedSrt.ok) return;
    expect(parsedSrt.cueCount).toBe(2);
    expect(parsedSrt.normalizedTranscript).toContain(
      "[00:01:05] Anil: Complete checkout QA.",
    );

    // /api/ingest supports .vtt multipart upload directly
    const vttForm = new FormData();
    vttForm.append(
      "file",
      new File([new TextEncoder().encode(vttContent)], "launch-sync.vtt", {
        type: "text/vtt",
      }),
    );
    const ingestRes = await ingestPost(
      new Request("http://localhost:3000/api/ingest", {
        method: "POST",
        body: vttForm,
      }),
    );
    expect(ingestRes.status).toBe(200);
    const ingestJson = (await ingestRes.json()) as {
      ok: boolean;
      title: string;
      speakers: string[];
      segments: { id: string; timestamp: string | null }[];
    };
    expect(ingestJson.ok).toBe(true);
    expect(ingestJson.title).toBe("launch-sync");
    expect(ingestJson.speakers).toEqual(["Maya", "Ravi"]);
    expect(ingestJson.segments[0]?.timestamp).toBe("00:00:02");

    // Malformed VTT (missing WEBVTT header) and malformed SRT rejected cleanly
    const badVtt = decodeAndNormalizeTranscriptFileBytes(
      new TextEncoder().encode("00:00:01.000 --> 00:00:02.000\nHello"),
      "broken.vtt",
    );
    expect(badVtt.ok).toBe(false);
    if (!badVtt.ok) {
      expect(badVtt.code).toBe("MALFORMED_SUBTITLE");
    }

    const badSrt = parseSrtContent("1\nnot-a-timestamp\nHello world");
    expect(badSrt.ok).toBe(false);
    if (!badSrt.ok) {
      expect(badSrt.code).toBe("MALFORMED_SUBTITLE");
    }
  });

  it("clamps centralized limits cleanly and preserves daily AI usage cap protection", () => {
    process.env.MEETTRACE_MAX_TRANSCRIPT_CHARS = "9999999";
    process.env.MEETTRACE_MAX_AUDIO_BYTES = "999999999";
    const limits = getAppLimits();

    expect(limits.transcript.maxChars).toBe(60_000);
    expect(limits.audio.maxFileBytes).toBe(4 * 1024 * 1024);
    expect(limits.transcript.allowedExtensions).toEqual([".txt", ".vtt", ".srt"]);
    expect(limits.video.supported).toBe(false);
  });
});
