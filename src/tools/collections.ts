import { z } from "zod";
import { shopifyFetch, defaultStore } from "../auth.js";
import { textResponse, errorResponse, type ToolResponse } from "../types.js";

const storeParam = z.string().optional().describe("Store alias (e.g. 'store-a'). Defaults to first configured store.");

export const collectionTools = {
  list_custom_collections: {
    description: "List manually curated (custom) product collections.",
    inputSchema: z.object({
      store: storeParam,
      limit: z.number().optional().default(50).describe("Max results"),
      title: z.string().optional().describe("Filter by title"),
    }),
  },

  list_smart_collections: {
    description: "List smart/automated collections (auto-populated by rules).",
    inputSchema: z.object({
      store: storeParam,
      limit: z.number().optional().default(50).describe("Max results"),
      title: z.string().optional().describe("Filter by title"),
    }),
  },

  get_collection_products: {
    description: "List all products in a specific collection.",
    inputSchema: z.object({
      store: storeParam,
      collection_id: z.string().describe("Collection ID"),
      limit: z.number().optional().default(50).describe("Max products to return"),
    }),
  },
};

export async function handleCollectionTool(
  name: string,
  args: Record<string, unknown>
): Promise<ToolResponse> {
  const store = (args.store as string | undefined) ?? defaultStore;

  try {
    switch (name) {
      case "list_custom_collections": {
        const { limit, title } = args as any;
        const params = new URLSearchParams();
        if (limit) params.set("limit", String(limit));
        if (title) params.set("title", title);

        const data = await shopifyFetch<{ custom_collections: any[] }>(store, `/custom_collections.json?${params}`);
        if (!data.custom_collections.length) return textResponse("No custom collections found.");

        const list = data.custom_collections.map((c) =>
          `- [${c.id}] ${c.title} | Products: ${c.products_count ?? "?"} | Published: ${c.published_at ? "yes" : "no"} | Handle: ${c.handle}`
        ).join("\n");

        return textResponse(`${data.custom_collections.length} custom collections:\n\n${list}`);
      }

      case "list_smart_collections": {
        const { limit, title } = args as any;
        const params = new URLSearchParams();
        if (limit) params.set("limit", String(limit));
        if (title) params.set("title", title);

        const data = await shopifyFetch<{ smart_collections: any[] }>(store, `/smart_collections.json?${params}`);
        if (!data.smart_collections.length) return textResponse("No smart collections found.");

        const list = data.smart_collections.map((c) =>
          `- [${c.id}] ${c.title} | Products: ${c.products_count ?? "?"} | Published: ${c.published_at ? "yes" : "no"} | Rules: ${c.rules?.length ?? 0}`
        ).join("\n");

        return textResponse(`${data.smart_collections.length} smart collections:\n\n${list}`);
      }

      case "get_collection_products": {
        const { collection_id, limit } = args as any;
        const params = new URLSearchParams();
        if (limit) params.set("limit", String(limit));

        const data = await shopifyFetch<{ products: any[] }>(store, `/collections/${collection_id}/products.json?${params}`);
        if (!data.products.length) return textResponse("No products in this collection.");

        const list = data.products.map((p) => {
          const price = p.variants?.[0]?.price || "N/A";
          return `- [${p.id}] ${p.title} | Status: ${p.status} | Price: $${price} | Vendor: ${p.vendor || "N/A"}`;
        }).join("\n");

        return textResponse(`${data.products.length} products in collection:\n\n${list}`);
      }

      default:
        return errorResponse(`Unknown collection tool: ${name}`);
    }
  } catch (error: any) {
    return errorResponse(`Error in ${name}: ${error.message}`);
  }
}
