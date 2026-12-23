"use client";

import Link from "next/link";
import { CheckSquare, SplitSquareHorizontal } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useMeetingsState } from "@/hooks/useMeetingsState";
import { computeAccountabilityMetricsFromActions } from "@/lib/report/accountability";

export default function ActionItemsPage() {
  const { loaded, reports } = useMeetingsState();

  const allActions = reports.flatMap((report) =>
    report.actionItems.map((item) => ({
      reportId: report.id,
      reportTitle: report.title,
      item,
    })),
  );

  const accountability = computeAccountabilityMetricsFromActions(
    allActions.map((entry) => entry.item),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Action Items"
        description="Cross-meeting accountability tracker highlighting confirmed tasks, missing owners, missing deadlines, and overall assignment completeness."
        actions={
          <Link href="/workspace">
            <Button variant="soft" size="sm">
              <SplitSquareHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Open Analysis Workspace</span>
            </Button>
          </Link>
        }
      />

      {/* Feature 2: Transparent Accountability Coverage Metric */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-[var(--text-secondary)]">
            Accountability Score
          </p>
          <p className="font-mono-code mt-2 text-2xl font-semibold text-[var(--accent-primary)]">
            {accountability.formattedScore}
          </p>
          <p className="mt-1 text-[11px] text-[var(--text-muted)]">
            Confirmed task completion coverage (not AI extraction accuracy)
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-[var(--text-secondary)]">
            Complete Assignments
          </p>
          <p className="font-mono-code mt-2 text-2xl font-semibold text-[var(--text-primary)]">
            {accountability.completeAssignments}
          </p>
          <p className="mt-1 text-[11px] text-[var(--text-muted)]">
            Of {accountability.totalConfirmedActions} confirmed task(s)
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-[var(--text-secondary)]">
            Missing Owners (Confirmed)
          </p>
          <p className="font-mono-code mt-2 text-2xl font-semibold text-[var(--status-warning)]">
            {accountability.missingOwners}
          </p>
          <p className="mt-1 text-[11px] text-[var(--text-muted)]">
            Confirmed tasks needing owner assignment
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-[var(--text-secondary)]">
            Missing Deadlines (Confirmed)
          </p>
          <p className="font-mono-code mt-2 text-2xl font-semibold text-[var(--status-warning)]">
            {accountability.missingDeadlines}
          </p>
          <p className="mt-1 text-[11px] text-[var(--text-muted)]">
            Confirmed tasks needing target date
          </p>
        </Card>
      </div>

      <Card>
        {!loaded ? (
          <p className="py-6 text-center text-sm text-[var(--text-muted)]">
            Loading action items…
          </p>
        ) : allActions.length === 0 ? (
          <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-5 py-10 text-center">
            <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
              <CheckSquare className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              No action items tracked yet
            </h2>
            <p className="mx-auto mt-1 max-w-md text-xs text-[var(--text-secondary)]">
              Action items extracted from your meetings will appear here with owner
              assignments, deadlines, and missing-metadata alerts.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {allActions.map(({ reportId, reportTitle, item }) => (
              <div
                key={`${reportId}-${item.id}`}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
              >
                <div>
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    {item.task}
                  </p>
                  <p className="text-[var(--text-muted)]">
                    {reportTitle} · Status: {item.reviewStatus}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {item.missingOwner ? (
                    <Badge variant="warning">Needs owner</Badge>
                  ) : (
                    <Badge variant="neutral">{item.owner}</Badge>
                  )}
                  {item.missingDeadline ? (
                    <Badge variant="warning">Needs deadline</Badge>
                  ) : (
                    <Badge variant="neutral">{item.deadline}</Badge>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
