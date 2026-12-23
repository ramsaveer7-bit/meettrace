import type {
  ExtractedItemKind,
  ValidatedExtractedItem,
} from "@/lib/validation/analysis";

export type EvalSplit = "dev" | "held_out";

export type EvaluationCategory =
  | ExtractedItemKind
  | "owner"
  | "deadline"
  | "overall";

export interface GroundTruthItem {
  id: string;
  kind: ExtractedItemKind;
  text: string;
  owner: string | null;
  deadlineText: string | null;
  expectedEvidenceLineIds: string[];
}

export interface BenchmarkTranscript {
  id: string;
  split?: EvalSplit;
  title: string;
  meetingDate: string;
  description: string;
  transcript: string;
  annotatedByHuman?: boolean;
  groundTruth: GroundTruthItem[];
}

export interface CategoryScore {
  category: EvaluationCategory;
  tp: number;
  fp: number;
  fn: number;
  precision: number | null;
  recall: number | null;
  f1: number | null;
}

export interface MatchedEvaluationPair {
  matchId: string;
  kind: ExtractedItemKind;
  groundTruthId: string;
  groundTruthText: string;
  groundTruthEvidenceLineIds: string[];
  predictedId: string;
  predictedText: string;
  predictedEvidenceLineIds: string[];
  evidenceMatched: boolean;
  similarity: number;
  verdict: "candidate" | "accepted" | "rejected";
  expectedOwner: string | null;
  predictedOwner: string | null;
  expectedDeadline: string | null;
  predictedDeadline: string | null;
  ownerMatched: boolean | null;
  deadlineMatched: boolean | null;
  missingFlagsMatched: boolean | null;
}

export interface FieldAccuracySummary {
  ownerCorrect: number;
  ownerTotal: number;
  deadlineCorrect: number;
  deadlineTotal: number;
  missingFlagCorrect: number;
  missingFlagTotal: number;
}

export interface FailedEvaluationRun {
  meetingId: string;
  title: string;
  error: string;
}

export interface BenchmarkEvaluationResult {
  benchmarkId: string;
  split?: EvalSplit;
  title: string;
  model: string;
  promptVersion: string;
  segmentCount: number;
  predictedItems: ValidatedExtractedItem[];
  overall: CategoryScore;
  byCategory: CategoryScore[];
  fieldAccuracy: FieldAccuracySummary;
  matched: MatchedEvaluationPair[];
  falsePositives: {
    id: string;
    kind: ExtractedItemKind;
    text: string;
    owner: string | null;
    deadlineText: string | null;
    evidenceLineIds: string[];
  }[];
  falseNegatives: {
    id: string;
    kind: ExtractedItemKind;
    text: string;
    owner: string | null;
    deadlineText: string | null;
    expectedEvidenceLineIds: string[];
  }[];
}

export interface EvaluationSuiteResponse {
  ok: true;
  evaluatedAt: string;
  model: string;
  promptVersion: string;
  annotatedMeetingCount: number;
  evaluatedMeetingCount: number;
  benchmarkCount: number;
  aggregateOverall: CategoryScore;
  aggregateByCategory: CategoryScore[];
  aggregateFieldAccuracy: FieldAccuracySummary;
  results: BenchmarkEvaluationResult[];
  failedRuns: FailedEvaluationRun[];
}
