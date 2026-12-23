"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiUrl } from "@/lib/config/apiBase";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Info,
  Loader2,
  RefreshCw,
  Server,
  Sparkles,
  SplitSquareHorizontal,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { AudioUploadSection } from "@/components/meetings/AudioUploadSection";
import { AccessTokenGateNotice } from "@/components/security/AccessTokenGateNotice";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  SAMPLE_MEETING_TITLE,
  SAMPLE_MEETING_TRANSCRIPT,
} from "@/data/sampleMeeting";
import { processTranscriptInput } from "@/lib/parsers/transcript";
import { stripTranscriptExtension } from "@/lib/parsers/subtitles";
import { buildAiRequestHeaders } from "@/lib/security/clientAccessToken";
import { saveAnalyzedReport } from "@/lib/storage/sessionState";
import { cn } from "@/lib/utils/cn";
import type { AnalyzeSuccessResponse } from "@/lib/validation/analysis";
import { MeetingReportSchema } from "@/lib/validation/meeting";
import {
  decodeAndNormalizeTranscriptFileBytes,
  MAX_TRANSCRIPT_CHARS,
  MAX_TRANSCRIPT_NONEMPTY_LINES,
  normalizeLineEndings,
  type ParsedTranscriptSegment,
} from "@/lib/validation/transcript";

const QUICK_UPLOAD_KEY = "meettrace_draft_upload_v1";

interface BackendIngestSummary {
  status: "idle" | "uploading" | "verified" | "error";
  progress: number;
  message: string | null;
  segments?: ParsedTranscriptSegment[];
  speakers?: string[];
  title?: string;
  meetingDate?: string;
}

type AnalysisPhase =
  | "idle"
  | "preparing"
  | "analyzing"
  | "validating"
  | "preparing_review"
  | "error";

interface AnalysisProgressState {
  phase: AnalysisPhase;
  completedPhases: Exclude<AnalysisPhase, "idle" | "error">[];
  errorMessage: string | null;
  errorCode: string | null;
}

const ANALYSIS_STAGE_LABELS: {
  key: Exclude<AnalysisPhase, "idle" | "error">;
  label: string;
}[] = [
  { key: "preparing", label: "Preparing transcript" },
  { key: "analyzing", label: "Analyzing conversation" },
  { key: "validating", label: "Validating results" },
  { key: "preparing_review", label: "Preparing review" },
];

function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function NewMeetingPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inFlightRef = useRef(false);

  const [title, setTitle] = useState("");
  const [meetingDate, setMeetingDate] = useState(getTodayIsoDate);
  const [transcript, setTranscript] = useState("");
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [loadedFileName, setLoadedFileName] = useState<string | null>(null);
  const [ingestState, setIngestState] = useState<BackendIngestSummary>({
    status: "idle",
    progress: 0,
    message: null,
  });
  const [analysisState, setAnalysisState] = useState<AnalysisProgressState>({
    phase: "idle",
    completedPhases: [],
    errorMessage: null,
    errorCode: null,
  });

  const normalizedCharCount = useMemo(
    () => normalizeLineEndings(transcript).length,
    [transcript],
  );

  const nonEmptyLineCount = useMemo(
    () =>
      normalizeLineEndings(transcript)
        .split("\n")
        .filter((line) => line.trim().length > 0).length,
    [transcript],
  );

  const processed = useMemo(
    () => (transcript.length > 0 ? processTranscriptInput(transcript) : null),
    [transcript],
  );

  const verifyViaApiJson = useCallback(
    async (
      nextTranscript: string,
      nextTitle: string,
      nextDate: string,
      sourceLabel: string,
    ) => {
      setIngestState({
        status: "uploading",
        progress: 45,
        message: `Preprocessing ${sourceLabel} via /api/ingest…`,
      });
      try {
        const res = await fetch(apiUrl("/api/ingest"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: nextTitle.trim() || undefined,
            meetingDate: nextDate || undefined,
            transcript: nextTranscript,
          }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          error?: string;
          segments?: ParsedTranscriptSegment[];
          speakers?: string[];
          stats?: { segmentCount: number; nonEmptyLineCount: number };
        };

        if (!res.ok || !data.ok || !data.segments) {
          setIngestState({
            status: "error",
            progress: 0,
            message: data.error ?? `Validation failed (HTTP ${res.status}).`,
          });
          return;
        }

        setIngestState({
          status: "verified",
          progress: 100,
          message: `Verified ${data.stats?.segmentCount ?? data.segments.length} addressable segments via /api/ingest.`,
          segments: data.segments,
          speakers: data.speakers,
        });
      } catch {
        setIngestState({
          status: "error",
          progress: 0,
          message: "Network error reaching /api/ingest.",
        });
      }
    },
    [],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const draftRaw = window.sessionStorage.getItem(QUICK_UPLOAD_KEY);
        if (draftRaw) {
          const draft = JSON.parse(draftRaw) as {
            title?: string;
            transcript?: string;
            fileName?: string;
          };
          const nextTitle = draft.title ?? "";
          const nextTranscript = draft.transcript ?? "";
          if (nextTitle) setTitle(nextTitle);
          if (nextTranscript) setTranscript(nextTranscript);
          if (draft.fileName) setLoadedFileName(draft.fileName);
          window.sessionStorage.removeItem(QUICK_UPLOAD_KEY);
          if (nextTranscript.trim()) {
            void verifyViaApiJson(
              nextTranscript,
              nextTitle,
              getTodayIsoDate(),
              "uploaded draft",
            );
          }
        }
      } catch {
        // Ignore storage read errors safely
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [verifyViaApiJson]);

  async function processUploadedFile(file: File | undefined) {
    if (!file) return;
    setFileError(null);
    setAnalysisState({
      phase: "idle",
      completedPhases: [],
      errorMessage: null,
      errorCode: null,
    });
    setIngestState({
      status: "uploading",
      progress: 25,
      message: `Reading "${file.name}"…`,
    });

    try {
      const buffer = new Uint8Array(await file.arrayBuffer());
      const decoded = decodeAndNormalizeTranscriptFileBytes(buffer, file.name);
      if (!decoded.ok) {
        setFileError(decoded.error);
        setIngestState({
          status: "error",
          progress: 0,
          message: decoded.error,
        });
        return;
      }

      const clientCheck = processTranscriptInput(decoded.text);
      if (!clientCheck.ok) {
        setFileError(clientCheck.error);
        setIngestState({
          status: "error",
          progress: 0,
          message: clientCheck.error,
        });
        return;
      }

      setIngestState({
        status: "uploading",
        progress: 65,
        message: `Uploading "${file.name}" to /api/ingest…`,
      });

      const formData = new FormData();
      formData.append("file", file);
      if (title.trim()) formData.append("title", title.trim());
      if (meetingDate) formData.append("meetingDate", meetingDate);

      const res = await fetch(apiUrl("/api/ingest"), {
        method: "POST",
        credentials: "include",
        body: formData,
      });

      const data = (await res.json()) as {
        ok: boolean;
        error?: string;
        title?: string;
        segments?: ParsedTranscriptSegment[];
        speakers?: string[];
        stats?: { segmentCount: number };
      };

      if (!res.ok || !data.ok || !data.segments) {
        const msg = data.error ?? `Upload failed (HTTP ${res.status}).`;
        setFileError(msg);
        setIngestState({ status: "error", progress: 0, message: msg });
        return;
      }

      setTranscript(decoded.text);
      setLoadedFileName(file.name);
      if (!title.trim()) {
        setTitle(data.title ?? stripTranscriptExtension(file.name));
      }
      setIngestState({
        status: "verified",
        progress: 100,
        message: `Uploaded and verified ${data.stats?.segmentCount ?? data.segments.length} segments from "${file.name}".`,
        segments: data.segments,
        speakers: data.speakers,
      });
    } catch {
      const msg = "Unable to read or upload the selected file.";
      setFileError(msg);
      setIngestState({ status: "error", progress: 0, message: msg });
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    void processUploadedFile(e.target.files?.[0]);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    void processUploadedFile(e.dataTransfer.files[0]);
  }

  function handleLoadSample() {
    setFileError(null);
    setLoadedFileName(null);
    setAnalysisState({
      phase: "idle",
      completedPhases: [],
      errorMessage: null,
      errorCode: null,
    });
    setTitle(SAMPLE_MEETING_TITLE);
    setTranscript(SAMPLE_MEETING_TRANSCRIPT);
    void verifyViaApiJson(
      SAMPLE_MEETING_TRANSCRIPT,
      SAMPLE_MEETING_TITLE,
      meetingDate,
      "sample meeting",
    );
  }

  function handleClearInput() {
    setTitle("");
    setTranscript("");
    setFileError(null);
    setLoadedFileName(null);
    setIngestState({ status: "idle", progress: 0, message: null });
    setAnalysisState({
      phase: "idle",
      completedPhases: [],
      errorMessage: null,
      errorCode: null,
    });
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function handleAnalyzeMeeting() {
    if (inFlightRef.current) return;
    const localCheck = processTranscriptInput(transcript);
    if (!localCheck.ok) {
      setAnalysisState({
        phase: "error",
        completedPhases: [],
        errorMessage: localCheck.error,
        errorCode: localCheck.code,
      });
      return;
    }

    inFlightRef.current = true;
    setFileError(null);
    setAnalysisState({
      phase: "preparing",
      completedPhases: [],
      errorMessage: null,
      errorCode: null,
    });

    try {
      const payload = {
        title: title.trim() || "Untitled Meeting",
        meetingDate: meetingDate || getTodayIsoDate(),
        transcript,
      };

      setAnalysisState({
        phase: "analyzing",
        completedPhases: ["preparing"],
        errorMessage: null,
        errorCode: null,
      });

      const response = await fetch(apiUrl("/api/analyze"), {
        method: "POST",
        credentials: "include",
        headers: buildAiRequestHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(payload),
      });

      setAnalysisState({
        phase: "validating",
        completedPhases: ["preparing", "analyzing"],
        errorMessage: null,
        errorCode: null,
      });

      let json: unknown;
      try {
        json = await response.json();
      } catch {
        setAnalysisState({
          phase: "error",
          completedPhases: ["preparing", "analyzing"],
          errorMessage: `Server returned an invalid response (HTTP ${response.status}).`,
          errorCode: "INVALID_RESPONSE",
        });
        return;
      }

      const data = json as Partial<AnalyzeSuccessResponse> & {
        ok?: boolean;
        code?: string;
        error?: string;
      };

      if (!response.ok || !data.ok || !data.report) {
        setAnalysisState({
          phase: "error",
          completedPhases: ["preparing", "analyzing"],
          errorMessage:
            data.error ?? `Analysis failed with HTTP status ${response.status}.`,
          errorCode: data.code ?? "ANALYSIS_FAILED",
        });
        return;
      }

      const validatedReport = MeetingReportSchema.safeParse(data.report);
      if (!validatedReport.success) {
        setAnalysisState({
          phase: "error",
          completedPhases: ["preparing", "analyzing"],
          errorMessage:
            "Returned report did not satisfy client schema validation.",
          errorCode: "CLIENT_VALIDATION_FAILED",
        });
        return;
      }

      setAnalysisState({
        phase: "preparing_review",
        completedPhases: ["preparing", "analyzing", "validating"],
        errorMessage: null,
        errorCode: null,
      });

      saveAnalyzedReport(validatedReport.data);
      router.push(`/workspace?id=${encodeURIComponent(validatedReport.data.id)}`);
    } catch {
      setAnalysisState({
        phase: "error",
        completedPhases: ["preparing"],
        errorMessage:
          "Network error while contacting /api/analyze. Check that the server is running and try again.",
        errorCode: "NETWORK_ERROR",
      });
    } finally {
      inFlightRef.current = false;
    }
  }

  const isAnalyzing =
    analysisState.phase === "preparing" ||
    analysisState.phase === "analyzing" ||
    analysisState.phase === "validating" ||
    analysisState.phase === "preparing_review";

  const canAnalyze = Boolean(processed?.ok) && !isAnalyzing;

  const displaySegments =
    ingestState.status === "verified" && ingestState.segments
      ? ingestState.segments
      : processed?.ok
        ? processed.segments
        : [];

  const displaySpeakers =
    ingestState.status === "verified" && ingestState.speakers
      ? ingestState.speakers
      : processed?.ok
        ? processed.speakers
        : [];

  const charsOverLimit = normalizedCharCount > MAX_TRANSCRIPT_CHARS;
  const linesOverLimit = nonEmptyLineCount > MAX_TRANSCRIPT_NONEMPTY_LINES;

  return (
    <div className="space-y-6">
      <PageHeader
        title="New Meeting"
        description="Paste a transcript or upload a UTF-8 .txt, .vtt, or .srt file, verify speaker segmentation, and run structured Google Gemini extraction."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="soft"
              size="sm"
              disabled={isAnalyzing}
              onClick={handleLoadSample}
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Load Sample Meeting</span>
            </Button>
            {(transcript.length > 0 || title.length > 0 || loadedFileName) ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={isAnalyzing}
                onClick={handleClearInput}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear Input</span>
              </Button>
            ) : null}
            <Link href="/workspace">
              <Button variant="secondary" size="sm">
                <SplitSquareHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Open Workspace</span>
              </Button>
            </Link>
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Ingestion Form */}
        <div className="space-y-5 lg:col-span-7">
          <AccessTokenGateNotice lastAuthErrorCode={analysisState.errorCode} />
          <Card>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="meeting-title"
                  className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Meeting Title
                </label>
                <input
                  id="meeting-title"
                  type="text"
                  disabled={isAnalyzing}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Product Launch Planning"
                  className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] disabled:opacity-60"
                />
              </div>
              <div>
                <label
                  htmlFor="meeting-date"
                  className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Meeting Date
                </label>
                <input
                  id="meeting-date"
                  type="date"
                  disabled={isAnalyzing}
                  value={meetingDate}
                  onChange={(e) => setMeetingDate(e.target.value)}
                  className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] disabled:opacity-60"
                />
              </div>
            </div>

            {/* Paste Transcript */}
            <div className="mt-5">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="transcript-input"
                  className="text-xs font-medium text-[var(--text-secondary)]"
                >
                  Paste Transcript
                </label>
                <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                  <span
                    className={cn(
                      charsOverLimit
                        ? "font-semibold text-[var(--status-danger)]"
                        : "text-[var(--text-muted)]",
                    )}
                  >
                    {normalizedCharCount.toLocaleString()} /{" "}
                    {MAX_TRANSCRIPT_CHARS.toLocaleString()} chars
                  </span>
                  <span className="text-[var(--text-muted)]">·</span>
                  <span
                    className={cn(
                      linesOverLimit
                        ? "font-semibold text-[var(--status-danger)]"
                        : "text-[var(--text-muted)]",
                    )}
                  >
                    {nonEmptyLineCount} / {MAX_TRANSCRIPT_NONEMPTY_LINES} non-empty lines
                  </span>
                </div>
              </div>

              <textarea
                id="transcript-input"
                rows={12}
                disabled={isAnalyzing}
                value={transcript}
                onChange={(e) => {
                  setTranscript(e.target.value);
                  setFileError(null);
                  if (ingestState.status !== "idle") {
                    setIngestState({ status: "idle", progress: 0, message: null });
                  }
                  if (analysisState.phase === "error") {
                    setAnalysisState({
                      phase: "idle",
                      completedPhases: [],
                      errorMessage: null,
                      errorCode: null,
                    });
                  }
                }}
                placeholder={`Paste plain text, speaker-labeled lines, or timestamped turns:\n[00:01:20] Anil: I will complete the backend.\n[00:01:35] Ravi: Agreed.`}
                className="font-mono-code w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-3 text-xs leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] disabled:opacity-60"
              />
            </div>

            {/* Drag-and-Drop UTF-8 .txt Upload */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!isAnalyzing) setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              className={cn(
                "mt-4 rounded-[var(--radius-md)] border border-dashed px-4 py-4 transition-colors",
                dragging
                  ? "border-[var(--accent-primary)] bg-[var(--accent-secondary)]/55"
                  : "border-[var(--border-strong)] bg-[var(--bg-canvas)]",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-secondary)] text-[var(--accent-primary)]">
                    <Upload className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      {loadedFileName
                        ? `Loaded file: ${loadedFileName}`
                        : "Drag and drop a UTF-8 .txt, .vtt, or .srt transcript here"}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      UTF-8 <span className="font-mono-code">.txt</span>,{" "}
                      <span className="font-mono-code">.vtt</span>, or{" "}
                      <span className="font-mono-code">.srt</span> · Max{" "}
                      {MAX_TRANSCRIPT_CHARS.toLocaleString()} chars · Max{" "}
                      {MAX_TRANSCRIPT_NONEMPTY_LINES} non-empty lines
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isAnalyzing}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {loadedFileName ? (
                      <>
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Replace File</span>
                      </>
                    ) : (
                      <span>Choose Transcript File</span>
                    )}
                  </Button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".txt,.vtt,.srt,text/plain,text/vtt,application/x-subrip"
                    onChange={handleFileSelect}
                    className="sr-only"
                    aria-label="Upload UTF-8 .txt, .vtt, or .srt transcript file"
                  />
                </div>
              </div>

              {ingestState.status !== "idle" ? (
                <div className="mt-3 space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className={cn(
                        "h-full transition-all duration-200",
                        ingestState.status === "error"
                          ? "bg-[var(--status-danger)]"
                          : "bg-[var(--accent-primary)]",
                      )}
                      style={{ width: `${ingestState.progress}%` }}
                    />
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    {ingestState.status === "verified" ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                    ) : ingestState.status === "error" ? (
                      <AlertCircle className="h-3.5 w-3.5 text-[var(--status-danger)]" />
                    ) : (
                      <Server className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    )}
                    <span
                      className={cn(
                        ingestState.status === "error"
                          ? "font-medium text-[var(--status-danger)]"
                          : "text-[var(--text-secondary)]",
                      )}
                    >
                      {ingestState.message}
                    </span>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Inline Input Validation Errors */}
            {fileError || (processed && !processed.ok) ? (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2.5 text-xs text-[var(--status-danger)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {fileError ?? (processed && !processed.ok ? processed.error : "")}
                </span>
              </div>
            ) : null}

            {/* Optional Audio Recording Transcription (MP3 / WAV / M4A <= 3 MB) */}
            <AudioUploadSection
              disabled={isAnalyzing}
              onAuthErrorCode={(code) => {
                if (
                  code === "ACCESS_TOKEN_REQUIRED" ||
                  code === "INVALID_ACCESS_TOKEN" ||
                  code === "PUBLIC_AI_RESTRICTED"
                ) {
                  setAnalysisState((prev) => ({
                    ...prev,
                    errorCode: code,
                  }));
                } else if (code === null) {
                  setAnalysisState((prev) => ({
                    ...prev,
                    errorCode: null,
                  }));
                }
              }}
              onTranscriptGenerated={(generatedText, sourceLabel) => {
                setFileError(null);
                setAnalysisState({
                  phase: "idle",
                  completedPhases: [],
                  errorMessage: null,
                  errorCode: null,
                });
                setTranscript(generatedText);
                setLoadedFileName(sourceLabel);
                void verifyViaApiJson(
                  generatedText,
                  title,
                  meetingDate,
                  "transcribed audio recording",
                );
              }}
            />

            {/* Visible AI Provider Disclosure */}
            <div className="mt-4 flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
              <Info
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                aria-hidden="true"
              />
              <span>
                <strong>AI Processing Disclosure:</strong> Clicking{" "}
                <strong>Analyze Meeting</strong> sends this transcript to the
                configured server-side AI provider (Google Gemini API) to extract
                decisions, action items, open questions, suggestions, and evidence
                references.
              </span>
            </div>

            {/* Live Processing Stages (Only shown when active or errored after starting) */}
            {analysisState.phase !== "idle" ? (
              <div className="mt-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                <div className="space-y-2">
                  {ANALYSIS_STAGE_LABELS.map(({ key, label }) => {
                    const isDone = analysisState.completedPhases.includes(key);
                    const isCurrent = analysisState.phase === key;
                    if (!isDone && !isCurrent) return null;
                    return (
                      <div
                        key={key}
                        className="flex items-center gap-2 text-xs"
                      >
                        {isDone ? (
                          <CheckCircle2
                            className="h-3.5 w-3.5 text-[var(--accent-primary)]"
                            aria-hidden="true"
                          />
                        ) : (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin text-[var(--accent-primary)]"
                            aria-hidden="true"
                          />
                        )}
                        <span
                          className={cn(
                            isCurrent
                              ? "font-medium text-[var(--text-primary)]"
                              : "text-[var(--text-secondary)]",
                          )}
                        >
                          {label}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {analysisState.phase === "error" && analysisState.errorMessage ? (
                  <div
                    role="alert"
                    className="mt-3 flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2.5 text-xs text-[var(--status-danger)]"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <div className="space-y-1">
                      <p className="font-semibold">
                        Analysis failed
                        {analysisState.errorCode
                          ? ` (${analysisState.errorCode})`
                          : ""}
                      </p>
                      <p>{analysisState.errorMessage}</p>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Action Bar */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
              <Button
                variant="secondary"
                size="sm"
                disabled={!transcript.trim() || isAnalyzing}
                onClick={() =>
                  void verifyViaApiJson(
                    transcript,
                    title,
                    meetingDate,
                    "pasted transcript",
                  )
                }
              >
                <Server className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Validate & Segment via API</span>
              </Button>

              <Button
                variant="primary"
                disabled={!canAnalyze}
                onClick={() => void handleAnalyzeMeeting()}
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Analyzing…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    <span>Analyze Meeting</span>
                  </>
                )}
              </Button>
            </div>
          </Card>
        </div>

        {/* Right: Structured Transcript Preview */}
        <div className="lg:col-span-5">
          <Card className="sticky top-6">
            <div className="mb-3 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Transcript & Speaker Preview
                </h2>
              </div>
              <Badge variant={processed?.ok ? "decision" : "neutral"}>
                {processed?.ok
                  ? processed.stats.detectedFormat
                  : transcript.trim().length > 0
                    ? "Validation error"
                    : "Awaiting input"}
              </Badge>
            </div>

            {displaySegments.length === 0 ? (
              <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-8 text-center">
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  No preprocessed segments yet
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Paste text, upload a UTF-8 <span className="font-mono-code">.txt</span>{" "}
                  file, or click <strong>Load Sample Meeting</strong> to generate
                  numbered evidence segments (<span className="font-mono-code">L001</span>…).
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <p className="mb-2 text-xs font-medium text-[var(--text-secondary)]">
                    Speaker List ({displaySpeakers.length})
                  </p>
                  {displaySpeakers.length === 0 ? (
                    <p className="text-xs text-[var(--status-warning)]">
                      No speaker labels present — preserved as unattributed paragraphs
                      without inventing identities.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {displaySpeakers.map((speaker) => (
                        <Badge key={speaker} variant="accent">
                          {speaker}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>

                {processed?.ok ? (
                  <div className="grid grid-cols-3 gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-center text-xs">
                    <div>
                      <div className="font-mono-code font-semibold text-[var(--text-primary)] tabular-nums">
                        {displaySegments.length}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Segments
                      </div>
                    </div>
                    <div>
                      <div className="font-mono-code font-semibold text-[var(--text-primary)] tabular-nums">
                        {displaySpeakers.length}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Speakers
                      </div>
                    </div>
                    <div>
                      <div className="font-mono-code font-semibold text-[var(--text-primary)]">
                        {processed.stats.hasTimestamps ? "Yes" : "None"}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Timestamps
                      </div>
                    </div>
                  </div>
                ) : null}

                <div>
                  <p className="mb-2 text-xs font-medium text-[var(--text-secondary)]">
                    Numbered Transcript Segments ({displaySegments.length})
                  </p>
                  <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                    {displaySegments.map((seg) => (
                      <div
                        key={seg.id}
                        className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-xs"
                      >
                        <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-code rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent-primary)]">
                              {seg.id}
                            </span>
                            {seg.speaker ? (
                              <span className="font-semibold text-[var(--text-primary)]">
                                {seg.speaker}
                              </span>
                            ) : (
                              <span className="italic text-[var(--text-muted)]">
                                No speaker label
                              </span>
                            )}
                            {seg.timestamp ? (
                              <span className="font-mono-code text-[11px] text-[var(--text-muted)]">
                                {seg.timestamp}
                              </span>
                            ) : null}
                          </div>
                          <span className="font-mono-code text-[10px] text-[var(--text-muted)]">
                            Line {seg.originalLine}
                          </span>
                        </div>
                        <p className="leading-relaxed text-[var(--text-secondary)]">
                          {seg.text}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
