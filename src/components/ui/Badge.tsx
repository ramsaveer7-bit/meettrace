import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils/cn";

export type BadgeVariant =
  | "neutral"
  | "decision"
  | "warning"
  | "danger"
  | "pending"
  | "ai"
  | "accent";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  neutral:
    "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]",
  decision:
    "bg-[var(--status-decision-bg)] text-[var(--status-decision)] border-[var(--status-decision-border)]",
  warning:
    "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
  danger:
    "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]",
  pending:
    "bg-[var(--status-pending-bg)] text-[var(--status-pending)] border-[var(--status-pending-border)]",
  ai: "bg-[var(--status-ai-bg)] text-[var(--status-ai)] border-[var(--status-ai-border)]",
  accent:
    "bg-[var(--accent-secondary)] text-[var(--accent-secondary-text)] border-[var(--status-decision-border)]",
};

export function Badge({
  variant = "neutral",
  className,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-2 py-0.5 text-xs font-medium leading-tight whitespace-nowrap",
        BADGE_CLASSES[variant],
        className,
      )}
      {...props}
    />
  );
}
