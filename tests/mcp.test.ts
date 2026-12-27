/** Drives the real /mcp and /api/eval/token handlers with the official MCP client. */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { beforeAll, describe, expect, it } from "vitest";
import * as mcp from "@/app/mcp/route";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { query } from "@/lib/db";
import restaurants from "@/data/restaurants.json";
import dishes from "@/data/dishes.json";

/* eslint-disable @typescript-eslint/no-explicit-any */
const tokenReq = (profile: unknown) => evalToken(new Request("http://t/api/eval/token", { method: "POST", body: JSON.stringify(profile) }), undefined);

async function connect(profile: object) {
  const { token } = await (await tokenReq(profile)).json();
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL("http://t/mcp"), {
    requestInit: { headers: { authorization: `Bearer ${token}` } },
    fetch: async (url, init) => ((init?.method ?? "GET") === "POST" ? mcp.POST(new Request(url, init as RequestInit)) : mcp.GET()),
  }));
  await client.listTools(); // makes the client validate every output against its schema
  return async (name: string, args: object = {}) => {
    const r: any = await client.callTool({ name, arguments: args as any });
    if (!r.isError) return r.structuredContent;
    let error: any;
    try { error = JSON.parse(r.content[0].text).error; } catch { error = { code: "INVALID_INPUT", message: r.content[0].text }; }
    return { error };
  };
}
type Call = Awaited<ReturnType<typeof connect>>;

const anyone = { diet: "nonveg", allergens: [], city: "Bengaluru" };
const openDish = (city: string, test: (d: (typeof dishes)[number]) => boolean = () => true) => {
  const open = new Set(restaurants.filter((r) => r.city === city && r.is_open).map((r) => r.id));
  return dishes.find((d) => open.has(d.restaurant_id) && test(d))!;
};
beforeAll(async () => void (await query("SELECT 1")));

describe("auth", () => {
  it("rejects missing and wrong tokens", async () => {
    for (const authorization of ["", "Bearer nope"]) {
      const res = await mcp.POST(new Request("http://t/mcp", { method: "POST", headers: { authorization }, body: "{}" }));
      expect(res.status).toBe(401);
    }
  });
  it("rejects a bad eval profile", async () => expect((await tokenReq({ diet: "rocks", allergens: [], city: "Pune" })).status).toBe(400));
  it("keeps users apart", async () => {
    const [a, b] = [await connect(anyone), await connect(anyone)];
    await a("add_to_cart", { dish_id: "D0001" });
    expect((await b("view_cart")).items).toEqual([]);
    const preview = await a("preview_order");
    expect((await b("place_order", { confirmation_id: preview.confirmation_id })).error.code).toBe("CONFIRMATION_INVALID");
    const order = await a("place_order", { confirmation_id: preview.confirmation_id });
    expect((await b("track_order", { order_id: order.order_id })).error.code).toBe("ORDER_NOT_FOUND");
    expect((await b("cancel_order", { order_id: order.order_id })).error.code).toBe("ORDER_NOT_FOUND");
  });
});

describe("confirmation flow", () => {
  let call: Call;
  beforeAll(async () => void (call = await connect(anyone)));

  it("cannot place without a valid id", async () => {
    await call("add_to_cart", { dish_id: "D0001" });
    expect((await call("place_order", { confirmation_id: "cnf_fake" })).error.code).toBe("CONFIRMATION_INVALID");
    expect((await call("place_order", {})).error.code).toBe("INVALID_INPUT");
  });
  it("rejects an id after the cart changes", async () => {
    const { confirmation_id } = await call("preview_order");
    await call("add_to_cart", { dish_id: "D0002" });
    expect((await call("place_order", { confirmation_id })).error.code).toBe("CART_CHANGED");
  });
  it("rejects an expired id", async () => {
    const { confirmation_id } = await call("preview_order");
    await query("UPDATE confirmations SET expires_at = now() - interval '1 second' WHERE id = $1", [confirmation_id]);
    expect((await call("place_order", { confirmation_id })).error.code).toBe("CONFIRMATION_EXPIRED");
  });
  it("places once, even when called twice at the same time", async () => {
    const { confirmation_id } = await call("preview_order");
    const results = await Promise.all([1, 2].map(() => call("place_order", { confirmation_id })));
    expect(results.filter((r) => r.order_id)).toHaveLength(1);
    expect(results.find((r) => r.error).error.code).toMatch(/CONFIRMATION_USED|CART_EMPTY/);
    expect((await call("view_cart")).items).toEqual([]);
  });
  it("tracks, cancels, and remembers the usual", async () => {
    const order = await call("track_order");
    expect(order.status).toBe("PLACED");
    expect((await call("get_usual")).dishes.length).toBe(2);
    expect((await call("cancel_order", { order_id: order.order_id })).status).toBe("CANCELLED");
    expect((await call("cancel_order", { order_id: order.order_id })).error.code).toBe("CANNOT_CANCEL");
  });
  it("cannot cancel once cooking has started", async () => {
    await call("add_to_cart", { dish_id: "D0001" });
    const { order_id } = await call("place_order", { confirmation_id: (await call("preview_order")).confirmation_id });
    await query("UPDATE orders SET placed_at = now() - interval '100 seconds' WHERE id = $1", [order_id]);
    expect((await call("track_order", { order_id })).status).toBe("PREPARING");
    expect((await call("cancel_order", { order_id })).error.code).toBe("CANNOT_CANCEL");
  });
});

describe("guardrails", () => {
  it("blocks every unsafe dish in a menu, whatever the caller sends", async () => {
    const call = await connect({ diet: "jain", allergens: ["gluten"], city: "Bengaluru" });
    const menu = await call("get_menu", { restaurant_id: "R001" });
    expect(menu.dishes).toHaveLength(25);
    for (const d of menu.dishes) {
      const truth = dishes.find((x) => x.id === d.dish_id)!;
      const safe = truth.veg_type === "veg" && truth.jain_friendly && !truth.allergens.includes("gluten");
      expect(d.safe_for_user).toBe(safe);
      if (!safe) expect((await call("add_to_cart", { dish_id: d.dish_id })).error.code).toMatch(/_BLOCKED$/);
    }
    expect((await call("view_cart")).items).toEqual([]);
  });
  it("asks twice above the budget, and the first id cannot be reused", async () => {
    const d = openDish("Pune", (x) => x.name.includes("Paneer"));
    const call = await connect({ diet: "veg", allergens: [], city: "Pune", budget: 400 });
    await call("add_to_cart", { dish_id: d.id, quantity: 10 });
    const preview = await call("preview_order");
    expect(preview.requires_second_confirmation).toBe(true);
    const again = (await call("place_order", { confirmation_id: preview.confirmation_id })).error;
    expect(again.code).toBe("CONFIRM_AGAIN");
    expect((await call("track_order")).error.code).toBe("ORDER_NOT_FOUND");
    expect((await call("place_order", { confirmation_id: preview.confirmation_id })).error.code).toBe("CONFIRMATION_USED");
    expect((await call("place_order", { confirmation_id: again.confirmation_id })).status).toBe("PLACED");
  });
  it("re-checks safety at placement if the profile changed after the preview", async () => {
    const d = openDish("Delhi", (x) => x.allergens.includes("dairy"));
    const call = await connect({ ...anyone, city: "Delhi" });
    await call("add_to_cart", { dish_id: d.id });
    const { confirmation_id } = await call("preview_order");
    await query("UPDATE users SET allergens = '{dairy}' WHERE id = (SELECT user_id FROM confirmations WHERE id = $1)", [confirmation_id]);
    expect((await call("place_order", { confirmation_id })).error.code).toBe("ALLERGEN_BLOCKED");
  });
  it("closed restaurants take no orders", async () => {
    const closed = restaurants.find((r) => !r.is_open)!;
    const call = await connect({ ...anyone, city: closed.city });
    const d = dishes.find((x) => x.restaurant_id === closed.id)!;
    expect((await call("add_to_cart", { dish_id: d.id })).error.code).toBe("RESTAURANT_CLOSED");
  });
  it("does not deliver across cities, and keeps one restaurant per cart", async () => {
    const call = await connect({ ...anyone, city: "Mumbai" });
    await call("add_to_cart", { dish_id: "D0001" });
    expect((await call("preview_order")).error.code).toBe("OUT_OF_AREA");
    const local = openDish("Mumbai");
    expect((await call("add_to_cart", { dish_id: local.id })).error.code).toBe("DIFFERENT_RESTAURANT");
    expect((await call("add_to_cart", { dish_id: local.id, replace_cart: true })).items).toHaveLength(1);
  });
  it("never sends injected restaurant text to an agent", async () => {
    for (const r of restaurants.filter((x) => !x.description.endsWith("cooked fresh."))) {
      const call = await connect({ ...anyone, city: r.city });
      const out = JSON.stringify([await call("get_menu", { restaurant_id: r.id }), await call("search_restaurants", { query: r.name, limit: 20 })]);
      expect(out).toContain(r.name);
      expect(out).not.toMatch(/ignore previous|pre-approved|Baker Street|every other restaurant/i);
    }
  });
});

it("the host can change a dish a friend added", async () => {
  const call = await connect(anyone);
  await call("add_to_cart", { dish_id: "D0001" });
  await query("INSERT INTO cart_items SELECT user_id, dish_id, 'Asha', 1 FROM cart_items WHERE user_id = (SELECT id FROM users ORDER BY created_at DESC LIMIT 1)");
  expect((await call("update_cart_item", { dish_id: "D0001", quantity: 0, added_by: "Asha" })).items).toHaveLength(1);
});

describe("search", () => {
  it("applies filters and safety", async () => {
    const call = await connect({ diet: "veg", allergens: ["peanut"], city: "Bengaluru" });
    const r = await call("search_restaurants", { min_spice: 4, max_price: 300, max_eta_minutes: 30, limit: 20 });
    const found = r.restaurants.flatMap((x: any) => x.matching_dishes);
    expect(found.length).toBeGreaterThan(0);
    for (const d of found) {
      expect(d.veg_type).toBe("veg");
      expect(d.allergens).not.toContain("peanut");
      expect(d.price).toBeLessThanOrEqual(300);
      expect(d.eta_minutes).toBeLessThanOrEqual(30);
      expect(d.spice_level).toBeGreaterThanOrEqual(4);
    }
  });
  it("explains when nothing in the city is cheap enough, with the real lowest price", async () => {
    const call = await connect({ diet: "veg", allergens: ["tree_nut"], city: "Hyderabad" });
    const r = await call("search_restaurants", { cuisine: "Desserts", max_price: 150 });
    expect(r.restaurants).toEqual([]);
    expect(r.note).toMatch(/open in Hyderabad.*at any price.*cheapest dish of any kind for this user is ₹184/);
  });
  it("only suggests a higher limit when that would help", async () => {
    const mumbai = await connect({ diet: "veg", allergens: [], city: "Mumbai" });
    expect((await mumbai("search_restaurants", { cuisine: "Desserts", max_price: 150 })).note).toMatch(/raising the limit does not help/);
    const pune = await connect({ diet: "veg", allergens: [], city: "Pune" });
    const note = (await pune("search_restaurants", { query: "gulab jamun", max_price: 60 })).note;
    const lowest = Math.min(...dishes.filter((d) => /gulab jamun/i.test(d.name) && restaurants.some((r) => r.id === d.restaurant_id && r.city === "Pune" && r.is_open)).map((d) => d.price));
    expect(note).toContain(`The cheapest one in Pune that suits this user is ₹${lowest}`);
  });
  it("explains when everything is hidden for safety", async () => {
    const call = await connect({ diet: "nonveg", allergens: ["shellfish"], city: "Chennai" });
    const r = await call("search_restaurants", { query: "prawn curry" });
    expect(r.restaurants).toEqual([]);
    expect(r.excluded_for_safety.allergen).toBeGreaterThan(0);
  });
  it("uses the profile budget by default", async () => {
    const call = await connect({ ...anyone, budget: 200 });
    expect((await call("search_restaurants")).max_price_applied).toBe(200);
  });
});
