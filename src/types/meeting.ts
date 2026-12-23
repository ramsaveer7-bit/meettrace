import type { z } from "zod";
import {
  ActionItemSchema,
  AiInterpretationOrSuggestionSchema,
  EvidenceRefSchema,
  ExplicitDecisionSchema,
  MeetingReportSchema,
  OriginalAiItemSnapshotSchema,
  OriginalAiReportSnapshotSchema,
  ProvenanceSchema,
  ReviewerSuppliedFieldSchema,
  ReviewStatusSchema,
  SummarySectionSchema,
  TranscriptSegmentSchema,
  UnresolvedDiscussionSchema,
} from "@/lib/validation/meeting";

export type ReviewStatus = z.infer<typeof ReviewStatusSchema>;
export type Provenance = z.infer<typeof ProvenanceSchema>;
export type ReviewerSuppliedField = z.infer<typeof ReviewerSuppliedFieldSchema>;
export type OriginalAiItemSnapshot = z.infer<typeof OriginalAiItemSnapshotSchema>;
export type OriginalAiReportSnapshot = z.infer<
  typeof OriginalAiReportSnapshotSchema
>;
export type TranscriptSegment = z.infer<typeof TranscriptSegmentSchema>;
export type EvidenceRef = z.infer<typeof EvidenceRefSchema>;
export type ExplicitDecision = z.infer<typeof ExplicitDecisionSchema>;
export type ActionItem = z.infer<typeof ActionItemSchema>;
export type UnresolvedDiscussion = z.infer<typeof UnresolvedDiscussionSchema>;
export type AiInterpretationOrSuggestion = z.infer<
  typeof AiInterpretationOrSuggestionSchema
>;
export type SummarySection = z.infer<typeof SummarySectionSchema>;
export type MeetingReport = z.infer<typeof MeetingReportSchema>;

export type AiServiceStatusSummary =
  | "ai_available"
  | "presenter_required"
  | "ai_unavailable";

export interface HealthResponse {
  status: "ok";
  app: string;
  version: string;
  stage: string;
  timestamp: string;
  runtime: "nodejs";
  checks: {
    geminiApiKeyConfigured: boolean;
    geminiModelConfigured: boolean;
    accessProtectionActive?: boolean;
    accessTokenConfigured?: boolean;
    hostedDeployment?: boolean;
    publicAiDemoAllowed?: boolean;
    presenterSessionAuthenticated?: boolean;
    aiServiceAvailable?: boolean;
    audioProcessingAvailable?: boolean;
    statusSummary?: AiServiceStatusSummary;
    statusMessage?: string;
  };
  limits?: {
    maxTranscriptChars: number;
    maxTranscriptLines: number;
    maxUploadBytes: number;
    maxAudioFileBytes: number;
    supportedTranscriptFormats: readonly string[];
    supportedAudioFormats: readonly string[];
    videoUploadSupported: boolean;
  };
}
