/**
 * Pure business rules: diet, allergens, delivery time, order lifecycle.
 * No database and no LLM in here, so every rule can be unit tested.
 */

export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];

export const KNOWN_ALLERGENS = ["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"] as const;

export type Profile = { diet: Diet; allergens: string[] };
export type DishFacts = {
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  allergens: string[];
};

// ---------- Cities ----------

/** Delivery areas. The first one in each city is the default address. */
export const CITIES: Record<string, { area: string; lat: number; lng: number }[]> = {
  Bengaluru: [
    { area: "MG Road", lat: 12.9716, lng: 77.5946 },
    { area: "Koramangala", lat: 12.9352, lng: 77.6245 },
    { area: "Malleshwaram", lat: 13.0055, lng: 77.5692 },
  ],
  Mumbai: [
    { area: "Bandra Kurla Complex", lat: 19.0662, lng: 72.8693 },
    { area: "Andheri East", lat: 19.1155, lng: 72.8727 },
    { area: "Dadar", lat: 19.0186, lng: 72.8438 },
  ],
  Delhi: [
    { area: "Connaught Place", lat: 28.6315, lng: 77.2167 },
    { area: "Karol Bagh", lat: 28.6519, lng: 77.1909 },
    { area: "Lajpat Nagar", lat: 28.5677, lng: 77.2433 },
  ],
  Hyderabad: [
    { area: "Abids", lat: 17.3924, lng: 78.4755 },
    { area: "Banjara Hills", lat: 17.4156, lng: 78.4347 },
    { area: "Secunderabad", lat: 17.4399, lng: 78.4983 },
  ],
  Chennai: [
    { area: "Egmore", lat: 13.0732, lng: 80.2609 },
    { area: "T Nagar", lat: 13.0418, lng: 80.2341 },
    { area: "Mylapore", lat: 13.0339, lng: 80.2707 },
  ],
  Pune: [
    { area: "Shivajinagar", lat: 18.5308, lng: 73.8475 },
    { area: "Koregaon Park", lat: 18.5362, lng: 73.894 },
    { area: "Swargate", lat: 18.5018, lng: 73.8636 },
  ],
};

const CITY_ALIASES: Record<string, string> = { bangalore: "Bengaluru", bombay: "Mumbai", "new delhi": "Delhi", madras: "Chennai" };

export function normalizeCity(input: string): string | null {
  const key = input.trim().toLowerCase();
  return CITY_ALIASES[key] ?? Object.keys(CITIES).find((c) => c.toLowerCase() === key) ?? null;
}

// ---------- Diet and allergens ----------

export function normalizeDiet(input: string): Diet | null {
  const key = input.toLowerCase().replace(/[^a-z]/g, "");
  if (key === "vegetarian") return "veg";
  if (key === "nonvegetarian") return "nonveg";
  return DIETS.find((d) => d === key) ?? null;
}

/** Everyday words mapped to the dataset's allergen labels. */
export const ALLERGEN_WORDS: Record<string, string[]> = {
  peanut: ["peanut"], groundnut: ["peanut"], moongfali: ["peanut"],
  nut: ["peanut", "tree_nut"],
  "tree nut": ["tree_nut"], cashew: ["tree_nut"], almond: ["tree_nut"], walnut: ["tree_nut"], pistachio: ["tree_nut"],
  dairy: ["dairy"], milk: ["dairy"], lactose: ["dairy"], paneer: ["dairy"], cheese: ["dairy"], ghee: ["dairy"], butter: ["dairy"],
  gluten: ["gluten"], wheat: ["gluten"], maida: ["gluten"],
  soy: ["soy"], soya: ["soy"], soybean: ["soy"],
  egg: ["egg"], anda: ["egg"],
  shellfish: ["shellfish"], prawn: ["shellfish"], shrimp: ["shellfish"], crab: ["shellfish"], lobster: ["shellfish"],
  fish: ["fish"], sesame: ["sesame"], mustard: ["mustard"],
};

/** "Peanuts" -> ["peanut"], "nuts" -> ["peanut","tree_nut"]. Unknown words are kept, never dropped. */
export function normalizeAllergens(input: string[]): string[] {
  const out = new Set<string>();
  for (const raw of input) {
    const word = raw.trim().toLowerCase().replace(/[_-]+/g, " ");
    if (!word || word === "none") continue;
    const mapped = ALLERGEN_WORDS[word] ?? ALLERGEN_WORDS[word.replace(/s$/, "")];
    if (mapped) mapped.forEach((a) => out.add(a));
    else out.add(word.replace(/ /g, "_"));
  }
  return [...out];
}

/** Dish labels plus allergens implied by the dish name, in case a label is missing. */
function allergensOf(dish: DishFacts): Set<string> {
  const found = new Set(dish.allergens);
  const name = dish.name.toLowerCase();
  for (const [word, labels] of Object.entries(ALLERGEN_WORDS)) {
    if (word !== "nut" && new RegExp(`\\b${word}s?\\b`).test(name)) labels.forEach((l) => found.add(l));
  }
  return found;
}

export type Violation = { type: "allergen" | "diet"; reason: string };

/** THE safety check. Returns why this person must not get this dish, or null if it is fine. */
export function safetyViolation(profile: Profile, dish: DishFacts): Violation | null {
  const contains = allergensOf(dish);
  const nameWords = dish.name.toLowerCase();
  const hits = profile.allergens.filter((a) => contains.has(a) || nameWords.includes(a.replace(/_/g, " ")));
  if (hits.length) return { type: "allergen", reason: `${dish.name} contains ${hits.join(", ")}, which is in the user's allergen list.` };

  const dietOk =
    profile.diet === "nonveg" ||
    (profile.diet === "eggetarian" && dish.veg_type !== "nonveg") ||
    (profile.diet === "veg" && dish.veg_type === "veg") ||
    (profile.diet === "jain" && dish.veg_type === "veg" && dish.jain_friendly);
  if (dietOk) return null;
  const kind = dish.veg_type === "veg" ? "not Jain-friendly" : dish.veg_type === "egg" ? "made with egg" : "non-vegetarian";
  return { type: "diet", reason: `${dish.name} is ${kind}, but the user's diet is ${profile.diet}.` };
}

/** Allergens the dataset has no label for. We can only match these by dish name, so we say so. */
export function unverifiableAllergens(allergens: string[]): string[] {
  return allergens.filter((a) => !(KNOWN_ALLERGENS as readonly string[]).includes(a));
}

// ---------- Money ----------

/** Orders above this always need a second, separate confirmation. */
export const HIGH_VALUE_LIMIT = 2000;

export function needsSecondConfirmation(total: number, budget: number | null): boolean {
  return total > HIGH_VALUE_LIMIT || (budget !== null && total > budget);
}

// ---------- Delivery time ----------

const MINUTES_PER_KM = 2.5; // about 24 km/h, a scooter in city traffic

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function travelMinutes(from: { lat: number; lng: number }, to: { lat: number; lng: number }): number {
  return Math.ceil(distanceKm(from, to) * MINUTES_PER_KM);
}

// ---------- Order lifecycle simulator ----------

export const LIFECYCLE = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
export type OrderStatus = (typeof LIFECYCLE)[number] | "CANCELLED";

/** Seconds after placing at which each stage begins (at speed 1). */
const STAGE_STARTS = [0, 20, 90, 180, 300];

/**
 * Status is a function of time, not a background job: serverless hosts have no
 * long-running worker, and this can never get stuck or skip a stage.
 */
export function orderTimeline(placedAt: Date, speed = 1): { status: OrderStatus; at: Date }[] {
  return LIFECYCLE.map((status, i) => ({ status, at: new Date(placedAt.getTime() + (STAGE_STARTS[i] * 1000) / speed) }));
}

export function orderStatus(placedAt: Date, cancelledAt: Date | null, now = new Date(), speed = 1): OrderStatus {
  if (cancelledAt) return "CANCELLED";
  const reached = orderTimeline(placedAt, speed).filter((s) => s.at <= now);
  return reached.at(-1)?.status ?? "PLACED";
}

/** Once the kitchen starts cooking, it is too late to cancel. */
export const canCancel = (s: OrderStatus) => s === "PLACED" || s === "ACCEPTED";
