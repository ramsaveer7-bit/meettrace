import { z } from "zod";
import type { ParsedTranscriptSegment } from "@/lib/validation/transcript";
import type { MeetingReport } from "@/types/meeting";

export const ExtractedItemKindSchema = z.enum([
  "decision",
  "action",
  "open_question",
  "suggestion",
]);

export type ExtractedItemKind = z.infer<typeof ExtractedItemKindSchema>;

export const RawExtractedItemSchema = z.object({
  kind: ExtractedItemKindSchema,
  text: z.string().trim().min(1),
  owner: z.string().trim().nullable().optional().default(null),
  deadlineText: z.string().trim().nullable().optional().default(null),
  evidenceLineIds: z.array(z.string().trim().min(1)).default([]),
  ownerLineId: z.string().trim().nullable().optional().default(null),
  deadlineLineId: z.string().trim().nullable().optional().default(null),
});

export type RawExtractedItem = z.infer<typeof RawExtractedItemSchema>;

export const GeminiExtractionResponseSchema = z.object({
  summary: z.string().trim().optional(),
  items: z.array(RawExtractedItemSchema),
});

export type GeminiExtractionResponse = z.infer<
  typeof GeminiExtractionResponseSchema
>;

export const AnalyzeRequestSchema = z.object({
  title: z.string().trim().max(200).optional(),
  meetingDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Meeting date must use YYYY-MM-DD format.")
    .optional(),
  transcript: z.string().min(1, "Transcript text is required."),
});

export interface ValidatedExtractedItem {
  id: string;
  kind: ExtractedItemKind;
  text: string;
  owner: string | null;
  deadlineText: string | null;
  missingOwner: boolean;
  missingDeadline: boolean;
  evidenceLineIds: string[];
  ownerLineId: string | null;
  deadlineLineId: string | null;
}

export interface MissingInformationEntry {
  itemId: string;
  task: string;
  missingOwner: boolean;
  missingDeadline: boolean;
  evidenceLineIds: string[];
}

export interface ExtractionValidationSummary {
  totalRawFindings: number;
  acceptedFindings: number;
  skippedInvalidFindings: number;
  clearedUnsupportedOwners: number;
  clearedUnsupportedDeadlines: number;
  deduplicatedFindings: number;
  skippedReasons: string[];
}

export interface AnalyzeSuccessResponse {
  ok: true;
  promptVersion: string;
  provider: string;
  model: string;
  title: string;
  meetingDate: string;
  segments: ParsedTranscriptSegment[];
  speakers: string[];
  items: ValidatedExtractedItem[];
  missingInformation: MissingInformationEntry[];
  validationSummary: ExtractionValidationSummary;
  summary: string;
  report: MeetingReport;
}
