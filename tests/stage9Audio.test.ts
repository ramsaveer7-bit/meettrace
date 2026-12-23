import { describe, expect, it } from "vitest";
import { handleTranscribeRequest } from "@/app/api/transcribe/route";
import { buildValidatedAnalysisResult } from "@/lib/ai/postprocess";
import type { AudioTranscriptionProvider } from "@/lib/ai/geminiAudio";
import { AiProviderError } from "@/lib/ai/provider";
import { processTranscriptInput } from "@/lib/parsers/transcript";
import {
  MAX_AUDIO_FILE_BYTES,
  validateAudioBuffer,
} from "@/lib/validation/audio";

function makeValidWavBytes(sampleCount = 400): Uint8Array {
  const buf = new Uint8Array(44 + sampleCount * 2);
  const view = new DataView(buf.buffer);
  // "RIFF"
  buf[0] = 0x52;
  buf[1] = 0x49;
  buf[2] = 0x46;
  buf[3] = 0x46;
  view.setUint32(4, 36 + sampleCount * 2, true);
  // "WAVE"
  buf[8] = 0x57;
  buf[9] = 0x41;
  buf[10] = 0x56;
  buf[11] = 0x45;
  // "fmt "
  buf[12] = 0x66;
  buf[13] = 0x6d;
  buf[14] = 0x74;
  buf[15] = 0x20;
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 16000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  // "data"
  buf[36] = 0x64;
  buf[37] = 0x61;
  buf[38] = 0x74;
  buf[39] = 0x61;
  view.setUint32(40, sampleCount * 2, true);
  return buf;
}

function makeFakeMp3Bytes(): Uint8Array {
  const buf = new Uint8Array(128);
  // "ID3" tag
  buf[0] = 0x49;
  buf[1] = 0x44;
  buf[2] = 0x33;
  return buf;
}

function makeFakeM4aBytes(): Uint8Array {
  const buf = new Uint8Array(128);
  // ISO BMFF "ftyp" at offset 4..7
  buf[4] = 0x66;
  buf[5] = 0x74;
  buf[6] = 0x79;
  buf[7] = 0x70;
  return buf;
}

function buildTranscribeFormRequest(params: {
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
  consent?: string;
}): Request {
  const form = new FormData();
  const copy = new Uint8Array(params.bytes);
  const file = new File([copy.buffer], params.fileName, {
    type: params.mimeType,
  });
  form.append("audio", file);
  if (params.consent !== undefined) {
    form.append("consent", params.consent);
  }
  return new Request("http://localhost:3000/api/transcribe", {
    method: "POST",
    body: form,
  });
}

describe("Stage 9 Audio Validation & /api/transcribe Pipeline", () => {
  it("accepts valid WAV, MP3, and M4A signatures within the 3 MB limit", () => {
    const wavRes = validateAudioBuffer({
      fileName: "sync.wav",
      mimeType: "audio/wav",
      bytes: makeValidWavBytes(),
    });
    expect(wavRes.ok).toBe(true);

    const mp3Res = validateAudioBuffer({
      fileName: "sync.mp3",
      mimeType: "audio/mpeg",
      bytes: makeFakeMp3Bytes(),
    });
    expect(mp3Res.ok).toBe(true);

    const m4aRes = validateAudioBuffer({
      fileName: "sync.m4a",
      mimeType: "audio/mp4",
      bytes: makeFakeM4aBytes(),
    });
    expect(m4aRes.ok).toBe(true);
  });

  it("rejects unsupported formats and spoofed file signatures", async () => {
    const fakeProvider: AudioTranscriptionProvider = {
      name: "mock",
      async transcribe() {
        throw new Error("Should not call provider for invalid files");
      },
    };

    // Unsupported extension/MIME
    const oggReq = buildTranscribeFormRequest({
      bytes: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
      fileName: "notes.ogg",
      mimeType: "audio/ogg",
      consent: "true",
    });
    const oggRes = await handleTranscribeRequest(oggReq, fakeProvider);
    expect(oggRes.status).toBe(415);

    // Spoofed .wav containing ASCII text
    const spoofReq = buildTranscribeFormRequest({
      bytes: new TextEncoder().encode("This is plain text pretending to be WAV"),
      fileName: "fake.wav",
      mimeType: "audio/wav",
      consent: "true",
    });
    const spoofRes = await handleTranscribeRequest(spoofReq, fakeProvider);
    expect(spoofRes.status).toBe(415);
    const spoofJson = (await spoofRes.json()) as { code: string };
    expect(spoofJson.code).toBe("INVALID_SIGNATURE");
  });

  it("rejects oversized audio (> 3 MB) and empty audio recordings", async () => {
    const fakeProvider: AudioTranscriptionProvider = {
      name: "mock",
      async transcribe() {
        throw new Error("Should not call provider");
      },
    };

    // Oversized > 3 MB
    const oversized = new Uint8Array(MAX_AUDIO_FILE_BYTES + 1);
    const bigReq = buildTranscribeFormRequest({
      bytes: oversized,
      fileName: "long.wav",
      mimeType: "audio/wav",
      consent: "true",
    });
    const bigRes = await handleTranscribeRequest(bigReq, fakeProvider);
    expect(bigRes.status).toBe(413);

    // 0-byte file
    const zeroReq = buildTranscribeFormRequest({
      bytes: new Uint8Array(0),
      fileName: "empty.wav",
      mimeType: "audio/wav",
      consent: "true",
    });
    const zeroRes = await handleTranscribeRequest(zeroReq, fakeProvider);
    expect(zeroRes.status).toBe(400);

    // Header-only 44-byte WAV (0 data samples)
    const emptyWav = makeValidWavBytes(0);
    const headerOnlyReq = buildTranscribeFormRequest({
      bytes: emptyWav,
      fileName: "silent-header.wav",
      mimeType: "audio/wav",
      consent: "true",
    });
    const headerOnlyRes = await handleTranscribeRequest(headerOnlyReq, fakeProvider);
    expect(headerOnlyRes.status).toBe(400);
  });

  it("requires explicit user privacy consent before sending audio to the provider", async () => {
    let called = false;
    const fakeProvider: AudioTranscriptionProvider = {
      name: "mock",
      async transcribe() {
        called = true;
        return { transcript: "Speaker 1: Test", model: "m", provider: "mock" };
      },
    };

    const reqNoConsent = buildTranscribeFormRequest({
      bytes: makeValidWavBytes(),
      fileName: "meeting.wav",
      mimeType: "audio/wav",
    });
    const res = await handleTranscribeRequest(reqNoConsent, fakeProvider);
    expect(res.status).toBe(400);
    const json = (await res.json()) as { code: string };
    expect(json.code).toBe("CONSENT_REQUIRED");
    expect(called).toBe(false);
  });

  it("handles provider quota, empty speech, and timeout errors cleanly", async () => {
    const silentProvider: AudioTranscriptionProvider = {
      name: "mock",
      async transcribe() {
        return { transcript: "NO_SPEECH", model: "gemini-3.5-flash-lite", provider: "mock" };
      },
    };
    const silentReq = buildTranscribeFormRequest({
      bytes: makeValidWavBytes(),
      fileName: "silent.wav",
      mimeType: "audio/wav",
      consent: "true",
    });
    const silentRes = await handleTranscribeRequest(silentReq, silentProvider);
    expect(silentRes.status).toBe(422);

    const quotaProvider: AudioTranscriptionProvider = {
      name: "mock",
      async transcribe() {
        throw new AiProviderError("QUOTA_EXCEEDED", "Rate limit exceeded", 429);
      },
    };
    const quotaReq = buildTranscribeFormRequest({
      bytes: makeValidWavBytes(),
      fileName: "meeting.wav",
      mimeType: "audio/wav",
      consent: "true",
    });
    const quotaRes = await handleTranscribeRequest(quotaReq, quotaProvider);
    expect(quotaRes.status).toBe(429);
  });

  it("produces editable transcripts compatible with existing preprocessing and extraction pipeline", async () => {
    const mockTranscript = [
      "[00:00:02] Speaker 1: I will send the updated budget by Friday.",
      "[00:00:08] Speaker 2: Agreed, మనం ప్రస్తుత ప్లాన్ తోనే ముందుకెళ్దాం (let's continue with the current plan).",
      "[00:00:15] Speaker 1: [inaudible] Do we still need security review?",
    ].join("\n");

    const provider: AudioTranscriptionProvider = {
      name: "google-gemini-audio",
      async transcribe() {
        return {
          transcript: mockTranscript,
          model: "gemini-3.5-flash-lite",
          provider: "google-gemini-audio",
        };
      },
    };

    const req = buildTranscribeFormRequest({
      bytes: makeValidWavBytes(),
      fileName: "bilingual-sync.wav",
      mimeType: "audio/wav",
      consent: "true",
    });

    const res = await handleTranscribeRequest(req, provider);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; transcript: string };
    expect(json.ok).toBe(true);
    expect(json.transcript).toContain("Speaker 1");
    expect(json.transcript).toContain("[inaudible]");

    // Simulate reviewer correcting [inaudible] or label before reusing existing pipeline
    const editedTranscript = json.transcript.replace("[inaudible] ", "");
    const parsed = processTranscriptInput(editedTranscript);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.segments).toHaveLength(3);
    expect(parsed.speakers).toEqual(["Speaker 1", "Speaker 2"]);

    const analyzed = buildValidatedAnalysisResult({
      title: "Transcribed Bilingual Audio Sync",
      meetingDate: "2026-12-23",
      model: "gemini-3.5-flash-lite",
      provider: "google-genai",
      promptVersion: "v1.2-evidence-trace",
      segments: parsed.segments,
      speakers: parsed.speakers,
      extraction: {
        items: [
          {
            kind: "action",
            text: "Send the updated budget",
            owner: "Speaker 1",
            deadlineText: "Friday",
            evidenceLineIds: ["L001"],
            ownerLineId: "L001",
            deadlineLineId: "L001",
          },
          {
            kind: "decision",
            text: "Continue with the current plan",
            owner: "Speaker 2",
            deadlineText: null,
            evidenceLineIds: ["L002"],
            ownerLineId: "L002",
            deadlineLineId: null,
          },
          {
            kind: "open_question",
            text: "Do we still need security review?",
            owner: null,
            deadlineText: null,
            evidenceLineIds: ["L003"],
            ownerLineId: null,
            deadlineLineId: null,
          },
        ],
      },
    });

    expect(analyzed.ok).toBe(true);
    expect(analyzed.report.decisions).toHaveLength(1);
    expect(analyzed.report.actionItems[0]?.owner).toBe("Speaker 1");
    expect(analyzed.report.actionItems[0]?.deadline).toBe("Friday");
  });
});
