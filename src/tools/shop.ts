import { z } from "zod";
import { shopifyFetch, defaultStore, listStores } from "../auth.js";
import { textResponse, errorResponse, type ToolResponse } from "../types.js";

const storeParam = z.string().optional().describe("Store alias (e.g. 'store-a'). Defaults to first configured store.");

export const shopTools = {
  list_stores: {
    description: "List all stores currently configured for this MCP server. Use this first if you don't know what stores are available.",
    inputSchema: z.object({}),
  },
  get_shop_info: {
    description: "Get general info about the Shopify store: name, email, currency, timezone, plan, address, and more.",
    inputSchema: z.object({
      store: storeParam,
    }),
  },
  get_shop_policies: {
    description: "Get the store's policies: refund, privacy, terms of service, shipping.",
    inputSchema: z.object({
      store: storeParam,
    }),
  },
};

export async function handleShopTool(
  name: string,
  args: Record<string, unknown>
): Promise<ToolResponse> {
  const store = (args.store as string | undefined) ?? defaultStore;

  try {
    switch (name) {
      case "list_stores": {
        return textResponse(`Configured stores:\n${listStores().map((s) => `- ${s}`).join("\n")}`);
      }

      case "get_shop_info": {
        const data = await shopifyFetch<{ shop: Record<string, unknown> }>(store, "/shop.json");
        const s = data.shop;
        return textResponse(
          `Store: ${s.name}\n` +
          `Domain: ${s.domain}\n` +
          `Email: ${s.email}\n` +
          `Owner: ${s.shop_owner}\n` +
          `Currency: ${s.currency}\n` +
          `Timezone: ${s.timezone}\n` +
          `Plan: ${s.plan_display_name}\n` +
          `Country: ${s.country_name}\n` +
          `Phone: ${s.phone || "N/A"}\n` +
          `Address: ${s.address1}, ${s.city}, ${s.province} ${s.zip}\n` +
          `Created: ${s.created_at}\n` +
          `Myshopify Domain: ${s.myshopify_domain}`
        );
      }

      case "get_shop_policies": {
        const data = await shopifyFetch<{ policies: Array<{ title: string; body: string; url: string }> }>(store, "/policies.json");
        if (!data.policies.length) return textResponse("No policies found.");
        const list = data.policies
          .map((p) => `## ${p.title}\nURL: ${p.url}\n\n${p.body}`)
          .join("\n\n---\n\n");
        return textResponse(list);
      }

      default:
        return errorResponse(`Unknown shop tool: ${name}`);
    }
  } catch (error: any) {
    return errorResponse(`Error in ${name}: ${error.message}`);
  }
}
