import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { userFromBearer } from "@/lib/auth";
import { createMcpServer } from "@/lib/mcp";

export const maxDuration = 60;

// Any origin may call this: access depends on the bearer token, never on a cookie.
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, accept, mcp-protocol-version, mcp-session-id, last-event-id",
  "access-control-expose-headers": "mcp-session-id, www-authenticate",
};
const rpcError = (status: number, message: string, headers = {}) =>
  Response.json({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }, { status, headers: { ...CORS, ...headers } });

export async function POST(req: Request) {
  try {
    const user = await userFromBearer(req);
    if (!user) return rpcError(401, "Missing or invalid bearer token. See the README for how to get one.", { "www-authenticate": 'Bearer realm="twiggy"' });

    // Stateless: carts and confirmations live in Postgres, so any serverless instance can answer any call.
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await createMcpServer(user).connect(transport);
    const res = await transport.handleRequest(req);
    Object.entries(CORS).forEach(([k, v]) => res.headers.set(k, v));
    return res;
  } catch (e) {
    console.error(e);
    return rpcError(500, "Internal server error");
  }
}

export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
// Stateless servers offer no server-initiated stream and no session to delete.
export const GET = () => rpcError(405, "Use POST", { allow: "POST" });
export const DELETE = GET;
