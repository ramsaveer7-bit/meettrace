"use client";

import { apiUrl } from "@/lib/config/apiBase";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileAudio,
  Loader2,
  Mic,
  ShieldAlert,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useHealthStatus } from "@/hooks/useHealthStatus";
import { buildAiRequestHeaders } from "@/lib/security/clientAccessToken";
import { cn } from "@/lib/utils/cn";
import {
  MAX_AUDIO_FILE_BYTES,
  validateAudioBuffer,
  validateAudioFileMetadata,
} from "@/lib/validation/audio";

interface AudioUploadSectionProps {
  disabled?: boolean;
  onTranscriptGenerated: (transcript: string, sourceLabel: string) => void;
  onAuthErrorCode?: (code: string | null) => void;
}

function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) {
    return "Duration unavailable";
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AudioUploadSection({
  disabled = false,
  onTranscriptGenerated,
  onAuthErrorCode,
}: AudioUploadSectionProps) {
  const { data: healthData } = useHealthStatus();
  const maxAudioBytes =
    healthData?.limits?.maxAudioFileBytes ?? MAX_AUDIO_FILE_BYTES;
  const maxAudioMbLabel = (maxAudioBytes / (1024 * 1024))
    .toFixed(1)
    .replace(/\.0$/, "");
  const audioUnavailableNotice =
    healthData && !healthData.checks.audioProcessingAvailable
      ? healthData.checks.statusSummary === "presenter_required"
        ? "Presenter access required before transcribing audio recordings."
        : "Recording processing unavailable on this deployment."
      : null;
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [formatLabel, setFormatLabel] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState<number | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [progressStage, setProgressStage] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      abortRef.current?.abort();
    };
  }, [audioUrl]);

  function clearAudioSelection() {
    abortRef.current?.abort();
    abortRef.current = null;
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setSelectedFile(null);
    setAudioUrl(null);
    setFormatLabel(null);
    setDurationSec(null);
    setConsentChecked(false);
    setTranscribing(false);
    setProgressStage(null);
    setErrorMsg(null);
    setNoticeMsg(null);
  }

  async function handleSelectAudioFile(file: File | undefined) {
    if (!file || disabled || transcribing) return;
    setErrorMsg(null);
    setNoticeMsg(null);

    const meta = validateAudioFileMetadata({
      fileName: file.name,
      mimeType: file.type || "",
      byteLength: file.size,
    });

    if (!meta.ok) {
      setErrorMsg(meta.error);
      return;
    }

    try {
      const headerSlice = await file
        .slice(0, Math.min(file.size, 512))
        .arrayBuffer();
      const fullEnough =
        file.size <= 512
          ? new Uint8Array(headerSlice)
          : new Uint8Array(await file.slice(0, 512).arrayBuffer());

      // Check full buffer if small (e.g. header-only WAV) or check header prefix + actual length
      const probeBytes =
        file.size <= 4096
          ? new Uint8Array(await file.arrayBuffer())
          : fullEnough;

      const sigCheck = validateAudioBuffer({
        fileName: file.name,
        mimeType: file.type || "",
        bytes: probeBytes,
      });

      if (!sigCheck.ok) {
        setErrorMsg(sigCheck.error);
        return;
      }

      if (audioUrl) URL.revokeObjectURL(audioUrl);
      const nextUrl = URL.createObjectURL(file);
      setSelectedFile(file);
      setAudioUrl(nextUrl);
      setFormatLabel(meta.formatInfo.label);
      setDurationSec(null);
      setConsentChecked(false);
    } catch {
      setErrorMsg("Unable to read selected audio recording.");
    }
  }

  function handleFileInputChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    void handleSelectAudioFile(file);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    if (disabled || transcribing) return;
    const file = e.dataTransfer.files?.[0];
    void handleSelectAudioFile(file);
  }

  function handleCancelActiveTranscription() {
    abortRef.current?.abort();
    abortRef.current = null;
    setTranscribing(false);
    setProgressStage(null);
    setNoticeMsg("Transcription cancelled before completion.");
  }

  async function handleTranscribe() {
    if (!selectedFile || !consentChecked || transcribing) return;
    setErrorMsg(null);
    setNoticeMsg(null);
    setTranscribing(true);
    setProgressStage("Uploading recording to server & verifying audio signature…");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const formData = new FormData();
      formData.append("audio", selectedFile);
      formData.append("consent", "true");

      setProgressStage("Transcribing speech verbatim via Google Gemini API…");

      const res = await fetch(apiUrl("/api/transcribe"), {
        method: "POST",
        credentials: "include",
        headers: buildAiRequestHeaders(),
        body: formData,
        signal: controller.signal,
      });

      const json = (await res.json()) as {
        ok: boolean;
        transcript?: string;
        model?: string;
        format?: string;
        error?: string;
        code?: string;
      };

      if (!res.ok || !json.ok || !json.transcript) {
        onAuthErrorCode?.(json.code ?? null);
        setErrorMsg(
          json.error ?? `Audio transcription failed (HTTP ${res.status}).`,
        );
        setProgressStage(null);
        return;
      }
      onAuthErrorCode?.(null);

      setProgressStage("Populating editable transcript…");
      onTranscriptGenerated(
        json.transcript,
        `${selectedFile.name} (transcribed via ${json.model ?? "Gemini"})`,
      );
      setNoticeMsg(
        "Audio transcribed verbatim into the editable transcript above. Review and correct any words or speaker labels before clicking Analyze Meeting.",
      );
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      setErrorMsg(
        "Network error while sending audio recording for transcription.",
      );
    } finally {
      abortRef.current = null;
      setTranscribing(false);
      setProgressStage(null);
    }
  }

  return (
    <div className="mt-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--accent-secondary)] text-[var(--accent-primary)]">
            <Mic className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">
              Optional Audio Recording Transcription
            </h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              MP3, WAV, or M4A up to {maxAudioMbLabel} MB · Converted into editable transcript text
            </p>
          </div>
        </div>
        <Badge variant="neutral">MP3 · WAV · M4A</Badge>
      </div>

      {audioUnavailableNotice ? (
        <div
          role="status"
          className="mb-3 flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[11px] text-[var(--text-secondary)]"
        >
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning)]" aria-hidden="true" />
          <span>{audioUnavailableNotice}</span>
        </div>
      ) : null}

      {!selectedFile ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled && !transcribing) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={cn(
            "flex flex-col items-center justify-center rounded-[var(--radius-md)] border border-dashed px-4 py-5 text-center transition-colors",
            isDragging
              ? "border-[var(--accent-primary)] bg-[var(--accent-secondary)]/45"
              : "border-[var(--border-strong)] bg-[var(--bg-surface)]",
          )}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a"
            onChange={handleFileInputChange}
            disabled={disabled || transcribing}
            className="sr-only"
            aria-label="Upload audio recording"
          />
          <FileAudio
            className="mb-2 h-5 w-5 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <p className="text-xs font-medium text-[var(--text-primary)]">
            Drag and drop an MP3, WAV, or M4A recording here
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
            Short test recordings up to 3 MB · Audio is never stored permanently
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="mt-3"
            disabled={disabled || transcribing}
            onClick={() => inputRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Select Audio File</span>
          </Button>
        </div>
      ) : (
        <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-[var(--text-primary)]">
                {selectedFile.name}
              </p>
              <p className="font-mono-code text-[11px] text-[var(--text-muted)]">
                {formatLabel ?? "Audio"} · {formatFileSize(selectedFile.size)} ·{" "}
                {formatDuration(durationSec)}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearAudioSelection}
              title="Cancel and remove selected recording before transcription"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{transcribing ? "Cancel & Remove" : "Remove Audio"}</span>
            </Button>
          </div>

          {audioUrl ? (
            <audio
              controls
              preload="metadata"
              src={audioUrl}
              onLoadedMetadata={(e) => {
                const dur = e.currentTarget.duration;
                if (Number.isFinite(dur) && dur > 0) setDurationSec(dur);
              }}
              className="w-full h-9"
            />
          ) : null}

          {/* Explicit Audio Consent Notice */}
          <div className="rounded-[var(--radius-sm)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]/45 p-2.5">
            <label className="flex cursor-pointer items-start gap-2 text-[11px] text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={consentChecked}
                disabled={transcribing}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--accent-primary)]"
              />
              <span>
                <strong className="inline-flex items-center gap-1">
                  <ShieldAlert className="h-3 w-3 text-[var(--status-warning)]" />
                  Audio Privacy Consent:
                </strong>{" "}
                I consent to sending this recording to the server-side Google Gemini
                API solely for verbatim transcription. Audio bytes stay in memory
                during transcription and are never saved persistently.
              </span>
            </label>
          </div>

          {progressStage ? (
            <div className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[11px] text-[var(--text-primary)]">
              <span className="inline-flex items-center gap-2">
                <Loader2
                  className="h-3.5 w-3.5 animate-spin text-[var(--accent-primary)]"
                  aria-hidden="true"
                />
                <span>{progressStage}</span>
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleCancelActiveTranscription}
              >
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Cancel</span>
              </Button>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={transcribing}
              onClick={clearAudioSelection}
            >
              Cancel before submission
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={!consentChecked || transcribing || disabled}
              onClick={() => void handleTranscribe()}
            >
              {transcribing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Transcribing…</span>
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Transcribe Audio</span>
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      {errorMsg ? (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      ) : null}

      {noticeMsg ? (
        <div className="mt-3 flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-decision-border)] bg-[var(--accent-secondary)] px-3 py-2 text-xs text-[var(--accent-secondary-text)]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{noticeMsg}</span>
        </div>
      ) : null}
    </div>
  );
}
