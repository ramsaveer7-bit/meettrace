"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  BarChart3,
  CheckSquare,
  FilePlus2,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  Settings,
  SplitSquareHorizontal,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { LogoMark } from "@/components/layout/LogoMark";
import { useHealthStatus } from "@/hooks/useHealthStatus";

const SIDEBAR_NAV = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/analyze", label: "New Meeting", icon: FilePlus2 },
  { href: "/meetings", label: "Meeting History", icon: History },
  { href: "/actions", label: "Action Items", icon: CheckSquare },
  { href: "/evaluation", label: "Evaluation", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

const PREVIEW_NAV = [
  { href: "/workspace", label: "Analysis Workspace", icon: SplitSquareHorizontal },
  { href: "/reports", label: "Printable Report", icon: FileSpreadsheet },
] as const;

function SidebarBody({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate?: () => void;
}) {
  const { loading, data, error } = useHealthStatus();

  return (
    <div className="flex h-full flex-col bg-[var(--sidebar-bg)] text-[var(--sidebar-text)]">
      <div className="flex items-center justify-between border-b border-[var(--sidebar-border)] px-4 py-4">
        <Link href="/" onClick={onNavigate} className="focus-visible:outline-white">
          <LogoMark tone="light" />
        </Link>
        {onNavigate ? (
          <button
            type="button"
            onClick={onNavigate}
            aria-label="Close navigation menu"
            className="rounded-[var(--radius-sm)] p-1 text-[var(--sidebar-muted)] hover:bg-[var(--sidebar-hover)] hover:text-white lg:hidden cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4">
        <p className="mb-2 px-2.5 text-[11px] font-medium uppercase tracking-wider text-[var(--sidebar-muted)]">
          Workspace
        </p>
        <nav aria-label="Workspace Navigation" className="space-y-0.5">
          {SIDEBAR_NAV.map(({ href, label, icon: Icon }) => {
            const active =
              pathname === href ||
              (href !== "/dashboard" && pathname.startsWith(`${href}/`));
            return (
              <Link
                key={href}
                href={href}
                onClick={onNavigate}
                className={cn(
                  "relative flex items-center gap-2.5 rounded-[var(--radius-md)] px-2.5 py-2 text-sm font-medium transition-colors",
                  active
                    ? "text-white"
                    : "text-[var(--sidebar-muted)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--sidebar-text)]",
                )}
              >
                {active ? (
                  <motion.span
                    layoutId="sidebar-active-pill"
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                    className="absolute inset-0 rounded-[var(--radius-md)] bg-[var(--sidebar-active)] border border-[#2b5245]"
                    aria-hidden="true"
                  />
                ) : null}
                <Icon className="relative z-10 h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="relative z-10">{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-6 border-t border-[var(--sidebar-border)] pt-4">
          <p className="mb-2 px-2.5 text-[11px] font-medium uppercase tracking-wider text-[var(--sidebar-muted)]">
            Report Views
          </p>
          <nav aria-label="Preview Views" className="space-y-0.5">
            {PREVIEW_NAV.map(({ href, label, icon: Icon }) => {
              const active = pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={onNavigate}
                  className={cn(
                    "relative flex items-center gap-2.5 rounded-[var(--radius-md)] px-2.5 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-[var(--sidebar-active)] text-white border border-[#2b5245]"
                      : "text-[var(--sidebar-muted)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--sidebar-text)]",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      <div className="border-t border-[var(--sidebar-border)] p-3">
        <div className="rounded-[var(--radius-md)] border border-[var(--sidebar-border)] bg-[#10201b] px-3 py-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--sidebar-muted)]">AI Service</span>
            {loading ? (
              <span className="text-[var(--sidebar-muted)]">Checking…</span>
            ) : error || !data ? (
              <span className="font-medium text-[#f5b7b1]">Offline</span>
            ) : data.checks.aiServiceAvailable ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-[#a7dfc7]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#4ade80]" />
                Available
              </span>
            ) : data.checks.statusSummary === "presenter_required" ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-[#f2cc8f]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#f2cc8f]" />
                Presenter access required
              </span>
            ) : (
              <span className="font-medium text-[#f2cc8f]">
                Unavailable
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="text-[var(--sidebar-muted)]">Audio Input</span>
            <span
              className={cn(
                "font-mono-code text-[11px]",
                data?.checks.audioProcessingAvailable
                  ? "text-[#a7dfc7]"
                  : "text-[#f2cc8f]",
              )}
            >
              {loading
                ? "Checking…"
                : data?.checks.audioProcessingAvailable
                  ? "Ready"
                  : data?.checks.statusSummary === "presenter_required"
                    ? "Locked"
                    : "Unavailable"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Fixed Dark Sidebar */}
      <aside className="no-print hidden w-60 shrink-0 border-r border-[var(--sidebar-border)] lg:block">
        <div className="sticky top-0 h-screen">
          <SidebarBody pathname={pathname} />
        </div>
      </aside>

      {/* Mobile / Tablet Drawer */}
      <AnimatePresence>
        {mobileOpen ? (
          <div className="no-print fixed inset-0 z-50 flex lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-[#142822]/55"
            />
            <motion.aside
              initial={{ x: -256 }}
              animate={{ x: 0 }}
              exit={{ x: -256 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="relative z-10 w-64 max-w-[82vw] shadow-[var(--shadow-md)]"
            >
              <SidebarBody
                pathname={pathname}
                onNavigate={() => setMobileOpen(false)}
              />
            </motion.aside>
          </div>
        ) : null}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Header Bar */}
        <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 lg:hidden">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation sidebar"
              className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
            <Link href="/">
              <LogoMark tone="dark" />
            </Link>
          </div>
          <Link
            href="/analyze"
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-primary-hover)]"
          >
            <PanelLeftClose className="hidden h-3.5 w-3.5" aria-hidden="true" />
            New Meeting
          </Link>
        </header>

        <motion.main
          key={pathname}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: "easeOut" }}
          className="print-main mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8"
        >
          {children}
        </motion.main>
      </div>
    </div>
  );
}
