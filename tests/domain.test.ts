import { describe, expect, it } from "vitest";
import { canCancel, needsSecondConfirmation, normalizeAllergens, normalizeCity, normalizeDiet, orderStatus, safetyViolation, travelMinutes, type DishFacts } from "@/lib/domain";

const dish = (d: Partial<DishFacts>): DishFacts => ({ name: "Thing", veg_type: "veg", jain_friendly: false, allergens: [], ...d });

describe("diet", () => {
  it.each([
    ["veg", dish({ veg_type: "egg" }), false],
    ["veg", dish({}), true],
    ["jain", dish({}), false],
    ["jain", dish({ jain_friendly: true }), true],
    ["jain", dish({ veg_type: "egg", jain_friendly: true }), false],
    ["eggetarian", dish({ veg_type: "egg" }), true],
    ["eggetarian", dish({ veg_type: "nonveg" }), false],
    ["nonveg", dish({ veg_type: "nonveg" }), true],
  ] as const)("%s", (diet, d, ok) => expect(safetyViolation({ diet, allergens: [] }, d) === null).toBe(ok));
  it("understands spellings", () => {
    expect(normalizeDiet("Vegetarian")).toBe("veg");
    expect(normalizeDiet("non-veg")).toBe("nonveg");
    expect(normalizeDiet("carnivore")).toBeNull();
  });
});

describe("allergens", () => {
  it("normalises everyday words and keeps unknown ones", () => {
    expect(normalizeAllergens(["Peanuts"])).toEqual(["peanut"]);
    expect(normalizeAllergens(["nuts"]).sort()).toEqual(["peanut", "tree_nut"]);
    expect(normalizeAllergens(["Milk", "tree-nuts", "kiwi"])).toEqual(["dairy", "tree_nut", "kiwi"]);
  });
  it("blocks by label, and by name when the label is missing", () => {
    expect(safetyViolation({ diet: "nonveg", allergens: ["soy"] }, dish({ allergens: ["soy"] }))?.type).toBe("allergen");
    expect(safetyViolation({ diet: "nonveg", allergens: ["shellfish"] }, dish({ name: "Prawn Curry" }))?.type).toBe("allergen");
    expect(safetyViolation({ diet: "nonveg", allergens: ["fish"] }, dish({ name: "Fish Fry" }))?.type).toBe("allergen");
  });
});

it("asks twice above 2000 or above budget", () => {
  expect(needsSecondConfirmation(2000, null)).toBe(false);
  expect(needsSecondConfirmation(2001, null)).toBe(true);
  expect(needsSecondConfirmation(501, 500)).toBe(true);
});

it("travel time grows with distance", () => {
  const home = { lat: 12.97, lng: 77.59 };
  expect(travelMinutes(home, home)).toBe(0);
  expect(travelMinutes({ lat: 13.06, lng: 77.59 }, home)).toBe(26); // 10 km
});

it("cities accept old names", () => expect(normalizeCity("bangalore")).toBe("Bengaluru"));

it("order lifecycle runs in order and allows cancelling early only", () => {
  const t0 = new Date("2026-01-01T00:00:00Z");
  const at = (s: number) => orderStatus(t0, null, new Date(t0.getTime() + s * 1000));
  expect([0, 20, 90, 180, 300].map(at)).toEqual(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]);
  expect(orderStatus(t0, t0)).toBe("CANCELLED");
  expect(canCancel("ACCEPTED")).toBe(true);
  expect(canCancel("PREPARING")).toBe(false);
});
