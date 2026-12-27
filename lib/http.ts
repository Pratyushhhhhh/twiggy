import { z } from "zod";
import { TwiggyError } from "./errors";

/** Wraps a route handler: JSON in, JSON out, and one place that decides what an error may reveal. */
export function route<C = unknown>(handler: (req: Request, ctx: C) => Promise<unknown>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      const result = await handler(req, ctx);
      return result instanceof Response ? result : Response.json(result ?? { ok: true });
    } catch (e) {
      if (e instanceof TwiggyError) return Response.json({ error: { code: e.code, message: e.message, ...e.details } }, { status: e.status });
      if (e instanceof z.ZodError) return Response.json({ error: { code: "BAD_REQUEST", message: z.prettifyError(e) } }, { status: 400 });
      console.error(e);
      return Response.json({ error: { code: "INTERNAL", message: "Something went wrong. Please try again." } }, { status: 500 });
    }
  };
}

export async function body<T extends z.ZodType>(req: Request, schema: T): Promise<z.output<T>> {
  const json = await req.json().catch(() => {
    throw new TwiggyError("BAD_REQUEST", "The request body must be JSON.");
  });
  return schema.parse(json);
}

/** Server-Sent Events response. `run` gets a send function; the stream closes when it returns. */
export function sse(run: (send: (event: object) => void, signal: AbortSignal) => Promise<void>): Response {
  const abort = new AbortController();
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: object) => {
        if (!abort.signal.aborted) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      // A silent stream can be dropped by routers and proxies. Comment lines keep it open; clients ignore them.
      const ping = setInterval(() => { if (!abort.signal.aborted) controller.enqueue(encoder.encode(": ping\n\n")); }, 10_000);
      await run(send, abort.signal).catch((e) => {
        console.error(e);
        send({ type: "error", message: e instanceof TwiggyError ? e.message : "Something went wrong. Please try again." });
      });
      clearInterval(ping);
      if (!abort.signal.aborted) controller.close();
    },
    cancel: () => abort.abort(),
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" } });
}
