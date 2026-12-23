"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  CheckCircle2,
  FileSearch,
  FolderKanban,
  LayoutDashboard,
  Scale,
  AlertCircle,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useHealthStatus } from "@/hooks/useHealthStatus";

const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: FileSearch },
  { href: "/analyze", label: "Analyze", icon: CheckCircle2 },
  { href: "/meetings", label: "Meetings", icon: FolderKanban },
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/evaluation", label: "Evaluation", icon: BarChart3 },
] as const;

export function AppHeader() {
  const pathname = usePathname();
  const { loading, data, error } = useHealthStatus();

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-primary)] text-white">
              <Scale className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="flex flex-col">
              <span className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
                MeetTrace AI
              </span>
              <span className="hidden text-[11px] text-[var(--text-muted)] sm:block">
                Every decision backed by evidence. Every task accounted for.
              </span>
            </span>
          </Link>

          <nav aria-label="Primary Navigation" className="flex items-center gap-1">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const isActive =
                href === "/" ? pathname === "/" : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-[var(--radius-md)] px-2.5 py-1.5 text-xs font-medium transition-colors sm:text-sm",
                    isActive
                      ? "bg-[var(--accent-primary-soft)] text-[var(--accent-primary-text)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {loading ? (
            <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs text-[var(--text-muted)]">
              Checking runtime…
            </span>
          ) : error || !data ? (
            <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2.5 py-1 text-xs font-medium text-[var(--status-danger)]">
              <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Health check failed
            </span>
          ) : (
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 py-1 text-xs font-medium",
                data.checks.aiServiceAvailable
                  ? "border-[var(--status-decision-border)] bg-[var(--status-decision-bg)] text-[var(--status-decision)]"
                  : "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
              )}
              title={
                data.checks.statusMessage ??
                (data.checks.aiServiceAvailable
                  ? "AI service available"
                  : "AI service temporarily unavailable")
              }
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  data.checks.aiServiceAvailable
                    ? "bg-[var(--status-decision)]"
                    : "bg-[var(--status-warning)]",
                )}
              />
              {data.checks.aiServiceAvailable
                ? "AI Service Available"
                : data.checks.statusSummary === "presenter_required"
                  ? "Presenter Access Required"
                  : "AI Service Unavailable"}
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
