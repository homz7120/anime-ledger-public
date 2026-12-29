/** استدعاء Gemini مع إعادة المحاولة والانتقال لنموذج بديل عند الضغط */
import { GoogleGenAI } from '@google/genai';

export function createGeminiClient(apiKey: string, useVertex = false) {
  if (useVertex) {
    return new GoogleGenAI({ vertexai: true, apiKey });
  }
  return new GoogleGenAI({ apiKey });
}

export function isTransientError(err: any): boolean {
  const msg = err?.message || String(err);
  return (
    err?.status === 'UNAVAILABLE' ||
    ['503', 'high demand', '429', 'RESOURCE_EXHAUSTED', 'overloaded'].some(k => msg.includes(k))
  );
}

export async function callGeminiWithRetry(
  ai: GoogleGenAI,
  params: {
    contents: any;
    config?: any;
    preferredModel?: string;
    timeoutMs?: number;
  }
) {
  const models = [
    params.preferredModel || process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
    'gemini-3.8-flash',
    'gemini-3.1-flash-lite',
  ];

  // Remove duplicates while maintaining priority order
  const candidateModels = Array.from(new Set(models));
  const timeoutMs = params.timeoutMs ?? 45_000;
  let lastError: any = null;

  for (const model of candidateModels) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const config = {
          ...(params.config || {}),
        };
        const res = await Promise.race([
          ai.models.generateContent({
            model,
            contents: params.contents,
            config,
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error(`Gemini timeout after ${timeoutMs}ms (${model})`)), timeoutMs)
          ),
        ]);
        return { response: res, modelUsed: model };
      } catch (err: any) {
        lastError = err;
        const isTransient = isTransientError(err);

        if (isTransient && attempt === 0) {
          // Quick wait before 1 retry on the same model
          await new Promise((resolve) => setTimeout(resolve, 600));
          continue;
        }

        // If not transient or second attempt failed, break to next candidate model
        break;
      }
    }
  }

  throw lastError;
}
