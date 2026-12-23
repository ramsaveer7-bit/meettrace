import type { BenchmarkTranscript } from "@/lib/evaluation/types";

/**
 * Six canonical Stage 8 evaluation transcripts.
 * Ground-truth annotations intentionally start empty (`annotatedByHuman: false`)
 * so human reviewers must complete them via the Evaluation UI or `human-annotations.csv`.
 * Never treat AI predictions as human ground truth.
 */
export const STAGE8_EVAL_MEETINGS: BenchmarkTranscript[] = [
  {
    id: "meeting-01",
    split: "dev",
    title: "Meeting 1 (Dev) — Invoice & Vendor Open Question",
    meetingDate: "2026-12-23",
    description:
      "Development transcript testing first-person commitment with deadline and an unresolved vendor question.",
    transcript: [
      "Neha: I'll email the invoice by Friday.",
      "Sam: Are we changing vendors?",
      "Neha: That question is still open.",
    ].join("\n"),
    annotatedByHuman: false,
    groundTruth: [],
  },
  {
    id: "meeting-02",
    split: "dev",
    title: "Meeting 2 (Dev) — Chatbot Suggestion & Missing Owner Task",
    meetingDate: "2026-12-23",
    description:
      "Development transcript testing suggestion vs decision separation, deferred discussion, and missing owner/deadline.",
    transcript: [
      "Avi: Maybe we should use a chatbot.",
      "Jo: Let's discuss that next month.",
      "Avi: Someone needs to archive the logs.",
    ].join("\n"),
    annotatedByHuman: false,
    groundTruth: [],
  },
  {
    id: "meeting-03",
    split: "held_out",
    title: "Meeting 3 (Held-Out) — Deadline Correction & Launch Decision",
    meetingDate: "2026-12-23",
    description:
      "Held-out transcript testing deadline self-correction precedence and an explicit city launch decision.",
    transcript: [
      "Raj: I will send the deck by Tuesday.",
      "Raj: Correction, I will send it by Thursday instead.",
      "Isha: Agreed, we will launch in Pune.",
    ].join("\n"),
    annotatedByHuman: false,
    groundTruth: [],
  },
  {
    id: "meeting-04",
    split: "held_out",
    title: "Meeting 4 (Held-Out) — Greetings Only (Negative Control)",
    meetingDate: "2026-12-23",
    description:
      "Held-out negative control containing only small talk; zero decisions, tasks, owners, or deadlines should be extracted.",
    transcript: ["Good morning.", "Thanks for joining.", "See you later."].join(
      "\n",
    ),
    annotatedByHuman: false,
    groundTruth: [],
  },
  {
    id: "meeting-05",
    split: "held_out",
    title: "Meeting 5 (Held-Out) — Duplicate Decision & Named Owner",
    meetingDate: "2026-12-23",
    description:
      "Held-out transcript testing duplicate decision deduplication, third-person delegation, and missing deadline.",
    transcript: [
      "Nila: We approved the blue packaging.",
      "Nila: We approved the blue packaging.",
      "Omar: Priya will check the label by 10 March 2027.",
      "Omar: I'll verify the barcode.",
    ].join("\n"),
    annotatedByHuman: false,
    groundTruth: [],
  },
  {
    id: "meeting-06",
    split: "held_out",
    title: "Meeting 6 (Held-Out) — Unlabeled Speakers & Missing Owner",
    meetingDate: "2026-12-23",
    description:
      "Held-out transcript without speaker labels testing missing owner retention, unresolved question, and tentative suggestion.",
    transcript: [
      "We need to update the homepage by Monday.",
      "Who will handle support? This is unresolved.",
      "Perhaps we could offer weekend support.",
    ].join("\n"),
    annotatedByHuman: false,
    groundTruth: [],
  },
];

/**
 * Legacy helper alias retained for backward test imports if referenced.
 */
export const ANNOTATED_BENCHMARKS = STAGE8_EVAL_MEETINGS;
