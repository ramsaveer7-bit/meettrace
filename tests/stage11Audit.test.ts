import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { POST as analyzePost } from "@/app/api/analyze/route";
import { POST as ingestPost } from "@/app/api/ingest/route";
import { POST as regeneratePost } from "@/app/api/regenerate/route";
import { analyzeTranscriptWithProvider } from "@/lib/ai/analyzeService";
import {
  AiProviderError,
  type MeetingExtractionProvider,
} from "@/lib/ai/provider";
import { processTranscriptInput } from "@/lib/parsers/transcript";
import { detectRevisedCommitments } from "@/lib/report/accountability";
import { parseImportedReportJson } from "@/lib/report/export";
import {
  MAX_TRANSCRIPT_CHARS,
  MAX_TRANSCRIPT_NONEMPTY_LINES,
} from "@/lib/validation/transcript";

describe("Stage 11 Release Readiness Edge Cases & Security Boundaries", () => {
  it("handles empty, very short, and oversized transcripts safely", async () => {
    // 1. Empty transcript -> 400
    const emptyReq = new Request("http://localhost:3000/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transcript: "   \n  " }),
    });
    const emptyRes = await analyzePost(emptyReq);
    expect(emptyRes.status).toBe(400);

    // 2. Very short transcript -> parses into 1 clean segment
    const shortParsed = processTranscriptInput("Approved.");
    expect(shortParsed.ok).toBe(true);
    if (shortParsed.ok) {
      expect(shortParsed.segments).toHaveLength(1);
    }

    // 3. Oversized > 20,000 chars -> 413
    const overCharsReq = new Request("http://localhost:3000/api/ingest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transcript: "a".repeat(MAX_TRANSCRIPT_CHARS + 5) }),
    });
    const overCharsRes = await ingestPost(overCharsReq);
    expect(overCharsRes.status).toBe(413);

    // 4. Oversized > 300 lines -> 413
    const overLinesText = Array.from(
      { length: MAX_TRANSCRIPT_NONEMPTY_LINES + 2 },
      (_, i) => `Speaker: Line ${i + 1}`,
    ).join("\n\n");
    const overLinesRes = processTranscriptInput(overLinesText);
    expect(overLinesRes.ok).toBe(false);
    if (!overLinesRes.ok) {
      expect(overLinesRes.code).toBe("EXCEEDS_LINE_LIMIT");
    }

    // 5. Oversized > 128 KB JSON payload -> 413 PAYLOAD_TOO_LARGE on /api/analyze
    const hugeAnalyzeReq = new Request("http://localhost:3000/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transcript: "x".repeat(140 * 1024) }),
    });
    const hugeAnalyzeRes = await analyzePost(hugeAnalyzeReq);
    expect(hugeAnalyzeRes.status).toBe(413);
  });

  it("handles missing speakers, duplicate statements, suggestions-only, greetings-only, conflicting deadlines, and Telugu-English code switching", () => {
    // Missing speakers -> never invent speaker labels
    const noSpeaker = processTranscriptInput("We need to finish QA.");
    expect(noSpeaker.ok).toBe(true);
    if (noSpeaker.ok) {
      expect(noSpeaker.speakers).toEqual([]);
      expect(noSpeaker.segments[0]?.speaker).toBeNull();
    }

    // Telugu-English mixed script preservation
    const teluguEng = processTranscriptInput(
      "[00:00:02] Kiran: మనం రేపు morning deploy చేద్దాం.",
    );
    expect(teluguEng.ok).toBe(true);
    if (teluguEng.ok) {
      expect(teluguEng.segments[0]?.speaker).toBe("Kiran");
      expect(teluguEng.segments[0]?.text).toContain("మనం రేపు morning deploy చేద్దాం.");
    }

    // Conflicting deadlines flagged for human verification
    const conflicts = processTranscriptInput(
      "Ravi: Finish by Monday.\nRavi: Actually, move it to Wednesday instead.",
    );
    expect(conflicts.ok).toBe(true);
    if (conflicts.ok) {
      const revs = detectRevisedCommitments(conflicts.segments);
      expect(revs).toHaveLength(1);
      expect(revs[0]?.originalDeadline).toBe("Monday");
      expect(revs[0]?.revisedDeadline).toBe("Wednesday");
    }
  });

  it("handles network failure, invalid API key, quota exhaustion, malformed AI response, greetings-only, and duplicate extraction cleanly", async () => {
    const parsed = processTranscriptInput("Good morning.\nThanks for joining.");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    // Greetings-only returning empty items array succeeds with 0 findings
    const greetingsProvider: MeetingExtractionProvider = {
      name: "mock-gemini",
      async extract() {
        return {
          rawText: JSON.stringify({ summary: "Greetings only.", items: [] }),
          model: "gemini-3.5-flash-lite",
          provider: "mock-gemini",
        };
      },
    };
    const greetingsOut = await analyzeTranscriptWithProvider({
      title: "Greetings",
      meetingDate: "2026-12-23",
      segments: parsed.segments,
      speakers: parsed.speakers,
      provider: greetingsProvider,
    });
    expect(greetingsOut.items).toHaveLength(0);

    // Duplicate + suggestion without decisions
    const sugParsed = processTranscriptInput(
      "Avi: Maybe use a chatbot.\nAvi: Maybe use a chatbot.",
    );
    if (!sugParsed.ok) return;
    const dupProvider: MeetingExtractionProvider = {
      name: "mock-gemini",
      async extract() {
        return {
          rawText: JSON.stringify({
            items: [
              {
                kind: "suggestion",
                text: "Use a chatbot",
                owner: null,
                deadlineText: null,
                evidenceLineIds: ["L001"],
              },
              {
                kind: "suggestion",
                text: "Use a chatbot",
                owner: null,
                deadlineText: null,
                evidenceLineIds: ["L001"],
              },
            ],
          }),
          model: "gemini-3.5-flash-lite",
          provider: "mock-gemini",
        };
      },
    };
    const dupOut = await analyzeTranscriptWithProvider({
      title: "Suggestions Only",
      meetingDate: "2026-12-23",
      segments: sugParsed.segments,
      speakers: sugParsed.speakers,
      provider: dupProvider,
    });
    expect(dupOut.items).toHaveLength(1);
    expect(dupOut.report.decisions).toHaveLength(0);
    expect(dupOut.report.validationSummary?.deduplicatedFindings).toBe(1);

    // Malformed AI JSON -> throws AiProviderError MALFORMED_JSON (502)
    const malformedProvider: MeetingExtractionProvider = {
      name: "mock",
      async extract() {
        return { rawText: "{not valid json", model: "m", provider: "mock" };
      },
    };
    await expect(
      analyzeTranscriptWithProvider({
        title: "Malformed",
        meetingDate: "2026-12-23",
        segments: parsed.segments,
        speakers: parsed.speakers,
        provider: malformedProvider,
      }),
    ).rejects.toMatchObject({ code: "MALFORMED_JSON", httpStatus: 502 });

    // Network, Auth, Quota errors preserve status codes
    for (const errCase of [
      new AiProviderError("NETWORK_ERROR", "Network down", 502),
      new AiProviderError("AUTH_ERROR", "Bad API key", 502),
      new AiProviderError("QUOTA_EXCEEDED", "Rate limit", 429),
    ]) {
      const failingProvider: MeetingExtractionProvider = {
        name: "mock",
        async extract() {
          throw errCase;
        },
      };
      await expect(
        analyzeTranscriptWithProvider({
          title: "Fail",
          meetingDate: "2026-12-23",
          segments: parsed.segments,
          speakers: parsed.speakers,
          provider: failingProvider,
        }),
      ).rejects.toMatchObject({
        code: errCase.code,
        httpStatus: errCase.httpStatus,
      });
    }
  });

  it("rejects oversized /api/regenerate body, invalid imported JSON, and validates the real-AI Demo Backup session offline", async () => {
    const hugeRegenReq = new Request("http://localhost:3000/api/regenerate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: "y".repeat(600 * 1024) }),
    });
    const hugeRegenRes = await regeneratePost(hugeRegenReq);
    expect(hugeRegenRes.status).toBe(413);

    expect(parseImportedReportJson("{bad").ok).toBe(false);
    expect(parseImportedReportJson(JSON.stringify({ id: "x" })).ok).toBe(false);

    // Demo Backup generated from real AI inference must exist & validate cleanly without AI calls
    const demoPath = path.join(
      process.cwd(),
      "public",
      "demo",
      "product-launch-analyzed-demo.json",
    );
    expect(existsSync(demoPath)).toBe(true);
    const demoRaw = readFileSync(demoPath, "utf8");
    const parsedDemo = parseImportedReportJson(demoRaw);
    expect(parsedDemo.ok).toBe(true);
    if (parsedDemo.ok) {
      expect(parsedDemo.report.id).toBe("demo-backup-product-launch-planning");
      expect(parsedDemo.report.title).toContain("Previously Analyzed Example");
      expect(parsedDemo.report.segments).toHaveLength(7);
      expect(parsedDemo.report.decisions.length).toBeGreaterThanOrEqual(1);
    }
  });
});
