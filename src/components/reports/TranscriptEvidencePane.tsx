"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils/cn";
import type { TranscriptSegment } from "@/types/meeting";

export interface ActiveEvidenceTrace {
  findingId: string;
  findingLabel: string;
  segmentIds: string[];
  focusedSegmentId: string;
  requestTick: number;
}

export interface TranscriptEvidencePaneProps {
  segments: TranscriptSegment[];
  activeEvidence: ActiveEvidenceTrace | null;
  onSelectSegment: (segmentId: string | null) => void;
  onFocusSupportingSegment: (segmentId: string) => void;
  onReturnToItem: (findingId: string) => void;
  onClearEvidence: () => void;
}

export function TranscriptEvidencePane({
  segments,
  activeEvidence,
  onSelectSegment,
  onFocusSupportingSegment,
  onReturnToItem,
  onClearEvidence,
}: TranscriptEvidencePaneProps) {
  const [query, setQuery] = useState("");
  const [clearedSearchNotice, setClearedSearchNotice] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const segmentRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const focusedId = activeEvidence?.focusedSegmentId ?? null;
  const requestTick = activeEvidence?.requestTick ?? 0;

  // Ensure filtered search never hides cited evidence lines on Show Evidence
  useEffect(() => {
    if (!activeEvidence || activeEvidence.segmentIds.length === 0) return;
    const q = query.trim().toLowerCase();
    if (!q) return;

    const visibleIds = new Set(
      segments
        .filter(
          (s) =>
            s.id.toLowerCase().includes(q) ||
            s.text.toLowerCase().includes(q) ||
            (s.speaker?.toLowerCase().includes(q) ?? false),
        )
        .map((s) => s.id),
    );

    const anyHidden = activeEvidence.segmentIds.some((id) => !visibleIds.has(id));
    if (anyHidden) {
      const timer = window.setTimeout(() => {
        setQuery("");
        setClearedSearchNotice(true);
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [activeEvidence, query, segments]);

  // Smooth scroll inside the transcript container so sticky headers stay clear
  useEffect(() => {
    if (!focusedId) return;
    const timer = window.setTimeout(() => {
      const target = segmentRefs.current[focusedId];
      const container = listRef.current;
      if (target && container) {
        const containerTop = container.getBoundingClientRect().top;
        const targetTop = target.getBoundingClientRect().top;
        const offset =
          targetTop -
          containerTop -
          container.clientHeight / 2 +
          target.clientHeight / 2;
        container.scrollBy({ top: offset, behavior: "smooth" });
      } else if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 70);
    return () => window.clearTimeout(timer);
  }, [focusedId, requestTick]);

  const filteredSegments = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return segments;
    return segments.filter(
      (s) =>
        s.id.toLowerCase().includes(q) ||
        s.text.toLowerCase().includes(q) ||
        (s.speaker?.toLowerCase().includes(q) ?? false),
    );
  }, [query, segments]);

  const highlightedSet = useMemo(
    () => new Set(activeEvidence?.segmentIds ?? []),
    [activeEvidence],
  );

  const focusedSegment = useMemo(
    () => segments.find((s) => s.id === focusedId) ?? null,
    [segments, focusedId],
  );

  const multiCount = activeEvidence?.segmentIds.length ?? 0;
  const currentSupportIndex = activeEvidence
    ? Math.max(0, activeEvidence.segmentIds.indexOf(activeEvidence.focusedSegmentId))
    : 0;

  function stepSupportingSegment(delta: number) {
    if (!activeEvidence || activeEvidence.segmentIds.length <= 1) return;
    const nextIdx =
      (currentSupportIndex + delta + activeEvidence.segmentIds.length) %
      activeEvidence.segmentIds.length;
    const nextId = activeEvidence.segmentIds[nextIdx];
    if (nextId) onFocusSupportingSegment(nextId);
  }

  return (
    <div className="flex h-full flex-col rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)]">
      {/* Header & Search */}
      <div className="border-b border-[var(--border-subtle)] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Original Transcript
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {segments.length} numbered evidence segments
            </p>
          </div>
          {activeEvidence ? (
            <button
              type="button"
              onClick={onClearEvidence}
              className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--status-decision-border)] bg-[var(--accent-secondary)] px-2 py-1 text-xs font-medium text-[var(--accent-secondary-text)] hover:opacity-90 cursor-pointer"
            >
              <span className="font-mono-code">
                [{activeEvidence.segmentIds.join(", ")}]
              </span>
              <span>Clear</span>
              <X className="h-3 w-3" />
            </button>
          ) : null}
        </div>

        {/* Active Evidence Trace Banner */}
        {activeEvidence ? (
          <div className="mb-3 rounded-[var(--radius-md)] border border-[var(--status-decision-border)] bg-[var(--accent-secondary)]/55 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="font-semibold text-[var(--text-primary)]">
                  Evidence Trace: {activeEvidence.findingLabel}
                </p>
                {focusedSegment ? (
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Focused:{" "}
                    <span className="font-mono-code font-semibold text-[var(--accent-primary)]">
                      [{focusedSegment.id}]
                    </span>
                    {focusedSegment.speaker ? ` · ${focusedSegment.speaker}` : ""}
                    {focusedSegment.timestamp ? (
                      <span className="font-mono-code">
                        {" "}
                        · {focusedSegment.timestamp}
                      </span>
                    ) : (
                      ""
                    )}
                  </p>
                ) : null}
              </div>

              <Button
                variant="secondary"
                size="sm"
                onClick={() => onReturnToItem(activeEvidence.findingId)}
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Return to item</span>
              </Button>
            </div>

            {multiCount > 1 ? (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--status-decision-border)]/60 pt-2">
                <span className="text-[11px] text-[var(--accent-secondary-text)]">
                  Highlighting all {multiCount} supporting lines (
                  {currentSupportIndex + 1} of {multiCount})
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => stepSupportingSegment(-1)}
                    aria-label="Previous supporting line"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepSupportingSegment(1)}
                    aria-label="Next supporting line"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <input
            type="text"
            role="searchbox"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (clearedSearchNotice) setClearedSearchNotice(false);
            }}
            placeholder="Search speaker, keyword, or [L#]…"
            aria-label="Search transcript"
            className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-canvas)] pl-9 pr-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        {clearedSearchNotice ? (
          <p className="mt-2 text-[11px] text-[var(--accent-primary)]">
            Search filter cleared so cited supporting transcript lines are visible.
          </p>
        ) : query.trim() ? (
          <p className="mt-2 text-[11px] text-[var(--text-muted)] tabular-nums">
            Showing {filteredSegments.length} of {segments.length} segments
          </p>
        ) : null}
      </div>

      {/* Transcript Turns */}
      <div
        ref={listRef}
        className="max-h-[68vh] flex-1 space-y-2.5 overflow-y-auto p-4"
      >
        {filteredSegments.length === 0 ? (
          <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-8 text-center">
            <p className="text-xs font-medium text-[var(--text-primary)]">
              No transcript segments match &ldquo;{query}&rdquo;
            </p>
          </div>
        ) : (
          filteredSegments.map((seg) => {
            const isHighlighted = highlightedSet.has(seg.id);
            const isPrimaryFocus = focusedId === seg.id;
            return (
              <div
                key={seg.id}
                ref={(el) => {
                  segmentRefs.current[seg.id] = el;
                }}
                onClick={() => onSelectSegment(isPrimaryFocus ? null : seg.id)}
                className={cn(
                  "rounded-[var(--radius-md)] border p-3 transition-colors cursor-pointer",
                  isPrimaryFocus
                    ? "border-2 border-[var(--accent-primary)] bg-[var(--accent-secondary)]/75 shadow-[var(--shadow-sm)]"
                    : isHighlighted
                      ? "border-[var(--accent-primary)] bg-[var(--accent-secondary)]/45 shadow-[var(--shadow-xs)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)]",
                )}
              >
                <div className="mb-1.5 flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "font-mono-code rounded-[var(--radius-sm)] border px-1.5 py-0.5 text-[11px] font-semibold",
                      isHighlighted
                        ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--accent-primary)]",
                    )}
                  >
                    [{seg.id}]
                  </span>
                  {seg.speaker ? (
                    <Badge variant="neutral">{seg.speaker}</Badge>
                  ) : (
                    <span className="text-xs italic text-[var(--text-muted)]">
                      Speaker not labeled
                    </span>
                  )}
                  {seg.timestamp ? (
                    <span className="font-mono-code text-[11px] text-[var(--text-muted)]">
                      {seg.timestamp}
                    </span>
                  ) : null}
                  {isHighlighted && activeEvidence ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onReturnToItem(activeEvidence.findingId);
                      }}
                      className="ml-auto inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <ArrowLeft className="h-2.5 w-2.5" aria-hidden="true" />
                      Return to item
                    </button>
                  ) : typeof seg.originalLine === "number" ? (
                    <span className="font-mono-code ml-auto text-[10px] text-[var(--text-muted)]">
                      Line {seg.originalLine}
                    </span>
                  ) : null}
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-primary)] sm:text-[13px]">
                  {seg.text}
                </p>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
