import { cn } from "@/lib/utils/cn";

export interface LogoMarkProps {
  tone?: "light" | "dark";
  className?: string;
}

export function LogoMark({ tone = "dark", className }: LogoMarkProps) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        className={cn(
          "flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-md)] border",
          tone === "light"
            ? "border-[#2b4d42] bg-[#1b3a30] text-[#ddede5]"
            : "border-[#0d4f3c] bg-[var(--accent-primary)] text-white",
        )}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className="h-4 w-4"
          aria-hidden="true"
        >
          <path
            d="M5 7h14M5 12h9M5 17h6"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="17.5" cy="16.5" r="2.5" fill="currentColor" />
        </svg>
      </span>
      <span
        className={cn(
          "text-sm font-semibold tracking-tight",
          tone === "light" ? "text-[var(--sidebar-text)]" : "text-[var(--text-primary)]",
        )}
      >
        MeetTrace{" "}
        <span
          className={cn(
            "font-normal",
            tone === "light" ? "text-[var(--sidebar-muted)]" : "text-[var(--text-muted)]",
          )}
        >
          AI
        </span>
      </span>
    </span>
  );
}
