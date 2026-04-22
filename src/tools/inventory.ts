import { z } from "zod";
import { shopifyFetch, defaultStore } from "../auth.js";
import { textResponse, errorResponse, type ToolResponse } from "../types.js";

const storeParam = z.string().optional().describe("Store alias (e.g. 'store-a'). Defaults to first configured store.");

export const inventoryTools = {
  list_locations: {
    description: "List all fulfillment locations (warehouses, stores) in the Shopify account.",
    inputSchema: z.object({
      store: storeParam,
    }),
  },

  get_inventory_levels: {
    description: "Get inventory levels for specific inventory items or at specific locations.",
    inputSchema: z.object({
      store: storeParam,
      location_ids: z.string().optional().describe("Comma-separated location IDs to filter by"),
      inventory_item_ids: z.string().optional().describe("Comma-separated inventory item IDs to filter by"),
      limit: z.number().optional().default(50).describe("Max results"),
    }),
  },

  get_inventory_item: {
    description: "Get details about an inventory item including SKU, tracked status, and cost.",
    inputSchema: z.object({
      store: storeParam,
      inventory_item_id: z.string().describe("Inventory item ID"),
    }),
  },
};

export async function handleInventoryTool(
  name: string,
  args: Record<string, unknown>
): Promise<ToolResponse> {
  const store = (args.store as string | undefined) ?? defaultStore;

  try {
    switch (name) {
      case "list_locations": {
        const data = await shopifyFetch<{ locations: any[] }>(store, "/locations.json");
        if (!data.locations.length) return textResponse("No locations found.");

        const list = data.locations.map((l) =>
          `- [${l.id}] ${l.name} | ${l.address1}, ${l.city}, ${l.province} ${l.zip}, ${l.country} | Active: ${l.active}`
        ).join("\n");

        return textResponse(`${data.locations.length} locations:\n\n${list}`);
      }

      case "get_inventory_levels": {
        const { location_ids, inventory_item_ids, limit } = args as any;
        const params = new URLSearchParams();
        if (location_ids) params.set("location_ids", location_ids);
        if (inventory_item_ids) params.set("inventory_item_ids", inventory_item_ids);
        if (limit) params.set("limit", String(limit));

        const data = await shopifyFetch<{ inventory_levels: any[] }>(store, `/inventory_levels.json?${params}`);
        if (!data.inventory_levels.length) return textResponse("No inventory levels found.");

        const list = data.inventory_levels.map((il) =>
          `- Item ID: ${il.inventory_item_id} | Location ID: ${il.location_id} | Available: ${il.available} | Updated: ${il.updated_at}`
        ).join("\n");

        return textResponse(`${data.inventory_levels.length} inventory levels:\n\n${list}`);
      }

      case "get_inventory_item": {
        const { inventory_item_id } = args as { inventory_item_id: string };
        const data = await shopifyFetch<{ inventory_item: any }>(store, `/inventory_items/${inventory_item_id}.json`);
        const item = data.inventory_item;
        return textResponse(
          `Inventory Item [ID: ${item.id}]\n` +
          `SKU: ${item.sku || "N/A"}\n` +
          `Tracked: ${item.tracked}\n` +
          `Cost: $${item.cost || "N/A"}\n` +
          `Country of Origin: ${item.country_code_of_origin || "N/A"}\n` +
          `Created: ${item.created_at}`
        );
      }

      default:
        return errorResponse(`Unknown inventory tool: ${name}`);
    }
  } catch (error: any) {
    return errorResponse(`Error in ${name}: ${error.message}`);
  }
}
