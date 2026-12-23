"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Quote } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils/cn";

const PREVIEW_TURNS = [
  {
    id: "S4",
    speaker: "Maya Lin",
    timestamp: "00:01:48",
    text: "Let's make it an explicit decision: we will upgrade the PDF export worker to 3.2 before cutting the release branch.",
  },
  {
    id: "S5",
    speaker: "David Park",
    timestamp: "00:02:05",
    text: "Agreed. I will run the worker upgrade PR and verify the container build by Tuesday at 5 PM.",
  },
  {
    id: "S7",
    speaker: "Maya Lin",
    timestamp: "00:03:08",
    text: "Let's enable the audit-log staging flag today—someone on platform needs to flip that, and we'll also need a customer rollout email drafted before launch.",
  },
] as const;

export function LandingProductPreview() {
  const [highlightedId, setHighlightedId] = useState<string>("S5");

  return (
    <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-sm)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            Evidence-Linked Report Preview
          </span>
          <Badge variant="neutral">Illustrative Sample Content</Badge>
        </div>
        <span className="text-[11px] text-[var(--text-muted)]">
          Click a citation tag to highlight source evidence
        </span>
      </div>

      <div className="grid divide-y divide-[var(--border-subtle)] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        {/* Transcript Side */}
        <div className="p-4 sm:p-5 lg:col-span-6">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Source Transcript
            </span>
            <span className="font-mono-code text-[11px] text-[var(--text-muted)]">
              3 turns shown
            </span>
          </div>
          <div className="space-y-2.5">
            {PREVIEW_TURNS.map((turn) => {
              const active = highlightedId === turn.id;
              return (
                <div
                  key={turn.id}
                  onClick={() => setHighlightedId(turn.id)}
                  className={cn(
                    "rounded-[var(--radius-md)] border p-3 transition-colors cursor-pointer",
                    active
                      ? "border-[var(--accent-primary)] bg-[var(--accent-secondary)]/55"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)]",
                  )}
                >
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <span className="font-mono-code rounded-[var(--radius-sm)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent-primary)] border border-[var(--border-subtle)]">
                      [{turn.id}]
                    </span>
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {turn.speaker}
                    </span>
                    <span className="font-mono-code text-[11px] text-[var(--text-muted)]">
                      {turn.timestamp}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    {turn.text}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Extracted Output Side */}
        <div className="p-4 sm:p-5 lg:col-span-6">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Structured Accountability
            </span>
            <Badge variant="decision">Evidence Verified</Badge>
          </div>

          <div className="space-y-3">
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <Badge variant="decision">
                  <CheckCircle2 className="h-3 w-3" />
                  Explicit Decision
                </Badge>
                <button
                  type="button"
                  onClick={() => setHighlightedId("S4")}
                  className="font-mono-code rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] cursor-pointer"
                >
                  [S4]
                </button>
              </div>
              <p className="text-xs font-medium text-[var(--text-primary)]">
                Upgrade PDF export worker to 3.2 before cutting the release branch.
              </p>
              <p className="mt-1.5 flex items-start gap-1 text-[11px] text-[var(--text-muted)]">
                <Quote className="mt-0.5 h-3 w-3 shrink-0" />
                <span>&ldquo;we will upgrade the PDF export worker to 3.2…&rdquo;</span>
              </p>
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <Badge variant="neutral">Action Item</Badge>
                <button
                  type="button"
                  onClick={() => setHighlightedId("S5")}
                  className="font-mono-code rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] cursor-pointer"
                >
                  [S5]
                </button>
              </div>
              <p className="text-xs font-medium text-[var(--text-primary)]">
                Open PDF export worker 3.2 upgrade PR and verify container build
              </p>
              <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-[var(--text-secondary)]">
                <span>
                  Owner: <strong className="font-medium text-[var(--text-primary)]">David Park</strong>
                </span>
                <span>·</span>
                <span>
                  Due: <strong className="font-medium text-[var(--text-primary)]">Tuesday at 5 PM</strong>
                </span>
              </div>
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]/50 p-3">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <Badge variant="warning">
                  <AlertTriangle className="h-3 w-3" />
                  Missing Owner Flagged
                </Badge>
                <button
                  type="button"
                  onClick={() => setHighlightedId("S7")}
                  className="font-mono-code rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] cursor-pointer"
                >
                  [S7]
                </button>
              </div>
              <p className="text-xs font-medium text-[var(--text-primary)]">
                Enable the audit-log staging feature flag
              </p>
              <p className="mt-1 text-[11px] text-[var(--status-warning)]">
                Owner not specified (&ldquo;someone on platform&rdquo;) — flagged instead of guessed.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
