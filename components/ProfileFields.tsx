import { CITIES, KNOWN_ALLERGENS } from "@/lib/domain";
import { useState } from "react";
import type { Me } from "./api";

const LABELS: Record<string, string> = { veg: "Vegetarian", jain: "Jain", eggetarian: "Eggetarian", nonveg: "Non-vegetarian", tree_nut: "Tree nuts", peanut: "Peanuts", soy: "Soy", dairy: "Dairy", gluten: "Gluten", egg: "Egg", shellfish: "Shellfish" };

/** Reads the fields below from their form, in the shape the API expects. */
export function readProfile(form: HTMLFormElement) {
  const f = new FormData(form);
  const other = String(f.get("other_allergens") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return {
    name: f.get("name"), diet: f.get("diet"), allergens: [...f.getAll("allergens"), ...other], city: f.get("city"), area: f.get("area"),
    address: f.get("address"), budget: f.get("budget") ? Number(f.get("budget")) : null,
  };
}

export function ProfileFields({ me }: { me?: Me }) {
  const [city, setCity] = useState(me?.city ?? "Bengaluru");
  const known = KNOWN_ALLERGENS as readonly string[];
  const area = CITIES[city].find((a) => a.lat === me?.lat && a.lng === me?.lng)?.area;
  return (
    <>
      <label>Name<input name="name" required maxLength={60} defaultValue={me?.name} autoComplete="name" /></label>
      <fieldset>
        <legend>Diet</legend>
        <div className="choices">
          {["veg", "jain", "eggetarian", "nonveg"].map((d) => (
            <label key={d} className="choice"><input type="radio" name="diet" value={d} defaultChecked={(me?.diet ?? "veg") === d} />{LABELS[d]}</label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Allergies (Genie will never add these)</legend>
        <div className="choices">
          {known.map((a) => (
            <label key={a} className="choice"><input type="checkbox" name="allergens" value={a} defaultChecked={me?.allergens.includes(a)} />{LABELS[a]}</label>
          ))}
        </div>
        <input name="other_allergens" aria-label="Other allergies, separated by commas" placeholder="Other, separated by commas" defaultValue={me?.allergens.filter((a) => !known.includes(a)).join(", ")} />
      </fieldset>
      <div className="row">
        <label>City<select name="city" value={city} onChange={(e) => setCity(e.target.value)}>{Object.keys(CITIES).map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Area<select name="area" key={city} defaultValue={area}>{CITIES[city].map((a) => <option key={a.area}>{a.area}</option>)}</select></label>
      </div>
      <label>Address<input name="address" required minLength={3} maxLength={200} defaultValue={me?.address} placeholder="Flat, building, street" autoComplete="street-address" /></label>
      <label>Usual budget per order, in rupees (optional)<input name="budget" type="number" min={1} max={100000} inputMode="numeric" defaultValue={me?.budget ?? ""} placeholder="500" /></label>
    </>
  );
}
