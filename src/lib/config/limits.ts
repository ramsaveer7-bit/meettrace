/**
 * Centralized operational limits for MeetTrace AI.
 *
 * Defaults match hackathon and serverless hosting bounds (Vercel / Render)
 * while allowing bounded server-side overrides without risking OOM or
 * platform payload rejections.
 */

export interface MeetTraceLimitsConfig {
  transcript: {
    maxChars: number;
    maxNonEmptyLines: number;
    maxUploadBytes: number;
    maxAnalyzeBodyBytes: number;
    allowedExtensions: readonly [".txt", ".vtt", ".srt"];
  };
  audio: {
    maxFileBytes: number;
    allowedExtensions: readonly [".wav", ".mp3", ".m4a"];
    supportedFormatsLabel: string;
  };
  video: {
    supported: false;
    reason: string;
  };
  rateLimits: {
    windowMs: number;
    defaultAiRequestsPerWindow: number;
    defaultUtilityRequestsPerWindow: number;
    defaultAuthAttemptsPerWindow: number;
    defaultDailyAiCap: number;
  };
}

const HARD_MAX_TRANSCRIPT_CHARS = 60_000;
const HARD_MAX_TRANSCRIPT_LINES = 1_000;
const HARD_MAX_TRANSCRIPT_UPLOAD_BYTES = 512 * 1024; // 512 KB
const HARD_MAX_AUDIO_BYTES = 4 * 1024 * 1024; // Safe under Vercel 4.5 MB function limit

function readBoundedEnvInt(
  envKey: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw =
    typeof process !== "undefined" ? process.env?.[envKey]?.trim() : undefined;
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

export function getAppLimits(): MeetTraceLimitsConfig {
  const maxChars = readBoundedEnvInt(
    "MEETTRACE_MAX_TRANSCRIPT_CHARS",
    20_000,
    1_000,
    HARD_MAX_TRANSCRIPT_CHARS,
  );
  const maxNonEmptyLines = readBoundedEnvInt(
    "MEETTRACE_MAX_TRANSCRIPT_LINES",
    300,
    20,
    HARD_MAX_TRANSCRIPT_LINES,
  );
  const maxUploadBytes = readBoundedEnvInt(
    "MEETTRACE_MAX_UPLOAD_BYTES",
    256 * 1024,
    16 * 1024,
    HARD_MAX_TRANSCRIPT_UPLOAD_BYTES,
  );
  const maxAudioBytes = readBoundedEnvInt(
    "MEETTRACE_MAX_AUDIO_BYTES",
    3 * 1024 * 1024,
    256 * 1024,
    HARD_MAX_AUDIO_BYTES,
  );

  // Compute safe JSON envelope size for /api/analyze around maxChars (UTF-8 worst case + JSON overhead)
  const maxAnalyzeBodyBytes = Math.max(128 * 1024, maxChars * 4 + 32 * 1024);

  const aiWindowLimit = readBoundedEnvInt("AI_RATE_LIMIT_MAX", 25, 1, 500);
  const dailyAiCap = readBoundedEnvInt("AI_DAILY_QUOTA_MAX", 250, 5, 10_000);

  return {
    transcript: {
      maxChars,
      maxNonEmptyLines,
      maxUploadBytes,
      maxAnalyzeBodyBytes,
      allowedExtensions: [".txt", ".vtt", ".srt"],
    },
    audio: {
      maxFileBytes: maxAudioBytes,
      allowedExtensions: [".wav", ".mp3", ".m4a"],
      supportedFormatsLabel: "MP3, WAV, or M4A",
    },
    video: {
      supported: false,
      reason:
        "Video uploads are disabled on serverless hosting to prevent memory and payload-limit failures; extract or upload audio/subtitles instead.",
    },
    rateLimits: {
      windowMs: 5 * 60 * 1000,
      defaultAiRequestsPerWindow: aiWindowLimit,
      defaultUtilityRequestsPerWindow: 60,
      defaultAuthAttemptsPerWindow: 15,
      defaultDailyAiCap: dailyAiCap,
    },
  };
}

export const DEFAULT_APP_LIMITS = getAppLimits();
