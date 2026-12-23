"use client";

import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckSquare,
  Clock,
  FilePlus2,
  FolderOpen,
  SplitSquareHorizontal,
  Upload,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useMeetingsState } from "@/hooks/useMeetingsState";
import { cn } from "@/lib/utils/cn";
import { stripTranscriptExtension } from "@/lib/parsers/subtitles";
import {
  decodeAndNormalizeTranscriptFileBytes,
  MAX_TRANSCRIPT_CHARS,
  validateTranscriptLimits,
} from "@/lib/validation/transcript";

const QUICK_UPLOAD_KEY = "meettrace_draft_upload_v1";

export default function DashboardPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { loaded, reports, metrics } = useMeetingsState();
  const [dragging, setDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const statCards = [
    {
      label: "Total Meetings",
      value: loaded ? String(metrics.totalMeetings) : "—",
      icon: FolderOpen,
      tone: "neutral" as const,
      helper: "Saved in current workspace",
    },
    {
      label: "Extracted Actions",
      value: loaded ? String(metrics.extractedActions) : "—",
      icon: CheckSquare,
      tone: "decision" as const,
      helper: "Across analyzed meetings",
    },
    {
      label: "Missing Owners",
      value: loaded ? String(metrics.missingOwners) : "—",
      icon: AlertCircle,
      tone: metrics.missingOwners > 0 ? ("warning" as const) : ("neutral" as const),
      helper: "Flagged instead of guessed",
    },
    {
      label: "Pending Reviews",
      value: loaded ? String(metrics.pendingReviews) : "—",
      icon: Clock,
      tone: "neutral" as const,
      helper: "Awaiting human confirmation",
    },
  ];

  async function handleFileLoad(file: File | undefined) {
    if (!file) return;
    setUploadError(null);

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const decoded = decodeAndNormalizeTranscriptFileBytes(bytes, file.name);
      if (!decoded.ok) {
        setUploadError(decoded.error);
        return;
      }

      const limits = validateTranscriptLimits(decoded.text);
      if (!limits.ok) {
        setUploadError(limits.error);
        return;
      }

      const baseTitle = stripTranscriptExtension(file.name);
      window.sessionStorage.setItem(
        QUICK_UPLOAD_KEY,
        JSON.stringify({
          title: baseTitle,
          transcript: decoded.text,
          fileName: file.name,
        }),
      );
      router.push("/analyze");
    } catch {
      setUploadError("Unable to read the selected transcript file.");
    }
  }

  function onFileChange(e: ChangeEvent<HTMLInputElement>) {
    void handleFileLoad(e.target.files?.[0]);
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    void handleFileLoad(e.dataTransfer.files[0]);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Welcome to MeetTrace AI"
        description="Track extracted decisions, verify open action items, and audit missing responsibilities across your analyzed meetings."
        actions={
          <Link href="/analyze">
            <Button variant="primary">
              <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              <span>New Meeting</span>
            </Button>
          </Link>
        }
      />

      {/* Real Application Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map(({ label, value, icon: Icon, tone, helper }) => (
          <Card key={label} className="p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                {label}
              </span>
              <span className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-md)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="tabular-nums text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                {value}
              </span>
              {tone === "warning" ? (
                <Badge variant="warning">Needs owner</Badge>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-[var(--text-muted)]">{helper}</p>
          </Card>
        ))}
      </div>

      {/* Recent Meetings + Quick Upload */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Recent Meetings
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Verified reports stored in your current browser workspace
              </p>
            </div>
            <Link
              href="/meetings"
              className="shrink-0 whitespace-nowrap text-xs font-medium text-[var(--accent-primary)] hover:underline"
            >
              View all →
            </Link>
          </div>

          {!loaded ? (
            <p className="py-8 text-center text-sm text-[var(--text-muted)]">
              Loading workspace state…
            </p>
          ) : reports.length === 0 ? (
            <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-5 py-8 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No analyzed meetings in your workspace yet
              </p>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
                Create a new meeting draft to test transcript parsing and speaker
                detection, or inspect the interactive Analysis Workspace using our
                clearly labeled illustrative sample.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <Link href="/analyze">
                  <Button variant="primary" size="sm">
                    <span>New Meeting</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </Link>
                <Link href="/workspace">
                  <Button variant="soft" size="sm">
                    <SplitSquareHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Inspect Sample Workspace</span>
                  </Button>
                </Link>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {reports.slice(0, 5).map((report) => (
                <div
                  key={report.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {report.title}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {report.decisions.length} decisions ·{" "}
                      {report.actionItems.length} action items
                    </p>
                  </div>
                  <Link href={`/workspace?id=${encodeURIComponent(report.id)}`}>
                    <Button variant="secondary" size="sm">
                      Open
                    </Button>
                  </Link>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-5">
          <div className="mb-4 border-b border-[var(--border-subtle)] pb-3">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Quick Upload Area
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Drop a transcript file to open it directly in New Meeting
            </p>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={cn(
              "flex flex-col items-center justify-center rounded-[var(--radius-md)] border border-dashed px-4 py-8 text-center transition-colors cursor-pointer",
              dragging
                ? "border-[var(--accent-primary)] bg-[var(--accent-secondary)]/50"
                : "border-[var(--border-strong)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)]",
            )}
          >
            <span className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-secondary)] text-[var(--accent-primary)]">
              <Upload className="h-4 w-4" aria-hidden="true" />
            </span>
            <p className="text-sm font-medium text-[var(--text-primary)]">
              Click to select or drop transcript
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Supports UTF-8 <span className="font-mono-code">.txt</span>,{" "}
              <span className="font-mono-code">.vtt</span>, and{" "}
              <span className="font-mono-code">.srt</span> files (max{" "}
              {MAX_TRANSCRIPT_CHARS.toLocaleString()} chars)
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.vtt,.srt,text/plain,text/vtt,application/x-subrip"
              onChange={onFileChange}
              className="sr-only"
              aria-label="Upload transcript file"
            />
          </div>

          {uploadError ? (
            <p className="mt-3 text-xs font-medium text-[var(--status-danger)]">
              {uploadError}
            </p>
          ) : null}

          <p className="mt-3 text-xs text-[var(--text-muted)]">
            Uploaded transcripts stay in your browser session and analyze via
            server-side Google Gemini with Evidence Trace verification.
          </p>
        </Card>
      </div>
    </div>
  );
}
