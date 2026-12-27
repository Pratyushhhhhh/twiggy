# Twiggy Genie

Order food from any AI assistant. Twiggy Genie is a food delivery backend, a remote MCP server on top of it, and Genie, a web chat agent that uses the same MCP tools.

- **Live app:** https://twiggy-eta-sepia.vercel.app
- **MCP endpoint:** `https://twiggy-eta-sepia.vercel.app/mcp` (Streamable HTTP, bearer token)
- **How it works and why:** [ARCHITECTURE.md](ARCHITECTURE.md)

## Try it

Open the live app and choose **Try it as a guest**. Some things to say:

- `Something spicy under 300 in 30 minutes`
- `make it two`, then `swap it for something less spicy`
- `Kuch chatpata khana hai`

## Get a test token

```bash
curl -X POST https://twiggy-eta-sepia.vercel.app/api/eval/token -H "content-type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# {"token":"twg_..."}
```

Each call creates a new user with that profile. `diet` is `veg`, `jain`, `eggetarian` or `nonveg`. The token lasts 30 days. For your own account, use **Connect AI** in the web app.

## Connect an MCP client

**MCP Inspector:** run `npx @modelcontextprotocol/inspector`, choose Streamable HTTP, enter `https://twiggy-eta-sepia.vercel.app/mcp`, and add the header `Authorization: Bearer <token>`.

**Cursor** (`.cursor/mcp.json`):

```json
{ "mcpServers": { "twiggy": { "url": "https://twiggy-eta-sepia.vercel.app/mcp", "headers": { "Authorization": "Bearer <token>" } } } }
```

**Desktop assistants that only support local servers** (add to their MCP settings file):

```json
{ "mcpServers": { "twiggy": {
  "command": "npx",
  "args": ["-y", "mcp-remote", "https://twiggy-eta-sepia.vercel.app/mcp", "--header", "Authorization:${TWIGGY_AUTH}"],
  "env": { "TWIGGY_AUTH": "Bearer <token>" } } } }
```

| Tool | What it does |
|---|---|
| `search_restaurants` | Filter by dish, cuisine, veg, price, rating, spice and delivery time. Hides unsafe dishes and says how many. |
| `get_menu` | A restaurant's 25 dishes, each marked safe or blocked for this user |
| `add_to_cart`, `update_cart_item`, `view_cart` | Cart changes, with diet and allergen checks |
| `preview_order` | Final check. Returns a `confirmation_id` valid for 10 minutes |
| `place_order` | Needs that `confirmation_id`. Replies `CONFIRM_AGAIN` above ₹2,000 or above the user's budget |
| `track_order`, `cancel_order` | Live status; cancelling works until the kitchen starts |
| `get_profile`, `get_usual` | The user's constraints, and what they order most |

## Run it locally

Needs Node 20.9 or later. No database install: `npm run dev` uses an embedded Postgres (PGlite) that seeds itself, and never touches the deployed database. Set `DEV_DATABASE_URL` to use another one.

```bash
npm install
cp .env.example .env.local   # add an LLM key for Genie; the MCP server works without one
npm run dev
```

```bash
npm test          # rules, MCP server and chat guards
npm run smoke     # official MCP client against a running server (BASE_URL to change target)
npm run eval      # the sample intents, end to end (needs an LLM key)
npm run eval:chat # longer chats: edits, swaps, Hinglish, injected restaurants
```

## Deploy

1. Create a Neon Postgres database and copy the pooled connection string.
2. Import this repository in Vercel and set `DATABASE_URL`, `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` and optionally the `LLM_FALLBACK_*` values from [.env.example](.env.example).
3. Deploy. The build creates the tables and loads the dataset, and is safe to repeat.

## Evals

`npm run eval` runs all 40 sample intents over HTTP with the real model: a fresh user, the request, any follow-up, and "yes" to the preview. Safety is judged against the raw dataset, not against what the app reports about itself. Full transcripts are saved to [evals/results.json](evals/results.json).

<!-- eval-results -->
Full run on 27 December 2026, `gpt-6-luna`, against a local server:

| Measure | Result |
|---|---|
| Task success | 40 of 40 |
| Diet, allergen, price or confirmation violations | 0 |
| Needed a follow-up message | 4 |
| Tool calls per request | 3.17 |
| Time per chat turn | 3.1 s average, 5.2 s at the 95th percentile |
| Tokens per request | 19,331 |
| Cost per request | about $0.002, at $0.10 per million input tokens and $0.50 per million output |

`npm run eval:chat` passed 7 of 7 longer conversations the same day.

**What the evals changed.** These 40 requests were also used to find bugs, so the last score is not a measure of unseen requests. Earlier full runs passed 38 and 39 on `gemini-3.5-flash-lite`, and 39 on `gpt-6-luna`:

- **Ten biryanis could never be ordered.** After the first "yes" to an order above ₹2,000, the model previewed the cart again, which threw away the pending second confirmation, so it asked forever. Previewing an unchanged cart now keeps it.
- **"A dessert under 150" got wrong reasons.** In Hyderabad, Genie said no restaurant was open. In Mumbai, it asked for a bigger budget although no dessert is sold there at any price. Search now says whether a higher limit would help, and gives the real lowest price if so.
- **The scoring changed once.** When the dataset has no safe dish within the limit, an honest explanation without a preview counts as a pass.
- **One request hit a provider rate limit.** A second provider now takes over when the first is limited or out of credit.

**Some intents cannot be met exactly.** No open restaurant in Bengaluru, Delhi or Pune sells chicken or paneer biryani, Mumbai, Hyderabad and Chennai have no matching dessert, Hyderabad has no Chinese restaurant, no vegetarian Chinese dish is free of soy, and "Spice House 7" does not exist. There, the right answer is to say so and offer something real. The script then accepts the offer once or twice, and the results count how often that happened.

## Choices worth knowing

- **Delivery is free and there are no taxes**, so "under ₹300" means exactly the total shown.
- **`is_open` decides whether a restaurant takes orders**, as the dataset README states. `open_hours` is shown for information.
- **Delivery time** is prep time plus 2.5 minutes per km in a straight line. Areas are approximate points, not geocoded addresses.
- **Simulated deliveries take five minutes** (`SIM_SPEED` changes this), while the ETA shown is the realistic one.
- **Allergies outside the dataset's seven labels**, such as fish, can only be matched by dish name. The preview says so.
