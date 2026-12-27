"use client";
import { use, useCallback, useEffect, useState } from "react";
import { api, rupees } from "@/components/api";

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
      <p className="logo">twiggy</p>
      {error && <p className="error" role="alert">{error}</p>}
      {group && (
        <>
          <h1>Order with {group.host} from {group.restaurant}</h1>
          <p>Add what you want. {group.host} reviews the cart and places the order. Only dishes that are safe for {group.host}’s diet and allergies are listed.</p>
          <label>Your name<input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} /></label>
          <section className="card">
            <h2>In the cart · {rupees(group.total)}</h2>
            <ul className="items">{group.items.map((i) => <li key={`${i.dish_id}${i.added_by}`}><span>{i.quantity} × {i.name} <small>for {i.added_by ?? group.host}</small></span><b>{rupees(i.line_total)}</b></li>)}</ul>
          </section>
          <ul className="items">
            {group.dishes.map((d) => (
              <li key={d.dish_id}><span><span className={`mark ${d.veg_type}`} role="img" aria-label={d.veg_type} />{d.name} <small>{rupees(d.price)} · spice {d.spice_level}/5</small></span><button className="secondary" onClick={() => add(d.dish_id)}>Add</button></li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
