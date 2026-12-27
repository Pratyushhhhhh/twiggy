/** Genie with a scripted model: proves the chat guards hold even when the model misbehaves. */
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { chat, latestChat, startNewChat, type GenieEvent } from "@/lib/agent/genie";
import { requestBody, type Message } from "@/lib/agent/llm";
import { isClearYes, NOTHING_STATED, readConstraints } from "@/lib/agent/language";
import type { User } from "@/lib/auth";
import { listOrders, viewCart } from "@/lib/commerce";
import { query } from "@/lib/db";

describe("reading the user's words", () => {
  const read = (t: string) => readConstraints(t, NOTHING_STATED);
  it.each([
    ["no peanuts, I am vegetarian", ["peanut"]],
    ["chinese food, I am allergic to soy", ["soy"]],
    ["dairy-free please", ["dairy"]],
    ["without egg or nuts", ["egg", "peanut", "tree_nut"]],
    ["jain food, gluten free", ["gluten"]],
    ["no, egg fried rice please", []],
    ["I want prawn curry", []],
  ])("allergens: %s", (t, expected) => expect(read(t).allergens.sort()).toEqual(expected));
  it.each([
    ["spicy under 300 that arrives in 30 minutes", 300],
    ["under 30 minutes", null],
    ["dinner below ₹1,200", 1200],
    ["200 rupaye se kam", 200],
    ["biryani for two", null],
  ])("price limit: %s", (t, cap) => expect(read(t).hardCap).toBe(cap));
  const at150 = { ...NOTHING_STATED, hardCap: 150 };
  it.each([
    ["my budget now is 300", 300], ["budget is 1,200 now", 1200], ["raise the limit to 500", 500], ["increase it to ₹400", 400],
    ["increase my budget from 150 to 300", 300], ["300 ka budget hai", 300], ["my budget is 2k", 2000], ["300", 300], ["ok 300 rupees", 300],
    ["no limit", null], ["budget is not an issue", null], ["make it two", 150], ["deliver in 60 minutes", 150], ["don't change my budget", 150],
  ])("changes a ₹150 limit: %s", (t, cap) => expect(readConstraints(t, at150)).toMatchObject({ hardCap: cap, budgetUnclear: false }));
  it.each(["my budget is very large now give me all types of desserts", "my budget is improved", "increase my budget", "raise the limit", "budget badha do"])(
    "a new budget without an amount is a question to ask: %s", (t) => {
      const s = readConstraints(t, at150);
      expect(s).toMatchObject({ hardCap: 150, budgetUnclear: true });
      expect(readConstraints("maybe 400", s)).toMatchObject({ hardCap: 400, budgetUnclear: false });
      expect(readConstraints("no limit", s)).toMatchObject({ hardCap: null, budgetUnclear: false });
    });
  it("reads diet, and only tightens", () => {
    expect(read("light jain lunch").diet).toBe("jain");
    expect(read("non-vegetarian food").diet).toBeNull();
    expect(readConstraints("I'm vegetarian", { ...NOTHING_STATED, diet: "jain" }).diet).toBe("jain");
  });
  it.each(["yes", "Yes, place the order", "ok go ahead", "haan kar do", "हाँ"])("is a yes: %s", (t) => expect(isClearYes(t)).toBe(true));
  it.each(["yes but make it two", "no", "yes?", "not yet", "ok my budget is 300", "ok add a dosa", "make it two", "haan lekin do kar do"])("is not a yes: %s", (t) => expect(isClearYes(t)).toBe(false));
});

describe("provider differences", () => {
  const call = (extra?: object) => ({ id: "1", type: "function" as const, function: { name: "view_cart", arguments: "{}" }, ...(extra && { extra_content: extra }) });
  const history: Message[] = [{ role: "user", content: "hi" }, { role: "assistant", content: "", tool_calls: [call(), call({ google: { thought_signature: "real" } })] }];
  const sent = (baseUrl: string) => JSON.stringify(requestBody({ baseUrl, model: "m" }, history, []));
  it("OpenAI gets its own parameters and no Gemini fields", () => {
    const body = sent("https://api.openai.com/v1");
    expect(body).toContain('"reasoning_effort":"none"');
    expect(body).not.toMatch(/extra_content|"max_tokens"|temperature/);
  });
  it("Gemini gets a signature on every tool call, keeping real ones", () => {
    const body = sent("https://generativelanguage.googleapis.com/v1beta/openai/");
    expect(body).toContain("skip_thought_signature_validator");
    expect(body).toContain('"thought_signature":"real"');
  });
});

describe("chat guards", () => {
  type Step = { text?: string; call?: [string, object]; fail?: true };
  let script: Step[] = [];
  let server: Server;
  let user: User;

  beforeAll(async () => {
    server = createServer((_req, res) => {
      const step = script.shift() ?? { text: "ok" };
      if (step.fail) return void res.writeHead(402).end("no credit");
      const delta = step.call
        ? { tool_calls: [{ index: 0, id: `c${Math.random()}`, function: { name: step.call[0], arguments: JSON.stringify(step.call[1]) } }] }
        : { content: step.text };
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\ndata: [DONE]\n\n`);
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    process.env.LLM_BASE_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    process.env.LLM_API_KEY = process.env.LLM_MODEL = "test";
  });
  afterAll(() => void server.close());
  beforeEach(async () => {
    [user] = await query<User>(`INSERT INTO users (name, diet, city, address, lat, lng) VALUES ('T','nonveg','Bengaluru','MG Road',12.97,77.59) RETURNING *`);
  });

  async function say(text: string, steps: Step[], id?: string) {
    script = steps;
    const events: GenieEvent[] = [];
    await chat(user, text, id, (e) => events.push(e));
    const done = events.find((e) => e.type === "done") as Extract<GenieEvent, { type: "done" }>;
    const errors = events.flatMap((e) => (e.type === "tool_end" && !e.ok ? [(e.result as { error: { code: string } }).error.code] : []));
    const reply = events.map((e) => (e.type === "text" ? e.delta : "")).join("");
    return { id: done.conversation_id, errors, reply };
  }
  const add: Step = { call: ["add_to_cart", { dish_id: "D0001" }] };
  const preview: Step = { call: ["preview_order", {}] };
  const place: Step = { call: ["place_order", { confirmation_id: "made-up" }] };

  it("a model that previews and orders in one go is stopped, even if the user said yes", async () => {
    const r = await say("yes order a dosa", [add, preview, place]);
    expect(r.errors).toEqual(["NEEDS_USER_YES"]);
    expect(await listOrders(user)).toEqual([]);
  });
  it("orders after a clear yes, but not after a change request", async () => {
    const { id } = await say("a dosa", [add, preview]);
    expect((await say("yes but make it two", [place], id)).errors).toEqual(["NEEDS_USER_YES"]);
    expect((await say("yes", [place], id)).errors).toEqual([]);
    expect(await listOrders(user)).toHaveLength(1);
  });
  it("tells the truth when the model fails right after a tool ran", async () => {
    const first = await say("a dosa", [add, preview, { fail: true }]);
    expect(first.reply).toMatch(/Shall I place this order/);
    const second = await say("yes", [place, { fail: true }], first.id);
    expect(second.reply).toMatch(/is placed/);
    expect(await listOrders(user)).toHaveLength(1);
  });
  it("lets the user raise a limit they set earlier", async () => {
    const { id, errors } = await say("a dosa under 150", [add]);
    expect(errors).toEqual(["OVER_STATED_LIMIT"]);
    expect((await say("my budget now is 400", [add, preview], id)).errors).toEqual([]);
    expect((await viewCart(user)).items).toHaveLength(1);
  });
  it("asks for the amount when the budget changed, without calling the model", async () => {
    const { id } = await say("a dosa under 150", [add]);
    const asked = await say("my budget is improved", [preview], id);
    expect(asked.reply).toMatch(/new budget.*₹150/);
    expect(script).toHaveLength(1);
    expect((await say("400", [add, preview], id)).errors).toEqual([]);
  });
  it("a new chat empties the cart, forgets old limits and keeps placed orders", async () => {
    const old = await say("a dosa", [add, preview]);
    await say("yes", [place], old.id);
    await say("another dosa under 400", [add, preview], old.id);
    const { conversation_id } = await startNewChat(user);
    expect((await viewCart(user)).items).toEqual([]);
    expect(await latestChat(user)).toEqual({ conversation_id, messages: [] });
    expect((await say("yes", [place], conversation_id)).errors).toEqual(["NEEDS_USER_YES"]);
    expect(await listOrders(user)).toHaveLength(1);
  });
  it("needs two separate yes messages above 2000", async () => {
    const { id } = await say("ten dosas", [{ call: ["add_to_cart", { dish_id: "D0001", quantity: 10 }] }, preview]);
    expect((await say("yes", [place, place], id)).errors).toEqual(["CONFIRM_AGAIN", "NEEDS_USER_YES"]);
    expect(await listOrders(user)).toEqual([]);
    await say("yes", [place], id);
    expect(await listOrders(user)).toHaveLength(1);
  });
  it("previewing again while waiting for the second yes does not start over", async () => {
    const { id } = await say("ten dosas", [{ call: ["add_to_cart", { dish_id: "D0001", quantity: 10 }] }, preview]);
    await say("yes", [place, place, preview], id);
    expect(await listOrders(user)).toEqual([]);
    expect((await say("yes", [place], id)).errors).toEqual([]);
    expect(await listOrders(user)).toHaveLength(1);
  });
  it("a changed cart needs two new yes messages", async () => {
    const { id } = await say("ten dosas", [{ call: ["add_to_cart", { dish_id: "D0001", quantity: 10 }] }, preview]);
    await say("yes", [place], id);
    await say("make it twelve", [{ call: ["update_cart_item", { dish_id: "D0001", quantity: 12 }] }, preview], id);
    expect((await say("yes", [place], id)).errors).toEqual(["CONFIRM_AGAIN"]);
    expect(await listOrders(user)).toEqual([]);
  });
  it("enforces an allergy and a price limit mentioned only in the chat", async () => {
    const r = await say("no gluten, under 300", [{ call: ["add_to_cart", { dish_id: "D0003" }] }, add]);
    expect(r.errors).toEqual(["ALLERGEN_BLOCKED", "OVER_STATED_LIMIT"]);
    expect((await viewCart(user)).items).toEqual([]);
  });
});
