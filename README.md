# eightx-shopify-mcp

> A **read-only**, multi-store Model Context Protocol (MCP) server for Shopify — built so an AI agent (Claude, GPT, etc.) can pull products, orders, customers, inventory, collections, and blog content from any number of Shopify stores without ever being able to write or change anything.

Built and maintained by **[8x](https://eightx.co)**. We help operators automate e-commerce, finance, and revenue ops with AI agents. If you want help deploying this, customizing it, or wiring Shopify into a wider AI workflow, [book a free diagnostic call](https://calendly.com/d/csm9-53t-pg6/diagnostic-strategy-call).

---

## What it does

- Connects one MCP server to **as many Shopify stores as you want**. Each store has an alias (e.g. `store-a`, `store-b`) and is selected per-tool-call.
- **26 read-only tools** an LLM can call across 7 categories: shop info, products, orders, customers, inventory, collections, and blogs.
- **No write tools.** No `create_*`, no `update_*`, no `cancel_*`, no `set_inventory_*`. Safe to give to any AI agent.
- Two transports from the same code: **stdio** for local Claude Code, **HTTP** with optional API key auth for hosted MCP clients on Railway.
- Tool gating via `ENABLED_TOOLS` env var if you want to expose only a subset.

---

## Tools

### Shop (3)
- `list_stores` — show which store aliases are configured
- `get_shop_info` — store name, currency, plan, owner, address, etc.
- `get_shop_policies` — refund / privacy / TOS / shipping

### Products (4)
- `list_products` — filter by status, vendor, title
- `get_product` — full detail with variants, images, metafields
- `list_product_variants` — pricing, SKU, inventory per variant
- `count_products` — totals (optionally by status)

### Orders (4)
- `list_orders` — filter by status, financial status, fulfillment status, date range
- `get_order` — line items, customer, shipping, payment, totals
- `count_orders` — totals (filterable)
- `get_order_risks` — Shopify's fraud risk analysis

### Customers (5)
- `list_customers` — filter / search
- `get_customer` — full profile, addresses, stats
- `search_customers` — query by name / email / phone
- `get_customer_orders` — order history for one customer
- `count_customers` — total

### Inventory (3)
- `list_locations` — fulfillment locations
- `get_inventory_levels` — stock by item/location
- `get_inventory_item` — SKU, tracked status, cost, country of origin

### Collections (3)
- `list_custom_collections` — manual collections
- `list_smart_collections` — rule-driven collections
- `get_collection_products` — what's in a collection

### Blogs (4)
- `list_blogs` — blog channels
- `list_articles` — posts in a blog
- `get_article` — full post body, SEO metadata
- `count_articles` — totals

---

## Why this exists

Most Shopify integrations are write-heavy — they're built for staff workflows, not AI reasoning. When you put an AI agent in front of a real store, the worst-case scenario is "agent decides to mark 1,000 orders as cancelled" or "agent overwrites variant prices." So the safest first integration is one where **it can't do anything bad**.

This MCP gives an LLM a complete read-only view of one or many Shopify stores — perfect for:

- **AI CFO** workflows pulling revenue, orders, and customer behavior
- **Inventory and merchandising analysis** across stores
- **Customer support** assistants that need order context
- **Competitive / portfolio reporting** across multiple brands you operate

If you need write access (create/update products, manage orders, adjust inventory) with proper safety rails, [get in touch](https://calendly.com/d/csm9-53t-pg6/diagnostic-strategy-call) — 8x runs a production version with full write support.

---

## Setup — get a Shopify token

You need an Admin API access token (starts with `shpat_`) for each store you want to connect.

**Option A: Custom app (easiest, single store)**
1. In your Shopify admin: **Settings → Apps and sales channels → Develop apps → Create an app**.
2. **Configuration → Admin API integration → Configure**. Enable scopes: `read_products`, `read_orders`, `read_customers`, `read_inventory`, `read_product_listings`, `read_content`, `read_locations`.
3. **API credentials → Install app**. Copy the Admin API access token.

**Option B: OAuth (for multi-store / per-tenant flows)**
1. Create a public Shopify app at <https://partners.shopify.com>. Get its Client ID and Client Secret.
2. Run the included `get-token.mjs` helper:
   ```bash
   CLIENT_ID=xxx CLIENT_SECRET=yyy node get-token.mjs
   # → enter the store domain when prompted
   # → sign in, authorize → token printed to console
   ```

Once you have one or more tokens, set `SHOPIFY_STORES`:
```
SHOPIFY_STORES=store-a:store-a.myshopify.com:shpat_xxx,store-b:store-b.myshopify.com:shpat_yyy
```

---

## Deploy to Railway

1. Deploy this repo to Railway. (New Project → Deploy from GitHub repo.)
2. Set env vars:
   ```
   SHOPIFY_STORES=alias-a:domain-a.myshopify.com:shpat_xxx,alias-b:domain-b.myshopify.com:shpat_yyy
   TRANSPORT=http
   API_KEY=<a random string — clients authenticate with this>
   ```
3. Railway sets `PORT` automatically.
4. Open `https://<your-service>.up.railway.app/health` to confirm it's up.
5. Wire up Claude / your MCP client:
   ```json
   {
     "mcpServers": {
       "shopify": {
         "url": "https://<your-service>.up.railway.app/mcp",
         "headers": {
           "Authorization": "Bearer <your API_KEY>"
         }
       }
     }
   }
   ```

---

## Run locally (stdio)

```bash
git clone https://github.com/matteightx/eightx-shopify-mcp.git
cd eightx-shopify-mcp
npm install
cp .env.example .env
# Fill in SHOPIFY_STORES with at least one entry
# Set TRANSPORT=stdio (or omit — stdio is the default)
npm run build
npm start
```

For Claude Code:
```json
{
  "mcpServers": {
    "shopify": {
      "command": "node",
      "args": ["/absolute/path/to/eightx-shopify-mcp/dist/index.js"],
      "env": {
        "SHOPIFY_STORES": "main:my-store.myshopify.com:shpat_xxx"
      }
    }
  }
}
```

---

## Configuration reference

| Env var | Default | Notes |
|---|---|---|
| `SHOPIFY_STORES` | — | Required. `alias:domain:token` comma-separated. |
| `SHOPIFY_API_VERSION` | `2025-01` | Shopify Admin API version. |
| `TRANSPORT` | `stdio` | `stdio` or `http`. |
| `PORT` | `3000` | HTTP port (Railway sets automatically). |
| `API_KEY` | — | If set, `/mcp` requires `Authorization: Bearer <key>`. Strongly recommended in production. |
| `ENABLED_TOOLS` | (all) | Comma-separated list to expose a subset. |

---

## Need write access, custom workflows, or a full AI commerce setup?

This is the open-source, read-only version. The team at **8x** built it and runs the production version with write support, multi-tenant auth, audit trails, and AI workflows on top of Shopify.

- **[eightx.co](https://eightx.co)** — what we do
- **[Book a free diagnostic call](https://calendly.com/d/csm9-53t-pg6/diagnostic-strategy-call)** — tell us about your store(s) and we'll show you what's possible

PRs welcome. Issues welcome. License: MIT.
