import type { User } from "@/lib/auth";
import type { CartView, OrderView } from "@/lib/commerce";

export type Me = User;
export type Cart = CartView;
export type Order = OrderView;

/** JSON fetch that throws the server's own message on failure. */
export async function api<T>(url: string, method = "GET", data?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: data ? { "content-type": "application/json" } : undefined, body: data ? JSON.stringify(data) : undefined });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error?.message ?? "Could not reach Twiggy. Please try again.");
  return json as T;
}

/** Reads a Server-Sent Events response from a POST request. */
export async function* readEvents(res: Response) {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += value;
    const parts = buffer.split("\n\n");
    buffer = parts.pop()!;
    for (const part of parts) if (part.startsWith("data: ")) yield JSON.parse(part.slice(6));
  }
}

export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
