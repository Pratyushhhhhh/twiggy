"use client";
import { rupees, type Cart } from "./api";
import { DishArt } from "./DishArt";
import { Icon } from "./Icon";

export type Tool = { id: string; name: string; args: unknown; ok?: boolean; note?: string };
export type Preview = { items: Cart["items"]; total: number; eta_minutes: number; delivery_address: string; warnings: string[]; restaurant: { name: string } };
export type Option = { dish_id: string; name: string; price: number; rating: number; eta_minutes: number; veg_type: string; restaurant: string };
export type Entry = { role: "user" | "assistant" | "status"; text: string; tools?: Tool[]; preview?: Preview; options?: Option[]; confirmAgain?: number };

const LABELS: Record<string, [doing: string, done: string]> = {
  get_profile: ["Checking your profile", "Checked your profile"], search_restaurants: ["Searching restaurants", "Searched restaurants"], get_menu: ["Reading the menu", "Read the menu"],
  add_to_cart: ["Adding to your cart", "Added to your cart"], update_cart_item: ["Updating your cart", "Updated your cart"], view_cart: ["Checking your cart", "Checked your cart"],
  preview_order: ["Preparing your bill", "Prepared your bill"], place_order: ["Placing your order", "Placed your order"], track_order: ["Checking your order", "Checked your order"],
  cancel_order: ["Cancelling your order", "Cancelled your order"], get_usual: ["Remembering your usual", "Looked up your usual"],
};

/** One short line for the trace: what came back, in words. */
/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
export function describe(name: string, ok: boolean, r: any): string {
  if (!ok) return r.error?.message ?? "Something went wrong";
  if (name === "search_restaurants") {
    const hidden = r.excluded_for_safety.allergen + r.excluded_for_safety.diet;
    return `${r.total_matches} dishes fit${hidden ? `, ${hidden} hidden for your diet or allergies` : ""}`;
  }
  if (name === "get_menu") return r.restaurant.name;
  return r.total === undefined ? "" : rupees(r.total);
}

function Trace({ tools }: { tools: Tool[] }) {
  return (
    <ul className="trace" aria-label="What Genie did">
      {tools.map((t) => {
        const [doing, done] = LABELS[t.name] ?? [t.name, t.name];
        const state = t.ok === undefined ? "running" : t.ok ? "ok" : "stopped";
        return (
          <li key={t.id} className={state}>
            <span className="dot">{state !== "running" && <Icon name={t.ok ? "check" : "alert"} size={13} />}</span>
            <details>
              <summary>{state === "running" ? `${doing}…` : t.ok ? done : "Stopped by a safety rule"}{t.note && <span> · {t.note}</span>}</summary>
              <code>{t.name} {JSON.stringify(t.args)}</code>
            </details>
          </li>
        );
      })}
    </ul>
  );
}

function Bill({ preview, onYes }: { preview: Preview; onYes?: () => void }) {
  return (
    <section className="bill" aria-label="Order preview">
      <header><h3>{preview.restaurant.name}</h3><span><Icon name="clock" size={16} /> {preview.eta_minutes} min</span></header>
      <ul>
        {preview.items.map((i) => (
          <li key={`${i.dish_id}${i.added_by}`}><DishArt name={i.name} size={52} /><span>{i.quantity} × {i.name}{i.added_by && <small> for {i.added_by}</small>}</span><b>{rupees(i.line_total)}</b></li>
        ))}
      </ul>
      <p className="total"><span>To pay<small>Delivery is free</small></span><b>{rupees(preview.total)}</b></p>
      <p className="address"><Icon name="pin" size={18} /> {preview.delivery_address}</p>
      {preview.warnings.map((w) => <p key={w} className="warn"><Icon name="alert" size={18} /> {w}</p>)}
      {onYes && <button className="primary big" onClick={onYes}>Yes, place the order</button>}
    </section>
  );
}

type Props = { entry: Entry; thinking: boolean; live: boolean; onAsk: (text: string) => void };

export function Message({ entry: e, thinking, live, onAsk }: Props) {
  const inBill = new Set(e.preview?.items.map((i) => i.dish_id));
  const options = e.options?.filter((o) => !inBill.has(o.dish_id)).slice(0, 6) ?? [];
  return (
    <article className={e.role}>
      {e.tools && e.tools.length > 0 && <Trace tools={e.tools} />}
      {e.text && <p>{e.text}</p>}
      {thinking && !e.text && !e.tools?.some((t) => t.ok === undefined) && <p className="thinking"><i /><i /><i /><span>Genie is thinking</span></p>}
      {e.preview && <Bill preview={e.preview} onYes={live ? () => onAsk("Yes, place the order") : undefined} />}
      {live && e.confirmAgain && !e.preview && <button className="primary big" onClick={() => onAsk("Yes, place the order")}>Yes, order for {rupees(e.confirmAgain)}</button>}
      {live && options.length > 0 && (
        <section className="options" aria-label={e.preview ? "Other dishes that fit" : "Dishes that fit"}>
          <h3>{e.preview ? "Or pick another" : "Pick one"}</h3>
          <ul>
            {options.map((o) => (
              <li key={o.dish_id}>
                <button onClick={() => onAsk(`I'll have the ${o.name} from ${o.restaurant} instead`.replace(e.preview ? "" : " instead", ""))}>
                  <DishArt name={o.name} size={84} />
                  <b>{o.name}</b><small>{o.restaurant}</small>
                  <span>{rupees(o.price)} · {o.eta_minutes} min</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
