"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  FileDown,
  FileUp,
  SearchCheck,
  Sparkles,
} from "lucide-react";
import { LandingHeader } from "@/components/layout/LandingHeader";
import { LandingProductPreview } from "@/components/analysis/LandingProductPreview";
import { Button } from "@/components/ui/Button";

const HOW_IT_WORKS_STEPS = [
  {
    step: "Step 1",
    title: "Upload",
    description:
      "Paste raw meeting notes or upload .txt, .vtt, or .srt transcripts with speaker labels preserved.",
    icon: FileUp,
  },
  {
    step: "Step 2",
    title: "Analyze",
    description:
      "Extract explicit decisions, tasks, owners, deadlines, and open questions while separating AI suggestions.",
    icon: Sparkles,
  },
  {
    step: "Step 3",
    title: "Verify",
    description:
      "Trace every extracted outcome back to exact transcript segments and flag missing owners or deadlines.",
    icon: SearchCheck,
  },
  {
    step: "Step 4",
    title: "Export",
    description:
      "Confirm, edit, or reject items, regenerate reports cleanly, and print or export structured records.",
    icon: FileDown,
  },
] as const;

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <LandingHeader />

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pt-14">
        {/* Hero */}
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: "easeOut" }}
          className="mx-auto max-w-3xl text-center"
        >
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)]">
            <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <span>Every decision backed by evidence. Every task accounted for.</span>
          </div>

          <h1 className="font-editorial text-4xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-5xl sm:leading-[1.12]">
            Turn conversations into accountable actions.
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-[var(--text-secondary)] sm:text-lg">
            Extract decisions, assign responsibilities and verify every meeting
            outcome against its source.
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Link href="/analyze">
              <Button variant="primary" size="lg">
                <span>Analyze Meeting</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </Link>
            <Link href="/workspace">
              <Button variant="secondary" size="lg">
                Try Sample Meeting
              </Button>
            </Link>
          </div>
        </motion.section>

        {/* Product Preview */}
        <motion.section
          id="product"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.08, ease: "easeOut" }}
          className="mt-12 scroll-mt-20"
        >
          <LandingProductPreview />
        </motion.section>

        {/* Compact How It Works */}
        <section id="how-it-works" className="mt-16 scroll-mt-20">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                How it works
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                Four structured steps from raw conversation to verified accountability.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {HOW_IT_WORKS_STEPS.map(({ step, title, description, icon: Icon }) => (
              <div
                key={step}
                className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-xs)]"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-mono-code text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
                    {step}
                  </span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-secondary)] text-[var(--accent-primary)]">
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  {title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {description}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-5">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 text-xs text-[var(--text-muted)] sm:px-6">
          <span>MeetTrace AI — Evidence-Backed Meeting Intelligence</span>
          <Link
            href="/dashboard"
            className="font-medium text-[var(--accent-primary)] hover:underline"
          >
            Open Application Workspace →
          </Link>
        </div>
      </footer>
    </div>
  );
}
