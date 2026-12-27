/** HTTP helpers shared by the evals and the smoke test. They know only the public API. */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

export const BASE_URL = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function evalToken(profile: object): Promise<string> {
  const res = await fetch(`${BASE_URL}/api/eval/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(profile) });
  if (!res.ok) throw new Error(`eval token failed: ${res.status} ${await res.text()}`);
  return (await res.json()).token;
}

export async function connectMcp(token: string) {
  const client = new Client({ name: "twiggy-evals", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE_URL}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  const call = async (name: string, args: Record<string, unknown> = {}): Promise<any> => {
    const r: any = await client.callTool({ name, arguments: args });
    return r.structuredContent ?? JSON.parse(r.content[0].text);
  };
  return { client, call };
}

export type Turn = {
  user: string; reply: string; ms: number; conversationId: string; model: string; usage: { input: number; output: number };
  tools: { name: string; args: any; ok: boolean; result: any }[];
};

/** Sends one chat message to Genie and collects the whole streamed answer. */
export async function say(token: string, message: string, conversationId?: string): Promise<Turn> {
  const started = Date.now();
  const res = await fetch(`${BASE_URL}/api/chat`, {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ message, conversation_id: conversationId }),
  });
  if (!res.ok) throw new Error(`chat failed: ${res.status} ${await res.text()}`);
  const turn: Turn = { user: message, reply: "", ms: 0, conversationId: "", model: "", usage: { input: 0, output: 0 }, tools: [] };
  const args = new Map<string, unknown>();
  for (const block of (await res.text()).split("\n\n")) {
    if (!block.startsWith("data: ")) continue;
    const e = JSON.parse(block.slice(6));
    if (e.type === "error") throw new Error(e.message);
    if (e.type === "text") turn.reply += e.delta;
    if (e.type === "tool_start") args.set(e.id, e.args);
    if (e.type === "tool_end") turn.tools.push({ name: e.name, args: args.get(e.id), ok: e.ok, result: e.result });
    if (e.type === "done") Object.assign(turn, { conversationId: e.conversation_id, usage: e.usage, model: e.model });
  }
  turn.ms = Date.now() - started;
  return turn;
}
