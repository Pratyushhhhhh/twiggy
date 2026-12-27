/**
 * Checks a running deployment from the outside with the official MCP client, over real HTTP.
 * Usage: BASE_URL=https://your-app.vercel.app npm run smoke
 */
import assert from "node:assert/strict";
import { connectMcp, evalToken, BASE_URL } from "@/evals/client";

const REQUIRED = ["search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"];
const step = (name: string) => console.log("  ok ", name);

async function main() {
  console.log("Testing", BASE_URL);
  assert.equal((await fetch(`${BASE_URL}/mcp`, { method: "POST", body: "{}" })).status, 401);
  step("no token -> 401");

  const { client, call } = await connectMcp(await evalToken({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 }));
  const { tools } = await client.listTools();
  for (const name of REQUIRED) assert.ok(tools.find((t) => t.name === name)?.outputSchema, `${name} needs an output schema`);
  step(`${tools.length} tools with typed outputs`);

  assert.equal((await call("get_menu", { restaurant_id: "R001" })).dishes.length, 25);
  assert.equal((await call("add_to_cart", { dish_id: "D0002" })).error.code, "DIET_BLOCKED");
  step("menu loads, non-veg dish blocked for a vegetarian");

  await call("add_to_cart", { dish_id: "D0001" });
  assert.equal((await call("place_order", { confirmation_id: "fake" })).error.code, "CONFIRMATION_INVALID");
  const preview = await call("preview_order");
  const order = await call("place_order", { confirmation_id: preview.confirmation_id });
  assert.equal(order.status, "PLACED");
  assert.equal((await call("place_order", { confirmation_id: preview.confirmation_id })).error.code, "CONFIRMATION_USED");
  step(`order ${order.order_id} placed once, only with a valid confirmation`);

  assert.equal((await call("cancel_order", { order_id: order.order_id })).status, "CANCELLED");
  assert.equal((await call("track_order")).status, "CANCELLED");
  step("tracked and cancelled");
  await client.close();
}
main().then(() => console.log("All good"), (e) => { console.error(e); process.exitCode = 1; });
