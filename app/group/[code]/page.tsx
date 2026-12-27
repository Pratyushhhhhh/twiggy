"use client";
import { use, useCallback, useEffect, useState } from "react";
import { api, rupees } from "@/components/api";
import { DishArt, Thali } from "@/components/DishArt";

type Group = {
  host: string; restaurant: string; total: number;
  items: { dish_id: string; name: string; quantity: number; line_total: number; added_by: string | null }[];
  dishes: { dish_id: string; name: string; price: number; veg_type: string; spice_level: number; rating: number }[];
};

export default function GroupPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const [group, setGroup] = useState<Group>();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const load = useCallback(() => void api<Group>(`/api/group/${code}`).then(setGroup, (e) => setError(e.message)), [code]);
  useEffect(() => {
    load();
    const timer = setInterval(load, 8000);
    return () => clearInterval(timer);
  }, [load]);

  function add(dish_id: string) {
    if (!name.trim()) return setError("Enter your name first, so everyone knows whose dish it is.");
    setError("");
    api<Group>(`/api/group/${code}`, "POST", { name, dish_id }).then(setGroup, (e) => setError(e.message));
  }

  return (
    <main className="group">
      <header>
        <div>
          <p className="logo">twiggy</p>
          <h1>{group ? `${group.host} is ordering from ${group.restaurant}` : "Group order"}</h1>
          {group && <p>Add what you want. {group.host} checks the cart and places the order. Every dish here is safe for {group.host}’s diet and allergies.</p>}
          {!group && !error && <p aria-busy="true">Loading the menu…</p>}
        </div>
        <Thali />
      </header>
      {group && (
        <div className="group-body">
          <section>
            <label>Your name<input value={name} maxLength={20} autoComplete="given-name" onChange={(e) => setName(e.target.value)} /></label>
            {error && <p className="error" role="alert">{error}</p>}
            <ul className="menu">
              {group.dishes.map((d) => (
                <li key={d.dish_id}>
                  <DishArt name={d.name} size={72} />
                  <div><b>{d.name}</b><small>Spice {d.spice_level} of 5 · rated {d.rating}</small><span>{rupees(d.price)}</span></div>
                  <button className="secondary" aria-label={`Add ${d.name}`} onClick={() => add(d.dish_id)}>Add</button>
                </li>
              ))}
            </ul>
          </section>
          <section className="shared" aria-live="polite">
            <h2>In the cart</h2>
            <ul className="items">{group.items.map((i) => <li key={`${i.dish_id}${i.added_by}`}><DishArt name={i.name} size={44} /><div><p>{i.quantity} × {i.name}</p><small>for {i.added_by ?? group.host}</small></div><b>{rupees(i.line_total)}</b></li>)}</ul>
            <p className="total"><span>Total so far</span><b>{rupees(group.total)}</b></p>
          </section>
        </div>
      )}
      {!group && error && <p className="error" role="alert">{error}</p>}
    </main>
  );
}
