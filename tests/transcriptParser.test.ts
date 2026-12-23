import { describe, expect, it } from "vitest";
import { POST as ingestPost } from "@/app/api/ingest/route";
import {
  SAMPLE_MEETING_TITLE,
  SAMPLE_MEETING_TRANSCRIPT,
} from "@/data/sampleMeeting";
import { processTranscriptInput } from "@/lib/parsers/transcript";
import {
  decodeAndValidateUtf8FileBytes,
  MAX_TRANSCRIPT_CHARS,
  MAX_TRANSCRIPT_NONEMPTY_LINES,
} from "@/lib/validation/transcript";

describe("Stage 3 transcript ingestion & preprocessing", () => {
  it("parses Format 2 transcript with timestamps and preserves originalLine", () => {
    const input = [
      "[00:01:20] Anil: I will complete the backend.",
      "[00:01:35] Ravi: Agreed.",
    ].join("\r\n");

    const result = processTranscriptInput(input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.speakers).toEqual(["Anil", "Ravi"]);
    expect(result.segments).toEqual([
      {
        id: "L001",
        speaker: "Anil",
        timestamp: "00:01:20",
        text: "I will complete the backend.",
        originalLine: 1,
      },
      {
        id: "L002",
        speaker: "Ravi",
        timestamp: "00:01:35",
        text: "Agreed.",
        originalLine: 2,
      },
    ]);
  });

  it("parses Format 1 transcript without timestamps", () => {
    const input = [
      "Anil: I will complete the backend tomorrow.",
      "Ravi: We should test the application.",
    ].join("\n");

    const result = processTranscriptInput(input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.stats.hasTimestamps).toBe(false);
    expect(result.stats.detectedFormat).toBe("speaker-labeled");
    expect(result.segments).toEqual([
      {
        id: "L001",
        speaker: "Anil",
        timestamp: null,
        text: "I will complete the backend tomorrow.",
        originalLine: 1,
      },
      {
        id: "L002",
        speaker: "Ravi",
        timestamp: null,
        text: "We should test the application.",
        originalLine: 2,
      },
    ]);
  });

  it("parses Format 3 plain paragraphs without inventing speaker identities", () => {
    const input = [
      "We reviewed the release checklist and confirmed staging is stable.",
      "Database migrations finished cleanly.",
      "",
      "Billing integration remains open until finance approves fees.",
    ].join("\n");

    const result = processTranscriptInput(input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.speakers).toEqual([]);
    expect(result.stats.detectedFormat).toBe("plain-paragraphs");
    expect(result.segments).toEqual([
      {
        id: "L001",
        speaker: null,
        timestamp: null,
        text: "We reviewed the release checklist and confirmed staging is stable. Database migrations finished cleanly.",
        originalLine: 1,
      },
      {
        id: "L002",
        speaker: null,
        timestamp: null,
        text: "Billing integration remains open until finance approves fees.",
        originalLine: 4,
      },
    ]);
  });

  it("does not treat URLs or standalone clock times as speaker names", () => {
    const input = [
      "https://meettrace.ai/docs: review section 2 before launch.",
      "",
      "http://localhost:3000:8080/health failed during test.",
      "",
      "10:30 AM we decided to postpone the deployment.",
    ].join("\n");

    const result = processTranscriptInput(input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.speakers).toEqual([]);
    expect(result.segments.every((s) => s.speaker === null)).toBe(true);
    expect(result.segments[0]?.text).toContain("https://meettrace.ai/docs");
    expect(result.segments[2]?.text).toContain("10:30 AM");
  });

  it("preserves duplicate sentences as separate addressable segments", () => {
    const input = [
      "Maya: Agreed.",
      "Ravi: Let's ship.",
      "Maya: Agreed.",
    ].join("\n");

    const result = processTranscriptInput(input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.segments).toHaveLength(3);
    expect(result.segments[0]?.id).toBe("L001");
    expect(result.segments[2]?.id).toBe("L003");
    expect(result.segments[0]?.originalLine).toBe(1);
    expect(result.segments[2]?.originalLine).toBe(3);
  });

  it("rejects empty and whitespace-only input", () => {
    const empty = processTranscriptInput("   \r\n\t\n  ");
    expect(empty.ok).toBe(false);
    if (!empty.ok) {
      expect(empty.code).toBe("EMPTY_CONTENT");
    }
  });

  it("rejects unsupported extensions, invalid binary bytes, and invalid UTF-8", () => {
    const pdfRes = decodeAndValidateUtf8FileBytes(
      new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]),
      "notes.pdf",
    );
    expect(pdfRes.ok).toBe(false);
    if (!pdfRes.ok) expect(pdfRes.code).toBe("UNSUPPORTED_FILE");

    const binaryTxtRes = decodeAndValidateUtf8FileBytes(
      new Uint8Array([0x41, 0x6e, 0x69, 0x6c, 0x00, 0x01]),
      "corrupt.txt",
    );
    expect(binaryTxtRes.ok).toBe(false);
    if (!binaryTxtRes.ok) expect(binaryTxtRes.code).toBe("INVALID_BINARY");

    const invalidUtf8Res = decodeAndValidateUtf8FileBytes(
      new Uint8Array([0xff, 0xfe, 0xfd]),
      "bad-encoding.txt",
    );
    expect(invalidUtf8Res.ok).toBe(false);
    if (!invalidUtf8Res.ok) expect(invalidUtf8Res.code).toBe("INVALID_UTF8");
  });

  it("handles Unicode text and Telugu + English mixed transcripts", () => {
    const input = [
      "[00:00:10] అనిల్: రేపు backend deployment పూర్తి చేస్తాను.",
      "[00:00:24] Ravi: సరే, checkout flow కూడా test చేద్దాం — thanks José!",
    ].join("\n");

    const result = processTranscriptInput(input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.speakers).toEqual(["అనిల్", "Ravi"]);
    expect(result.segments).toHaveLength(2);
    expect(result.segments[0]?.text).toBe(
      "రేపు backend deployment పూర్తి చేస్తాను.",
    );
    expect(result.segments[1]?.text).toContain("checkout flow");
    expect(result.segments[1]?.text).toContain("José!");
  });

  it("rejects oversized inputs exceeding 20,000 characters or 300 non-empty lines", () => {
    const tooManyChars = "a".repeat(MAX_TRANSCRIPT_CHARS + 1);
    const charResult = processTranscriptInput(tooManyChars);
    expect(charResult.ok).toBe(false);
    if (!charResult.ok) {
      expect(charResult.code).toBe("EXCEEDS_CHAR_LIMIT");
    }

    const tooManyLines = Array.from(
      { length: MAX_TRANSCRIPT_NONEMPTY_LINES + 1 },
      (_, idx) => `Maya: Line ${idx + 1}`,
    ).join("\n");
    const lineResult = processTranscriptInput(tooManyLines);
    expect(lineResult.ok).toBe(false);
    if (!lineResult.ok) {
      expect(lineResult.code).toBe("EXCEEDS_LINE_LIMIT");
    }
  });

  it("processes the Product Launch Planning sample into exactly 7 addressable segments", async () => {
    const req = new Request("http://localhost:3000/api/ingest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: SAMPLE_MEETING_TITLE,
        meetingDate: "2026-12-22",
        transcript: SAMPLE_MEETING_TRANSCRIPT,
      }),
    });

    const res = await ingestPost(req);
    expect(res.status).toBe(200);

    const payload = (await res.json()) as {
      ok: boolean;
      title: string;
      speakers: string[];
      segments: Array<{
        id: string;
        speaker: string | null;
        timestamp: string | null;
        text: string;
        originalLine: number;
      }>;
    };

    expect(payload.ok).toBe(true);
    expect(payload.title).toBe("Product Launch Planning");
    expect(payload.speakers).toEqual(["Maya", "Ravi", "Dev"]);
    expect(payload.segments).toHaveLength(7);
    expect(payload.segments.map((s) => s.id)).toEqual([
      "L001",
      "L002",
      "L003",
      "L004",
      "L005",
      "L006",
      "L007",
    ]);
    expect(payload.segments.map((s) => s.originalLine)).toEqual([
      1, 3, 6, 9, 12, 14, 16,
    ]);
    expect(payload.segments[1]?.text).toBe(
      "Let's keep the current provider for now. Agreed?",
    );
    expect(payload.segments[6]?.text).toBe(
      "Do we need legal approval? That is still open.",
    );
  });

  it("enforces file upload validation on POST /api/ingest multipart requests", async () => {
    const formData = new FormData();
    const binaryFile = new File(
      [new Uint8Array([0x25, 0x50, 0x44, 0x46])],
      "transcript.pdf",
      { type: "application/pdf" },
    );
    formData.append("file", binaryFile);

    const req = new Request("http://localhost:3000/api/ingest", {
      method: "POST",
      body: formData,
    });

    const res = await ingestPost(req);
    expect(res.status).toBe(415);
    const json = (await res.json()) as { ok: boolean; code: string };
    expect(json.ok).toBe(false);
    expect(json.code).toBe("UNSUPPORTED_FILE");
  });
});
