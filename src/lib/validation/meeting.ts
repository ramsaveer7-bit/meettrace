import { z } from "zod";

export const ReviewStatusSchema = z.enum([
  "pending",
  "confirmed",
  "edited",
  "rejected",
]);

export const ProvenanceSchema = z.enum(["ai", "human"]);

export const ReviewerSuppliedFieldSchema = z.enum([
  "text",
  "category",
  "owner",
  "deadline",
]);

export const OriginalAiItemSnapshotSchema = z.object({
  category: z.enum(["decision", "action", "open_question", "suggestion"]),
  text: z.string().min(1),
  owner: z.string().min(1).nullable(),
  deadline: z.string().min(1).nullable(),
  evidenceSegmentIds: z.array(z.string().min(1)),
});

export const TranscriptSegmentSchema = z.object({
  id: z.string().min(1),
  speaker: z.string().min(1).nullable(),
  timestamp: z.string().min(1).nullable(),
  text: z.string().min(1),
  originalLine: z.number().int().positive().optional(),
});

export const EvidenceRefSchema = z.object({
  segmentId: z.string().min(1),
  quote: z.string().min(1),
});

const ReviewMetadataFields = {
  provenance: ProvenanceSchema.default("ai"),
  wasEdited: z.boolean().default(false),
  reviewerNotes: z.string().nullable().default(null),
  reviewerSuppliedFields: z.array(ReviewerSuppliedFieldSchema).default([]),
  originalAiExtraction: OriginalAiItemSnapshotSchema.optional(),
};

export const ExplicitDecisionSchema = z.object({
  id: z.string().min(1),
  kind: z.literal("explicit_decision"),
  statement: z.string().min(1),
  madeBy: z.string().min(1).nullable(),
  evidence: z.array(EvidenceRefSchema).min(1),
  reviewStatus: ReviewStatusSchema.default("pending"),
  ...ReviewMetadataFields,
});

export const ActionItemSchema = z
  .object({
    id: z.string().min(1),
    task: z.string().min(1),
    owner: z.string().min(1).nullable(),
    deadline: z.string().min(1).nullable(),
    missingOwner: z.boolean(),
    missingDeadline: z.boolean(),
    priority: z.enum(["high", "medium", "low"]).nullable(),
    evidence: z.array(EvidenceRefSchema).min(1),
    reviewStatus: ReviewStatusSchema.default("pending"),
    ...ReviewMetadataFields,
  })
  .refine((item) => item.missingOwner === (item.owner === null), {
    message: "missingOwner flag must match whether owner is null",
  })
  .refine((item) => item.missingDeadline === (item.deadline === null), {
    message: "missingDeadline flag must match whether deadline is null",
  });

export const UnresolvedDiscussionSchema = z.object({
  id: z.string().min(1),
  topic: z.string().min(1),
  reason: z.string().min(1),
  participants: z.array(z.string().min(1)),
  evidence: z.array(EvidenceRefSchema).min(1),
  reviewStatus: ReviewStatusSchema.default("pending"),
  ...ReviewMetadataFields,
});

export const AiInterpretationOrSuggestionSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["ai_interpretation", "ai_suggestion"]),
  title: z.string().min(1),
  rationale: z.string().min(1),
  relatedSegmentIds: z.array(z.string().min(1)),
  reviewStatus: ReviewStatusSchema.default("pending"),
  ...ReviewMetadataFields,
});

export const SummaryBulletSchema = z.object({
  text: z.string().min(1),
  segmentIds: z.array(z.string().min(1)),
});

export const SummarySectionSchema = z.object({
  heading: z.string().min(1),
  bullets: z.array(SummaryBulletSchema),
});

export const ExtractionValidationSummarySchema = z.object({
  totalRawFindings: z.number().int().nonnegative(),
  acceptedFindings: z.number().int().nonnegative(),
  skippedInvalidFindings: z.number().int().nonnegative(),
  clearedUnsupportedOwners: z.number().int().nonnegative(),
  clearedUnsupportedDeadlines: z.number().int().nonnegative(),
  deduplicatedFindings: z.number().int().nonnegative(),
  skippedReasons: z.array(z.string()),
});

export const OriginalAiReportSnapshotSchema = z.object({
  capturedAt: z.string().min(1),
  summarySections: z.array(SummarySectionSchema),
  decisions: z.array(ExplicitDecisionSchema),
  actionItems: z.array(ActionItemSchema),
  unresolvedDiscussions: z.array(UnresolvedDiscussionSchema),
  interpretationsAndSuggestions: z.array(AiInterpretationOrSuggestionSchema),
});

export const MeetingReportSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  sourceType: z.enum(["transcript", "audio"]),
  segments: z.array(TranscriptSegmentSchema).min(1),
  summarySections: z.array(SummarySectionSchema),
  decisions: z.array(ExplicitDecisionSchema),
  actionItems: z.array(ActionItemSchema),
  unresolvedDiscussions: z.array(UnresolvedDiscussionSchema),
  interpretationsAndSuggestions: z.array(AiInterpretationOrSuggestionSchema),
  originalAiSnapshot: OriginalAiReportSnapshotSchema.optional(),
  validationSummary: ExtractionValidationSummarySchema.optional(),
  generationMeta: z.object({
    model: z.string().min(1),
    regeneratedCount: z.number().int().nonnegative(),
    lastRegeneratedAt: z.string().nullable(),
    approvedDigest: z.string().optional(),
  }),
});

export const AnalyzeTranscriptRequestSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  transcript: z.string().trim().min(1, "Transcript text is required."),
});
