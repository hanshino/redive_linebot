import { GoogleGenAI, type GenerateContentParameters } from "@google/genai";
import { buildGenerateContentRequest, cleanModelReply, type PromptContext } from "./geminiPrompt";

export interface GeminiClient {
  /** The reply to send to the chat; empty when the model gave none. */
  generateReply: (promptContext: PromptContext) => Promise<string>;
}

/** What this module uses of the Gemini SDK. */
interface GenAI {
  models: {
    generateContent: (
      request: GenerateContentParameters
    ) => Promise<{ readonly text: string | undefined }>;
  };
}

// The SDK defaults to v1 since 3.0, and v1 rejects `systemInstruction` for our model.
const API_VERSION = "v1beta";

/**
 * How long each attempt may take. An answer usually takes a second, but about one request in twenty
 * hangs, some for over 40 seconds, and a second one then answers at once. Together they stay well
 * within the life of a LINE reply token.
 */
const ATTEMPT_TIMEOUTS_MS = [5_000, 10_000];

function connect(apiKey: string | undefined): GenAI {
  return new GoogleGenAI({ apiVersion: API_VERSION, ...(apiKey === undefined ? {} : { apiKey }) });
}

/** Asks again when an attempt times out; any other failure is final. */
async function generateContent(
  genAI: GenAI,
  request: GenerateContentParameters
): Promise<string | undefined> {
  let timedOut: unknown;
  for (const timeout of ATTEMPT_TIMEOUTS_MS) {
    const abortSignal = AbortSignal.timeout(timeout);
    try {
      const config = { ...request.config, abortSignal };
      return (await genAI.models.generateContent({ ...request, config })).text;
    } catch (error) {
      if (!abortSignal.aborted) throw error;
      timedOut = error;
    }
  }
  throw timedOut;
}

export function createGeminiClient({
  apiKey = process.env["GEMINI_API_KEY"],
  genAI = connect(apiKey),
}: { apiKey?: string | undefined; genAI?: GenAI } = {}): GeminiClient {
  return {
    async generateReply(promptContext) {
      return cleanModelReply(
        await generateContent(genAI, buildGenerateContentRequest(promptContext))
      );
    },
  };
}

export const defaultGeminiClient = createGeminiClient();
