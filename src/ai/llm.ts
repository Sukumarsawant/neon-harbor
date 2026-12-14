/**
 * The LLM client: any OpenAI-compatible chat completions endpoint (OpenAI, Groq, OpenRouter,
 * Together, a local Ollama or llama.cpp server, Gemini's OpenAI endpoint). Configured only by
 * environment variables on the server; the key never reaches the browser.
 *   LLM_API_KEY   required to use an LLM (not needed for a local server: set LLM_API_KEY=none)
 *   LLM_BASE_URL  default https://api.openai.com/v1
 *   LLM_MODEL     default gpt-4o-mini
 */
export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

export function llmConfigured(): boolean {
  return Boolean(process.env.LLM_API_KEY);
}

export function llmInfo(): { mode: "llm" | "rules"; model: string | null } {
  return llmConfigured() ? { mode: "llm", model: process.env.LLM_MODEL || "gpt-4o-mini" } : { mode: "rules", model: null };
}

export async function chatJSON(messages: ChatMessage[], opts: { temperature?: number; maxTokens?: number; fetchImpl?: typeof fetch } = {}): Promise<{ text: string; ms: number }> {
  const base = (process.env.LLM_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const key = process.env.LLM_API_KEY;
  if (!key) throw new Error("LLM_API_KEY is not set");
  const t0 = Date.now();
  const res = await (opts.fetchImpl ?? fetch)(`${base}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(key !== "none" ? { authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify({ model: process.env.LLM_MODEL || "gpt-4o-mini", messages, temperature: opts.temperature ?? 0.8, max_tokens: opts.maxTokens ?? 700, response_format: { type: "json_object" } }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body = await res.json() as { choices?: { message?: { content?: string } }[] };
  const text = body.choices?.[0]?.message?.content;
  if (typeof text !== "string") throw new Error("LLM returned no message");
  return { text, ms: Date.now() - t0 };
}

/** Parse JSON from a model reply, tolerating a ```json fence around it. */
export function parseJSON(text: string): unknown {
  const m = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  return JSON.parse((m ? m[1] : text).trim());
}
