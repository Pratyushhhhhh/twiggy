/** A small streaming client for any OpenAI-compatible chat API (OpenAI, Gemini, Groq, OpenRouter). */
import { TwiggyError } from "../errors";

export type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string }; extra_content?: unknown };
export type Message =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };
export type ToolSpec = { type: "function"; function: { name: string; description?: string; parameters: unknown } };
export type Usage = { input: number; output: number };
type Provider = { baseUrl: string; key: string; model: string };

function providers(): Provider[] {
  const e = process.env;
  return [
    { baseUrl: e.LLM_BASE_URL, key: e.LLM_API_KEY, model: e.LLM_MODEL },
    // The fallback may be another model on the same account, so its URL and key are optional.
    { baseUrl: e.LLM_FALLBACK_BASE_URL || e.LLM_BASE_URL, key: e.LLM_FALLBACK_API_KEY || e.LLM_API_KEY, model: e.LLM_FALLBACK_MODEL },
  ].filter((p): p is Provider => Boolean(p.baseUrl && p.key && p.model));
}

/** Replies are short. Without a cap, providers reserve budget for the longest possible answer. */
const MAX_REPLY_TOKENS = 1500;

/** The request body, with the few differences between providers. */
export function requestBody(p: { baseUrl: string; model: string }, messages: Message[], tools: ToolSpec[]) {
  const host = new URL(p.baseUrl).hostname;
  // Gemini wants its thought signature back on every tool call. Others reject the field, and calls made by
  // another model have none, so after a switch Gemini gets its documented placeholder.
  const signature = { google: { thought_signature: "skip_thought_signature_validator" } };
  const forProvider = messages.map((m) => (m.role === "assistant" && m.tool_calls
    ? { ...m, tool_calls: m.tool_calls.map(({ extra_content, ...call }) => (host.endsWith("googleapis.com") ? { ...call, extra_content: extra_content ?? signature } : call)) }
    : m));
  const common = { model: p.model, messages: forProvider, tools, stream: true, stream_options: { include_usage: true } };
  return host === "api.openai.com"
    ? { ...common, max_completion_tokens: MAX_REPLY_TOKENS, reasoning_effort: "none" } // tools need "none" in this API
    : { ...common, max_tokens: MAX_REPLY_TOKENS, temperature: 0.2 };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Opens a stream, retrying rate limits and outages, then trying the fallback provider. */
async function open(messages: Message[], tools: ToolSpec[]) {
  const list = providers();
  if (!list.length) throw new TwiggyError("LLM_NOT_CONFIGURED", "Genie's language model is not configured yet.", {}, 503);
  for (const p of list) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetch(`${p.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${p.key}` },
        body: JSON.stringify(requestBody(p, messages, tools)),
        signal: AbortSignal.timeout(60_000),
      }).catch((e: Error) => e);
      if (res instanceof Response && res.ok && res.body) return { body: res.body, model: p.model };

      const status = res instanceof Response ? res.status : 0;
      const detail = res instanceof Response ? await res.text() : res.message;
      console.error(`LLM ${p.model} failed:`, status, detail.slice(0, 500));
      if (status && status !== 429 && status < 500) break; // our request or key is wrong: retrying will not help
      // Gemini puts the wait in the body. A used-up quota means a long wait, so move on to the fallback at once.
      const wait = Number((res instanceof Response && res.headers.get("retry-after")) || /"retryDelay":\s*"([\d.]+)s"/.exec(detail)?.[1] || 0);
      if (wait > 10) break;
      if (attempt < 2) await sleep(wait ? wait * 1000 : 1000 * 2 ** attempt);
    }
  }
  throw new TwiggyError("LLM_BUSY", "Genie is busy right now. Your cart is safe; please try again in a minute.", {}, 503);
}

/** One model turn. Text is passed to `onText` as it arrives; tool calls are assembled and returned. */
export async function complete(messages: Message[], tools: ToolSpec[], onText: (delta: string) => void) {
  const { body, model } = await open(messages, tools);
  const calls: ToolCall[] = [];
  const usage: Usage = { input: 0, output: 0 };
  let text = "";

  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
  const handle = (chunk: any) => {
    if (chunk.error) { // some providers report a failure inside a 200 response
      console.error(`LLM ${model} failed mid-stream:`, JSON.stringify(chunk.error).slice(0, 500));
      throw new TwiggyError("LLM_BUSY", "Genie was interrupted. Please try again.", {}, 503);
    }
    if (chunk.usage) Object.assign(usage, { input: chunk.usage.prompt_tokens ?? 0, output: chunk.usage.completion_tokens ?? 0 });
    const delta = chunk.choices?.[0]?.delta;
    if (delta?.content) {
      text += delta.content;
      onText(delta.content);
    }
    for (const part of delta?.tool_calls ?? []) {
      // Some providers omit the index and send each call whole; a new id then means a new call.
      let i = part.index ?? calls.findIndex((c) => c.id === part.id);
      if (i < 0) i = calls.length;
      const call = (calls[i] ??= { id: "", type: "function", function: { name: "", arguments: "" } });
      if (part.id) call.id = part.id;
      if (part.function?.name) call.function.name = part.function.name;
      call.function.arguments += part.function?.arguments ?? "";
      if (part.extra_content) call.extra_content = part.extra_content; // Gemini's thought signature must be sent back
    }
  };

  const decoder = new TextDecoder();
  let buffer = "";
  for await (const bytes of body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(bytes, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop()!;
    for (const line of lines) {
      const data = line.startsWith("data:") ? line.slice(5).trim() : "";
      if (data && data !== "[DONE]") handle(JSON.parse(data));
    }
  }
  const toolCalls = calls.filter((c) => c?.function.name).map((c, i) => ({ ...c, id: c.id || `call_${Date.now()}_${i}` }));
  return { text, toolCalls, usage, model };
}
