"use client";
import type { Me } from "./api";
import { DishArt, Thali } from "./DishArt";

function ideas(hasOrders: boolean): [text: string, dish: string][] {
  const hour = Number(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata", hour: "numeric", hourCycle: "h23" }));
  const byTime: [string, string][] =
    hour < 11 ? [["Idli or dosa for breakfast", "Idli Sambar"], ["Kuch halka nashta chahiye", "Rava Upma"]]
    : hour < 16 ? [["A light lunch under 300", "Millet Khichdi"], ["Jaldi se thali mangwa do", "Veg Thali"]]
    : hour < 19 ? [["An evening chaat snack", "Bhel Puri"], ["Kuch chatpata khana hai", "Pani Puri"]]
    : [["Something spicy for dinner", "Chilli Paneer"], ["Dinner under 350 without dairy", "Veg Dum Biryani"]];
  return [...(hasOrders ? [["Order my usual", "Paneer Butter Masala"] as [string, string]] : []), ...byTime, ["A dessert under 150", "Gulab Jamun"]];
}

export function Welcome({ me, hasOrders, onAsk }: { me: Me; hasOrders: boolean; onAsk: (text: string) => void }) {
  const avoids = me.allergens.map((a) => a.replace(/_/g, " ")).join(", ");
  const diet = { veg: "vegetarian", jain: "Jain", eggetarian: "eggetarian", nonveg: "" }[me.diet];
  return (
    <div className="welcome">
      <Thali />
      <div>
        <h1>What are you hungry for{me.name === "Guest" ? "" : `, ${me.name.split(" ")[0]}`}?</h1>
        <p>{diet || avoids ? `Only ${diet ? `${diet} ` : ""}dishes${avoids ? `, never ${avoids}` : ""}. ` : ""}Delivered to {me.address}.</p>
        <ul className="ideas">
          {ideas(hasOrders).map(([text, dish]) => <li key={text}><button onClick={() => onAsk(text)}><DishArt name={dish} size={48} />{text}</button></li>)}
        </ul>
      </div>
    </div>
  );
}
