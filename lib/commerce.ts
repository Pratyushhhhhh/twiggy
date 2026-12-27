/**
 * The Twiggy commerce service. The REST API, the MCP server and Genie all call these
 * functions, so a guardrail written here cannot be bypassed by any of them.
 */
import { createHash, randomBytes } from "node:crypto";
import type { User } from "./auth";
import { query, tx, type Tx } from "./db";
import {
  canCancel, HIGH_VALUE_LIMIT, needsSecondConfirmation, orderStatus, orderTimeline, safetyViolation, travelMinutes,
  unverifiableAllergens, type DishFacts, type OrderStatus, type Profile,
} from "./domain";
import { TwiggyError } from "./errors";

/** The user plus an optional hard spending cap stated in the current chat ("under 300"). */
export type Shopper = User & { hardCap?: number | null };

type Restaurant = { id: string; name: string; city: string; cuisine: string; lat: number; lng: number; rating: number; open_hours: string; is_open: boolean };
type Dish = DishFacts & { id: string; restaurant_id: string; spice_level: number; price: number; prep_minutes: number; rating: number };

// The description column is deliberately missing: it is untrusted text (see ARCHITECTURE.md).
const RESTAURANT_COLUMNS = "id, name, city, cuisine, lat, lng, rating, open_hours, is_open";
const CONFIRMATION_MINUTES = 10;
const MAX_QUANTITY = 50;
const simSpeed = () => Number(process.env.SIM_SPEED) || 1;

// ---------- Catalogue ----------

export type SearchFilters = {
  query?: string; cuisine?: string; veg_only?: boolean; min_price?: number; max_price?: number; min_rating?: number;
  max_eta_minutes?: number; min_spice?: number; max_spice?: number; include_closed?: boolean;
  sort_by?: "rating" | "price" | "eta"; limit?: number;
};

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** "biryani" must match dish names, not "Biryani Hub" (which sells seafood), unless a full restaurant name is given. */
function matchesQuery(q: string, dish: Dish, r: Restaurant, mode: "all" | "any"): boolean {
  const tokens = words(q).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));
  if (!tokens.length) return true;
  const name = words(r.name).join(" ");
  const phrase = words(q).join(" ");
  if (phrase === r.id.toLowerCase() || (words(q).length > 1 && name.includes(phrase))) return true;
  const text = `${dish.name} ${r.cuisine}`.toLowerCase();
  return mode === "all" ? tokens.every((t) => text.includes(t)) : tokens.some((t) => t.length > 2 && text.includes(t));
}

const dishView = (d: Dish, r: Restaurant, travel: number) => ({
  dish_id: d.id, name: d.name, price: d.price, veg_type: d.veg_type, jain_friendly: d.jain_friendly, spice_level: d.spice_level,
  allergens: d.allergens, rating: d.rating, eta_minutes: d.prep_minutes + travel,
});
const restaurantView = (r: Restaurant, travel: number) => ({
  restaurant_id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, rating: r.rating, is_open: r.is_open,
  open_hours: r.open_hours, travel_minutes: travel,
});

export async function searchRestaurants(user: Shopper, f: SearchFilters) {
  const maxPrice = f.max_price ?? user.hardCap ?? user.budget ?? null;
  const restaurants = await query<Restaurant>(
    `SELECT ${RESTAURANT_COLUMNS} FROM restaurants
     WHERE city = $1 AND ($2 OR is_open) AND ($3::text IS NULL OR cuisine ILIKE '%' || $3 || '%') AND rating >= $4`,
    [user.city, f.include_closed ?? false, f.cuisine?.replace(/[%_\\]/g, "") ?? null, f.min_rating ?? 0],
  );
  const byId = new Map(restaurants.map((r) => [r.id, { r, travel: travelMinutes(r, user) }]));
  const dishes = await query<Dish>(
    `SELECT * FROM dishes WHERE restaurant_id = ANY($1) AND price >= $2 AND ($3::int IS NULL OR price <= $3)
       AND spice_level BETWEEN $4 AND $5 AND (NOT $6 OR veg_type = 'veg')`,
    [[...byId.keys()], f.min_price ?? 0, maxPrice, f.min_spice ?? 1, f.max_spice ?? 5, f.veg_only ?? false],
  );
  const inTime = dishes.filter((d) => f.max_eta_minutes === undefined || d.prep_minutes + byId.get(d.restaurant_id)!.travel <= f.max_eta_minutes);

  let matched = inTime.filter((d) => matchesQuery(f.query ?? "", d, byId.get(d.restaurant_id)!.r, "all"));
  const exact = matched.length > 0;
  if (!exact) matched = inTime.filter((d) => matchesQuery(f.query ?? "", d, byId.get(d.restaurant_id)!.r, "any"));

  // Unsafe dishes are removed here, but counted, so the agent can explain "we have it, but not for you".
  const excluded = { allergen: 0, diet: 0 };
  const safe = matched.filter((d) => {
    const v = safetyViolation(user, d);
    if (v) excluded[v.type]++;
    return !v;
  });

  const eta = (d: Dish) => d.prep_minutes + byId.get(d.restaurant_id)!.travel;
  const score = { rating: (d: Dish) => -d.rating, price: (d: Dish) => d.price, eta }[f.sort_by ?? "rating"];
  safe.sort((a, b) => score(a) - score(b) || b.rating - a.rating || a.id.localeCompare(b.id));

  const groups = new Map<string, Dish[]>();
  for (const d of safe) groups.set(d.restaurant_id, [...(groups.get(d.restaurant_id) ?? []), d]);
  const results = [...groups].slice(0, f.limit ?? 5).map(([id, list]) => {
    const { r, travel } = byId.get(id)!;
    return { ...restaurantView(r, travel), matching_dishes: list.slice(0, 4).map((d) => dishView(d, r, travel)) };
  });

  let note = "All dishes shown are safe for this user's diet and allergens.";
  if (!results.length) {
    note = excluded.allergen + excluded.diet
      ? "Matching dishes exist, but every one conflicts with this user's allergens or diet. Say so and offer a different dish."
      : "Nothing matches. Relax a filter or ask the user what to change. Do not invent results.";
    // Say whether more money would help, so the user is never asked to raise a limit for nothing.
    if (maxPrice !== null && !(excluded.allergen + excluded.diet)) {
      const cheapest = await cheapestSafePrice(user, f);
      if (cheapest !== null && cheapest > maxPrice) {
        note = `No match costs ₹${maxPrice} or less. The cheapest one in ${user.city} that suits this user is ₹${cheapest}. Tell the user exactly this and ask if they want to raise the limit. Do not search again.`;
      } else {
        const anything = await cheapestSafePrice(user, {});
        note = `Restaurants are open in ${user.city}, but none has this at any price, so raising the limit does not help. Do not ask for a new limit. Say so and offer something else${anything !== null && anything > maxPrice ? `; the cheapest dish of any kind for this user is ₹${anything}` : " you find with another search"}.`;
      }
    }
  } else if (f.query && !exact) note = `No exact match for "${f.query}". These are only partial matches: tell the user.`;
  return { city: user.city, max_price_applied: maxPrice, total_matches: safe.length, excluded_for_safety: excluded, note, restaurants: results };
}

/** The lowest price of a safe dish matching the same dish and cuisine, ignoring every other filter. */
async function cheapestSafePrice(user: Shopper, f: Pick<SearchFilters, "query" | "cuisine">): Promise<number | null> {
  const open = await query<Restaurant>(`SELECT ${RESTAURANT_COLUMNS} FROM restaurants WHERE city = $1 AND is_open AND ($2::text IS NULL OR cuisine ILIKE '%' || $2 || '%')`, [user.city, f.cuisine?.replace(/[%_\\]/g, "") ?? null]);
  const byId = new Map(open.map((r) => [r.id, r]));
  const dishes = await query<Dish>("SELECT * FROM dishes WHERE restaurant_id = ANY($1) ORDER BY price", [[...byId.keys()]]);
  return dishes.find((d) => matchesQuery(f.query ?? "", d, byId.get(d.restaurant_id)!, "all") && !safetyViolation(user, d))?.price ?? null;
}

export async function getMenu(user: Shopper, restaurantId: string) {
  const [r] = await query<Restaurant>(`SELECT ${RESTAURANT_COLUMNS} FROM restaurants WHERE id = $1`, [restaurantId.trim().toUpperCase()]);
  if (!r) throw new TwiggyError("RESTAURANT_NOT_FOUND", `No restaurant with id ${restaurantId}.`, {}, 404);
  const travel = travelMinutes(r, user);
  const dishes = await query<Dish>("SELECT * FROM dishes WHERE restaurant_id = $1 ORDER BY id", [r.id]);
  return {
    restaurant: { ...restaurantView(r, travel), delivers_to_user: r.city === user.city },
    dishes: dishes.map((d) => {
      const blocked = safetyViolation(user, d);
      return { ...dishView(d, r, travel), safe_for_user: !blocked, blocked_reason: blocked?.reason ?? null };
    }),
  };
}

// ---------- Cart ----------

type CartRow = Dish & { quantity: number; added_by: string };

async function readCart(db: Tx, userId: string, lock = false) {
  const [cart] = await db.query<{ restaurant_id: string | null }>(`SELECT restaurant_id FROM carts WHERE user_id = $1 ${lock ? "FOR UPDATE" : ""}`, [userId]);
  if (!cart?.restaurant_id) return { restaurant: null, rows: [] as CartRow[] };
  const [restaurant] = await db.query<Restaurant>(`SELECT ${RESTAURANT_COLUMNS} FROM restaurants WHERE id = $1`, [cart.restaurant_id]);
  const rows = await db.query<CartRow>(
    "SELECT d.*, c.quantity, c.added_by FROM cart_items c JOIN dishes d ON d.id = c.dish_id WHERE c.user_id = $1 ORDER BY d.id, c.added_by",
    [userId],
  );
  return { restaurant, rows };
}

function cartView(user: Shopper, restaurant: Restaurant | null, rows: CartRow[]) {
  const total = rows.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const travel = restaurant ? travelMinutes(restaurant, user) : 0;
  return {
    restaurant: restaurant && rows.length ? restaurantView(restaurant, travel) : null,
    items: rows.map((i) => ({
      dish_id: i.id, name: i.name, quantity: i.quantity, unit_price: i.price, line_total: i.price * i.quantity,
      veg_type: i.veg_type, spice_level: i.spice_level, allergens: i.allergens, added_by: i.added_by || null,
    })),
    total,
    // The kitchen cooks everything in parallel, so the slowest dish decides.
    eta_minutes: rows.length ? Math.max(...rows.map((i) => i.prep_minutes)) + travel : null,
  };
}
export type CartView = ReturnType<typeof cartView>;

export async function viewCart(user: Shopper): Promise<CartView> {
  const { restaurant, rows } = await readCart({ query }, user.id);
  return cartView(user, restaurant, rows);
}

function assertSafe(profile: Profile, dish: DishFacts & { id: string }) {
  const v = safetyViolation(profile, dish);
  if (v) throw new TwiggyError(v.type === "allergen" ? "ALLERGEN_BLOCKED" : "DIET_BLOCKED", `${v.reason} It cannot be added. Offer a safe alternative.`, { dish_id: dish.id }, 422);
}
function assertOpen(r: Restaurant) {
  if (!r.is_open) throw new TwiggyError("RESTAURANT_CLOSED", `${r.name} is closed and is not taking orders.`, { restaurant_id: r.id }, 409);
}

/** Change one dish in the cart. `mode: "add"` adds to the quantity; `"set"` replaces it (0 removes). */
async function changeItem(user: Shopper, input: { dish_id: string; quantity: number; mode: "add" | "set"; replace_cart?: boolean; added_by?: string }) {
  const dishId = input.dish_id.trim().toUpperCase();
  const addedBy = input.added_by ?? "";
  return tx(async (db) => {
    await db.query("INSERT INTO carts (user_id) VALUES ($1) ON CONFLICT DO NOTHING", [user.id]);
    const cart = await readCart(db, user.id, true);
    const [dish] = await db.query<Dish>("SELECT * FROM dishes WHERE id = $1", [dishId]);
    if (!dish) throw new TwiggyError("DISH_NOT_FOUND", `No dish with id ${dishId}. Use an id returned by search_restaurants or get_menu.`, {}, 404);

    const current = cart.rows.find((i) => i.id === dishId && i.added_by === addedBy)?.quantity ?? 0;
    const quantity = input.mode === "add" ? current + input.quantity : input.quantity;
    if (input.mode === "set" && !current) throw new TwiggyError("NOT_IN_CART", `${dish.name} is not in the cart.`, {}, 404);

    if (quantity > 0) {
      const [restaurant] = await db.query<Restaurant>(`SELECT ${RESTAURANT_COLUMNS} FROM restaurants WHERE id = $1`, [dish.restaurant_id]);
      assertOpen(restaurant);
      assertSafe(user, dish);
      if (quantity > MAX_QUANTITY) throw new TwiggyError("QUANTITY_LIMIT", `At most ${MAX_QUANTITY} of one dish per order.`);

      let others = cart.rows.filter((i) => !(i.id === dishId && i.added_by === addedBy));
      if (cart.rows.length && cart.restaurant!.id !== restaurant.id) {
        if (!input.replace_cart) {
          throw new TwiggyError("DIFFERENT_RESTAURANT", `The cart has items from ${cart.restaurant!.name}. One order is from one restaurant. Ask the user, then retry with replace_cart: true to empty it first.`, {}, 409);
        }
        await db.query("DELETE FROM cart_items WHERE user_id = $1", [user.id]);
        others = [];
      }
      const total = others.reduce((s, i) => s + i.price * i.quantity, 0) + dish.price * quantity;
      // Reducing a quantity is always allowed, even if the cart is still above the cap.
      if (user.hardCap && total > user.hardCap && quantity > current) {
        throw new TwiggyError("OVER_STATED_LIMIT", `That would make the cart ₹${total}, above the ₹${user.hardCap} limit set in this chat. Choose something cheaper, or raise the limit.`, { total }, 422);
      }
      await db.query("UPDATE carts SET restaurant_id = $2 WHERE user_id = $1", [user.id, restaurant.id]);
    }
    if (quantity <= 0) await db.query("DELETE FROM cart_items WHERE user_id = $1 AND dish_id = $2 AND added_by = $3", [user.id, dishId, addedBy]);
    else {
      await db.query(
        `INSERT INTO cart_items (user_id, dish_id, added_by, quantity) VALUES ($1,$2,$3,$4)
         ON CONFLICT (user_id, dish_id, added_by) DO UPDATE SET quantity = EXCLUDED.quantity`,
        [user.id, dishId, addedBy, quantity],
      );
    }
    const after = await readCart(db, user.id);
    return cartView(user, after.restaurant, after.rows);
  });
}

export const addToCart = (user: Shopper, i: { dish_id: string; quantity: number; replace_cart?: boolean; added_by?: string }) => changeItem(user, { ...i, mode: "add" });
export const setCartQuantity = (user: Shopper, i: { dish_id: string; quantity: number; added_by?: string }) => changeItem(user, { ...i, mode: "set" });

/** Empties the cart and ends any shared link to it. */
export async function clearCart(user: Shopper) {
  await tx(async (db) => {
    await readCart(db, user.id, true); // waits for an edit or order in progress
    await db.query("DELETE FROM cart_items WHERE user_id = $1", [user.id]);
    await db.query("UPDATE carts SET restaurant_id = NULL, share_code = NULL WHERE user_id = $1", [user.id]);
  });
}

// ---------- Preview and place ----------

/** Fingerprint of exactly what the user was shown. Any change makes the confirmation id useless. */
function hashCart(user: Shopper, cart: CartView) {
  const shown = [user.address, cart.restaurant?.restaurant_id, cart.total, cart.items.map((i) => [i.dish_id, i.quantity, i.unit_price])];
  return createHash("sha256").update(JSON.stringify(shown)).digest("hex");
}

/** Every rule an order must satisfy. Runs at preview AND again at placement, because things change in between. */
function assertOrderable(user: Shopper, restaurant: Restaurant | null, rows: CartRow[]) {
  if (!restaurant || !rows.length) throw new TwiggyError("CART_EMPTY", "The cart is empty. Add a dish first.");
  assertOpen(restaurant);
  if (restaurant.city !== user.city) throw new TwiggyError("OUT_OF_AREA", `${restaurant.name} is in ${restaurant.city} and cannot deliver to ${user.city}.`, {}, 422);
  rows.forEach((d) => assertSafe(user, d));
}

async function issueConfirmation(db: Tx, userId: string, cartHash: string, stage: 1 | 2) {
  const id = `cnf_${randomBytes(18).toString("base64url")}`;
  const [row] = await db.query<{ expires_at: Date }>(
    "INSERT INTO confirmations (id, user_id, cart_hash, stage, expires_at) VALUES ($1,$2,$3,$4, now() + make_interval(mins => $5)) RETURNING expires_at",
    [id, userId, cartHash, stage, CONFIRMATION_MINUTES],
  );
  return { confirmation_id: id, expires_at: row.expires_at.toISOString() };
}

export async function previewOrder(user: Shopper) {
  const { restaurant, rows } = await readCart({ query }, user.id);
  assertOrderable(user, restaurant, rows);
  const cart = cartView(user, restaurant, rows);
  if (user.hardCap && cart.total > user.hardCap) {
    throw new TwiggyError("OVER_STATED_LIMIT", `The cart is ₹${cart.total}, above the ₹${user.hardCap} limit the user gave. Reduce it or ask the user to raise the limit.`, {}, 422);
  }
  const warnings: string[] = [];
  if (cart.total > HIGH_VALUE_LIMIT) warnings.push(`This order is above ₹${HIGH_VALUE_LIMIT}. It needs a second confirmation.`);
  if (user.budget && cart.total > user.budget) warnings.push(`This is ₹${cart.total - user.budget} over the ₹${user.budget} budget. It needs a second confirmation.`);
  const unknown = unverifiableAllergens(user.allergens);
  if (unknown.length) warnings.push(`Restaurants do not label ${unknown.join(", ")}. Only dish names could be checked.`);

  return {
    ...(await issueConfirmation({ query }, user.id, hashCart(user, cart), 1)),
    ...cart,
    delivery_address: user.address,
    requires_second_confirmation: needsSecondConfirmation(cart.total, user.budget),
    warnings,
    next_step: "Show this to the user and ask them to confirm. Call place_order only after they say yes.",
  };
}

type PlaceResult = { kind: "placed"; orderId: string } | { kind: "ask_again"; confirmation_id: string; expires_at: string; total: number };

export async function placeOrder(user: Shopper, confirmationId: string) {
  const result = await tx(async (db): Promise<PlaceResult> => {
    // Locking the cart serialises this user's edits and orders.
    const { restaurant, rows } = await readCart(db, user.id, true);
    const [conf] = await db.query<{ cart_hash: string; stage: number; used_at: Date | null; expired: boolean }>(
      "SELECT cart_hash, stage, used_at, expires_at <= now() AS expired FROM confirmations WHERE id = $1 AND user_id = $2 FOR UPDATE",
      [confirmationId, user.id],
    );
    if (!conf) throw new TwiggyError("CONFIRMATION_INVALID", "This confirmation id is not valid. Call preview_order and show the preview to the user first.", {}, 422);
    if (conf.used_at) throw new TwiggyError("CONFIRMATION_USED", "This confirmation id was already used. Check track_order before ordering again.", {}, 409);
    if (conf.expired) throw new TwiggyError("CONFIRMATION_EXPIRED", "This confirmation id has expired. Call preview_order again.", {}, 410);

    assertOrderable(user, restaurant, rows);
    const cart = cartView(user, restaurant, rows);
    if (hashCart(user, cart) !== conf.cart_hash) {
      throw new TwiggyError("CART_CHANGED", "The cart or address changed after the preview. Call preview_order again and ask the user to confirm the new total.", {}, 409);
    }
    await db.query("UPDATE confirmations SET used_at = now() WHERE id = $1", [confirmationId]);

    if (needsSecondConfirmation(cart.total, user.budget) && conf.stage === 1) {
      return { kind: "ask_again", total: cart.total, ...(await issueConfirmation(db, user.id, conf.cart_hash, 2)) };
    }

    const orderId = `ORD-${randomBytes(5).toString("hex").toUpperCase()}`;
    await db.query(
      "INSERT INTO orders (id, user_id, restaurant_id, confirmation_id, total, address, eta_minutes) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [orderId, user.id, restaurant!.id, confirmationId, cart.total, user.address, cart.eta_minutes],
    );
    await db.query(
      `INSERT INTO order_items (order_id, dish_id, name, unit_price, quantity)
       SELECT $1, d.id, d.name, d.price, sum(c.quantity) FROM cart_items c JOIN dishes d ON d.id = c.dish_id
       WHERE c.user_id = $2 GROUP BY d.id, d.name, d.price`,
      [orderId, user.id],
    );
    await db.query("DELETE FROM cart_items WHERE user_id = $1", [user.id]);
    await db.query("UPDATE carts SET restaurant_id = NULL, share_code = NULL WHERE user_id = $1", [user.id]);
    return { kind: "placed", orderId };
  });

  if (result.kind === "ask_again") {
    const why = result.total > HIGH_VALUE_LIMIT ? `above ₹${HIGH_VALUE_LIMIT}` : `over the user's ₹${user.budget} budget`;
    throw new TwiggyError(
      "CONFIRM_AGAIN",
      `NOT placed yet. The total of ₹${result.total} is ${why}. Ask the user a second time, stating the total. If they agree, call place_order with the new confirmation_id.`,
      { confirmation_id: result.confirmation_id, expires_at: result.expires_at, total: result.total },
      409,
    );
  }
  return trackOrder(user, result.orderId);
}

// ---------- Orders ----------

type OrderRow = { id: string; restaurant_id: string; restaurant_name: string; total: number; address: string; eta_minutes: number; placed_at: Date; cancelled_at: Date | null; items: { dish_id: string; name: string; unit_price: number; quantity: number }[] };

function orderView(o: OrderRow) {
  const speed = simSpeed();
  const status = orderStatus(o.placed_at, o.cancelled_at, new Date(), speed);
  return {
    order_id: o.id, status, restaurant_id: o.restaurant_id, restaurant_name: o.restaurant_name, items: o.items, total: o.total,
    delivery_address: o.address, eta_minutes: o.eta_minutes, placed_at: o.placed_at.toISOString(), can_cancel: canCancel(status),
    timeline: orderTimeline(o.placed_at, speed)
      .filter((s) => s.at <= (o.cancelled_at ?? new Date()))
      .map((s) => ({ status: s.status as OrderStatus, at: s.at.toISOString() }))
      .concat(o.cancelled_at ? [{ status: "CANCELLED", at: o.cancelled_at.toISOString() }] : []),
  };
}
export type OrderView = ReturnType<typeof orderView>;

async function readOrders(db: Tx, userId: string, orderId: string | null, limit: number) {
  return db.query<OrderRow>(
    `SELECT o.id, o.restaurant_id, r.name AS restaurant_name, o.total, o.address, o.eta_minutes, o.placed_at, o.cancelled_at,
       (SELECT jsonb_agg(jsonb_build_object('dish_id', i.dish_id, 'name', i.name, 'unit_price', i.unit_price, 'quantity', i.quantity) ORDER BY i.dish_id)
        FROM order_items i WHERE i.order_id = o.id) AS items
     FROM orders o JOIN restaurants r ON r.id = o.restaurant_id
     WHERE o.user_id = $1 AND ($2::text IS NULL OR o.id = $2) ORDER BY o.placed_at DESC LIMIT $3`,
    [userId, orderId, limit],
  );
}

/** With no id, returns the latest order. Another user's order looks exactly like a missing one. */
export async function trackOrder(user: Shopper, orderId?: string): Promise<OrderView> {
  const [order] = await readOrders({ query }, user.id, orderId?.trim().toUpperCase() ?? null, 1);
  if (!order) throw new TwiggyError("ORDER_NOT_FOUND", orderId ? `You have no order ${orderId}.` : "You have no orders yet.", {}, 404);
  return orderView(order);
}

export const listOrders = async (user: Shopper, limit = 10) => (await readOrders({ query }, user.id, null, limit)).map(orderView);

export async function cancelOrder(user: Shopper, orderId: string): Promise<OrderView> {
  await tx(async (db) => {
    const [o] = await db.query<{ id: string; placed_at: Date; cancelled_at: Date | null }>(
      "SELECT id, placed_at, cancelled_at FROM orders WHERE id = $1 AND user_id = $2 FOR UPDATE", [orderId.trim().toUpperCase(), user.id]);
    if (!o) throw new TwiggyError("ORDER_NOT_FOUND", `You have no order ${orderId}.`, {}, 404);
    const status = orderStatus(o.placed_at, o.cancelled_at, new Date(), simSpeed());
    if (!canCancel(status)) throw new TwiggyError("CANNOT_CANCEL", `Order ${o.id} is ${status} and can no longer be cancelled.`, { status }, 409);
    await db.query("UPDATE orders SET cancelled_at = now() WHERE id = $1", [o.id]);
  });
  return trackOrder(user, orderId);
}

/** What this user orders most, checked against their CURRENT diet and allergens. */
export async function usualDishes(user: Shopper) {
  const rows = await query<Dish & { times: number; restaurant_name: string; is_open: boolean }>(
    `SELECT d.*, r.name AS restaurant_name, r.is_open, u.times FROM (
       SELECT i.dish_id, count(*)::int AS times, max(o.placed_at) AS last FROM order_items i JOIN orders o ON o.id = i.order_id
       WHERE o.user_id = $1 AND o.cancelled_at IS NULL GROUP BY i.dish_id) u
     JOIN dishes d ON d.id = u.dish_id JOIN restaurants r ON r.id = d.restaurant_id
     ORDER BY u.times DESC, u.last DESC LIMIT 5`,
    [user.id],
  );
  return rows.filter((d) => !safetyViolation(user, d)).map((d) => ({
    dish_id: d.id, name: d.name, price: d.price, times_ordered: d.times, restaurant_id: d.restaurant_id, restaurant_name: d.restaurant_name, is_open: d.is_open,
  }));
}

// ---------- Group orders ----------

/** Creates (or returns) a link friends can use to add dishes from the cart's restaurant. */
export async function shareCart(user: Shopper) {
  const cart = await viewCart(user);
  if (!cart.restaurant) throw new TwiggyError("CART_EMPTY", "Add one dish first, so friends know which restaurant to order from.");
  const [row] = await query<{ share_code: string }>(
    `UPDATE carts SET share_code = CASE WHEN share_expires_at > now() THEN COALESCE(share_code, $2) ELSE $2 END,
       share_expires_at = now() + interval '3 hours' WHERE user_id = $1 RETURNING share_code`,
    [user.id, randomBytes(12).toString("base64url")],
  );
  return row.share_code;
}

/** The cart owner behind a share link. The owner's diet and allergens apply to everything in the cart. */
export async function cartOwner(code: string): Promise<User> {
  const [owner] = await query<User>(
    `SELECT u.id, u.email, u.name, u.diet, u.allergens, u.city, u.address, u.lat, u.lng, u.budget
     FROM carts c JOIN users u ON u.id = c.user_id WHERE c.share_code = $1 AND c.share_expires_at > now()`, [code]);
  if (!owner) throw new TwiggyError("GROUP_NOT_FOUND", "This group order has ended or the link is wrong.", {}, 404);
  return owner;
}
