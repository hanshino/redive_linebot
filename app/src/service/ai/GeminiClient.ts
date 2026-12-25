import { GoogleGenAI, type GenerateContentParameters } from "@google/genai";
import { buildGenerateContentRequest, cleanModelReply, type PromptContext } from "./GeminiPrompt";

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

function connect(apiKey: string | undefined): GenAI {
  return new GoogleGenAI(apiKey === undefined ? {} : { apiKey });
}

export function createGeminiClient({
  apiKey = process.env["GEMINI_API_KEY"],
  genAI = connect(apiKey),
}: { apiKey?: string | undefined; genAI?: GenAI } = {}): GeminiClient {
  return {
    async generateReply(promptContext) {
      const result = await genAI.models.generateContent(buildGenerateContentRequest(promptContext));
      return cleanModelReply(result.text);
    },
  };
}

export const defaultGeminiClient = createGeminiClient();
