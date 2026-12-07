import { ApiError, GoogleGenAI } from '@google/genai';
import { env } from '../../config/env.js';

// AI-assisted comments – the ONLY file that knows the AI provider (Gemini API, @google/genai, chosen 08/12/2026).
// Switching provider = rewriting this file with the same function: writeJson(...) -> { content, usage, model }.
// Nothing sent or received is logged (no student data in the server log).

export class LlmUnavailable extends Error {
  constructor(reason) {
    super(reason);
    this.reason = reason;
  }
}

let client = null;
function gemini() {
  if (!env.ai.geminiApiKey) throw new LlmUnavailable('NO_API_KEY');
  client ??= new GoogleGenAI({
    apiKey: env.ai.geminiApiKey,
    // 3 attempts in all with the SDK's backoff (429 / 5xx), 30 s each.
    httpOptions: { timeout: 30_000, retryOptions: { attempts: 3 } },
  });
  return client;
}

// Test hook: replaces the Gemini call (unit tests never reach Google).
let fake = null;
export function setFakeLlm(fn) {
  fake = fn;
}

/**
 * One call: the system prompt, the pseudonymized payload as JSON, optionally the problems of the previous answer.
 * Returns the parsed JSON, or throws LlmUnavailable (no key, API error, blocked, cut, not JSON).
 */
export async function writeJson({ systemPrompt, schema, payload, feedback = null }) {
  const contents = [{ role: 'user', parts: [{ text: JSON.stringify(payload) }] }];
  if (feedback) {
    contents.push({ role: 'user', parts: [{ text: `Bản trước chưa đạt yêu cầu: ${feedback}. Hãy viết lại, giữ đúng quy tắc.` }] });
  }
  if (fake) return fake({ systemPrompt, schema, payload, feedback });

  let response;
  try {
    response = await gemini().models.generateContent({
      model: env.ai.model,
      contents,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: 'application/json',
        responseJsonSchema: schema,
        maxOutputTokens: 2048,
      },
    });
  } catch (err) {
    if (err instanceof LlmUnavailable) throw err;
    if (err instanceof ApiError) throw new LlmUnavailable(err.status === 429 ? 'RATE_LIMITED' : `API_${err.status}`);
    throw new LlmUnavailable('CONNECTION');
  }

  if (response.promptFeedback?.blockReason) throw new LlmUnavailable(`BLOCKED_${response.promptFeedback.blockReason}`);
  const finish = response.candidates?.[0]?.finishReason;
  if (finish === 'MAX_TOKENS') throw new LlmUnavailable('TRUNCATED');
  if (finish && finish !== 'STOP') throw new LlmUnavailable(`FINISH_${finish}`);
  let content;
  try {
    content = JSON.parse(response.text ?? '');
  } catch {
    throw new LlmUnavailable('BAD_JSON');
  }
  const meta = response.usageMetadata ?? {};
  return {
    content,
    model: response.modelVersion || env.ai.model,
    usage: {
      inputTokens: meta.promptTokenCount ?? null,
      outputTokens: (meta.candidatesTokenCount ?? 0) + (meta.thoughtsTokenCount ?? 0) || null,
    },
  };
}
