import { afterEach, describe, expect, it } from "vitest";
import { getServerAiConfigStatus } from "@/lib/ai/config";

describe("getServerAiConfigStatus", () => {
  const originalKey = process.env.GEMINI_API_KEY;
  const originalModel = process.env.GEMINI_MODEL;

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalKey;
    }

    if (originalModel === undefined) {
      delete process.env.GEMINI_MODEL;
    } else {
      process.env.GEMINI_MODEL = originalModel;
    }
  });

  it("reports false flags when environment variables are absent", () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_MODEL;

    const status = getServerAiConfigStatus();
    expect(status.geminiApiKeyConfigured).toBe(false);
    expect(status.geminiModelConfigured).toBe(false);
    expect(status.effectiveModelName).toBe("gemini-3.5-flash-lite");
  });

  it("reports true flags without returning the API key value", () => {
    process.env.GEMINI_API_KEY = "test-secret-value";
    process.env.GEMINI_MODEL = "gemini-2.5-pro";

    const status = getServerAiConfigStatus();
    expect(status.geminiApiKeyConfigured).toBe(true);
    expect(status.geminiModelConfigured).toBe(true);
    expect(status.effectiveModelName).toBe("gemini-2.5-pro");
    expect(JSON.stringify(status)).not.toContain("test-secret-value");
  });
});
