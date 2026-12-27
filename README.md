# Twiggy Genie

**Order food by chatting, in English, Hindi or Hinglish, from the web or from any MCP-compatible AI assistant.** The rules that keep an order safe are enforced by the server, so they hold whichever AI is talking to it.

- **Live app:** https://twiggy-eta-sepia.vercel.app (choose **Try it as a guest**, no sign-up needed)
- **MCP endpoint:** `https://twiggy-eta-sepia.vercel.app/mcp` (Streamable HTTP, bearer token)
- **Design and reasoning:** [ARCHITECTURE.md](ARCHITECTURE.md)

![Genie finds a spicy dish under 300 rupees, shows each tool call, and waits for a yes before ordering](docs/chat.png)

<p>
  <img src="docs/phone-chat.png" width="270" alt="Ordering in Hinglish on a phone, with the bill shown before the order is placed">
  <img src="docs/phone-tracking.png" width="270" alt="Live order tracking on a phone, from placed to delivered">
</p>

## What is in it

1. **Commerce backend:** 120 restaurants, 3,000 dishes, search, carts, orders and a delivery simulator on Postgres.
2. **MCP server:** 11 typed tools over that backend, with a separate token for each user.
3. **Genie:** a streaming web agent that uses the same MCP tools and shows every call it makes.

| Result | |
|---|---|
| Sample intents, end to end with a real model | **40 of 40**, 0 safety violations ([details and limits](#evals)) |
| Longer conversations | **7 of 7** |
| Automated tests | **93 passing** |
| Cost and speed | about $0.002 per request, 3.1 s per chat turn |

## Try it in two minutes

| Say this | What to look for |
|---|---|
| `Something spicy under 300 in 30 minutes` | Tool calls appear live, then a bill. Nothing is ordered yet. |
| `make it two` | If two would cost more than 300, a safety rule blocks it and Genie asks for a new limit |
| `swap it for something less spicy` | The dish is replaced and a new bill is shown |
| `yes` | The order is placed and tracking starts |
| `something nice` (in a new chat) | One clarifying question instead of a guess |
| `Kuch chatpata khana hai` | Ordering in Hinglish |

The guest profile is vegetarian with a peanut allergy. Ask for `chicken biryani` to see the diet rule hold.

## Feature status

| Feature | Status | Where |
|---|---|---|
| **M1** Accounts, profile, per-user data | Done | [lib/auth.ts](lib/auth.ts), [lib/schema.ts](lib/schema.ts) |
| **M2** Search filters, delivery time, order lifecycle | Done | [lib/commerce.ts](lib/commerce.ts), [lib/domain.ts](lib/domain.ts) |
| **M3** MCP server and confirmation ids | Done | [lib/mcp.ts](lib/mcp.ts), [app/mcp/route.ts](app/mcp/route.ts), [tests/mcp.test.ts](tests/mcp.test.ts) |
| **M4** Multi-turn agent that asks, previews and waits for "yes" | Done | [lib/agent/genie.ts](lib/agent/genie.ts), [lib/agent/language.ts](lib/agent/language.ts) |
| **M5** Guardrails in code | Done | `safetyViolation` in [lib/domain.ts](lib/domain.ts), enforced in [lib/commerce.ts](lib/commerce.ts) |
| **M6** Evals | Done | [evals/run.ts](evals/run.ts), [evals/results.json](evals/results.json) |
| **G1** Streaming with a readable tool trace | Done | [components/Message.tsx](components/Message.tsx) |
| **G2** "Your usual" from past orders | Done | the `get_usual` tool |
| **G3** Live tracking pushed into the chat (SSE) | Done | [app/api/orders/[id]/stream/route.ts](app/api/orders/%5Bid%5D/stream/route.ts) |
| **Bonus** Voice in and out | Done, not yet tested on a physical phone | [components/useVoice.ts](components/useVoice.ts) |
| **Bonus** Hindi and Hinglish | Done | [lib/agent/language.ts](lib/agent/language.ts) |
| **Bonus** Group orders from a shared link | Done | [app/group/[code]/page.tsx](app/group/%5Bcode%5D/page.tsx) |
| **Bonus** Suggestions by time of day | Done | [components/Welcome.tsx](components/Welcome.tsx) |
| **Bonus** Suggestions by weather | Not built | |

Voice needs a browser with speech support, such as Chrome.

## Test logins

There is no shared password to look after. Use whichever fits:

| To test | Do this |
|---|---|
| The web app, at once | Open the live app and choose **Try it as a guest**: vegetarian, peanut allergy, ₹500 budget, Bengaluru |
| Sign-up, log-in and profile | Create an account with any email address. No verification email is sent. |
| The MCP server or API | Get a token for any diet, allergies, city and budget, as shown below |

## Get a test token

```bash
curl -X POST https://twiggy-eta-sepia.vercel.app/api/eval/token -H "content-type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# {"token":"twg_..."}
```

Each call creates a new user with that profile. `diet` is `veg`, `jain`, `eggetarian` or `nonveg`. The token lasts 30 days. For your own account, use **Connect AI** in the web app.

## Connect an MCP client

**MCP Inspector** (tested against the live server): run `npx @modelcontextprotocol/inspector`, choose Streamable HTTP, enter `https://twiggy-eta-sepia.vercel.app/mcp`, and add the header `Authorization: Bearer <token>`.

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

```text
app/          pages, REST API and the /mcp endpoint
components/   web interface
lib/          commerce, safety rules, MCP tools, auth
lib/agent/    Genie: loop, language checks, model client
evals/        sample intents and longer conversations
tests/        rules, MCP server and chat guards
data/         the provided dataset
```

## Deploy

1. Create a Neon Postgres database and copy the pooled connection string.
2. Import this repository in Vercel and set `DATABASE_URL`, `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` and optionally the `LLM_FALLBACK_*` values from [.env.example](.env.example).
3. Deploy. The build creates the tables and loads the dataset, and is safe to repeat.

## How I built this

I led this project from the brief to the live app, and used **Claude (Anthropic)** as an AI coding assistant to build it faster within the contest deadline.

**My part**

- **Direction:** I started from the brief, had the problem and plan laid out before any building began, and set the priorities: interface first, then local checks, then deployment.
- **Services:** I set up the hosting, database and model accounts, and moved Genie to OpenAI with Gemini as a fallback after hitting free-tier limits.
- **Testing:** I used the app as a customer would and decided what needed fixing. That led to New chat clearing the cart, speech being sent once instead of several times, and Genie asking for the amount when the budget changes.

**Claude's part:** writing the code, tests and documentation from my direction.

### AI usage log

| Stage | What Claude did | What I did |
|---|---|---|
| Planning | Explained the brief and proposed a plan | Reviewed the plan and approved the start |
| Backend, MCP server and agent | Wrote the code and tests | Chose the model provider and created the repository |
| Interface | Designed and wrote the redesign | Asked for it to come before deployment |
| Evals | Wrote the scripts, ran them and fixed the failures found | Supplied the model accounts |
| Deployment | Wrote the setup steps and checked the live site | Set up Vercel, Neon and the keys, and deployed |
| Fixes after testing | Found the causes and wrote the fixes | Found the cart, voice and budget problems by using the app |
| Documentation | Wrote it | Directed what it should cover |

Claude is not part of the running app. Genie uses the OpenAI model named under [Evals](#evals), with a Gemini model as fallback.
