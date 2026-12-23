export interface ServerAiConfigStatus {
  geminiApiKeyConfigured: boolean;
  geminiModelConfigured: boolean;
  effectiveModelName: string;
}

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export function getServerAiConfigStatus(): ServerAiConfigStatus {
  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  const model = process.env.GEMINI_MODEL?.trim() ?? "";

  return {
    geminiApiKeyConfigured: apiKey.length > 0,
    geminiModelConfigured: model.length > 0,
    effectiveModelName: model.length > 0 ? model : DEFAULT_GEMINI_MODEL,
  };
}
