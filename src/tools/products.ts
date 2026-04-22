import { z } from "zod";
import { shopifyFetch, getStoreDomain, defaultStore } from "../auth.js";
import { textResponse, errorResponse, type ToolResponse } from "../types.js";

const storeParam = z.string().optional().describe("Store alias (e.g. 'store-a'). Defaults to first configured store.");

export const productTools = {
  list_products: {
    description: "List products in the store. Filter by title, status, or vendor. Returns title, ID, status, variants, and pricing.",
    inputSchema: z.object({
      store: storeParam,
      limit: z.number().optional().default(50).describe("Number of products to return (max 250)"),
      status: z.enum(["active", "archived", "draft"]).optional().describe("Filter by status"),
      vendor: z.string().optional().describe("Filter by vendor name"),
      title: z.string().optional().describe("Filter by title (partial match)"),
      page_info: z.string().optional().describe("Pagination cursor from a previous response"),
    }),
  },

  get_product: {
    description: "Get full details of a product by ID including all variants, images, metafields, and inventory.",
    inputSchema: z.object({
      store: storeParam,
      product_id: z.string().describe("Shopify product ID"),
    }),
  },

  list_product_variants: {
    description: "List all variants for a product with pricing, SKU, and inventory info.",
    inputSchema: z.object({
      store: storeParam,
      product_id: z.string().describe("Shopify product ID"),
    }),
  },

  count_products: {
    description: "Get a count of all products, optionally filtered by status.",
    inputSchema: z.object({
      store: storeParam,
      status: z.enum(["active", "archived", "draft"]).optional().describe("Filter by status"),
    }),
  },
};

export async function handleProductTool(
  name: string,
  args: Record<string, unknown>
): Promise<ToolResponse> {
  const store = (args.store as string | undefined) ?? defaultStore;

  try {
    switch (name) {
      case "list_products": {
        const { limit, status, vendor, title, page_info } = args as {
          limit?: number;
          status?: string;
          vendor?: string;
          title?: string;
          page_info?: string;
        };
        const params = new URLSearchParams();
        if (limit) params.set("limit", String(limit));
        if (status) params.set("status", status);
        if (vendor) params.set("vendor", vendor);
        if (title) params.set("title", title);
        if (page_info) params.set("page_info", page_info);

        const data = await shopifyFetch<{ products: any[] }>(store, `/products.json?${params}`);
        if (!data.products.length) return textResponse("No products found.");

        const list = data.products.map((p) => {
          const price = p.variants?.[0]?.price || "N/A";
          const variantCount = p.variants?.length || 0;
          return `- [${p.id}] ${p.title} | Status: ${p.status} | Price: $${price} | Variants: ${variantCount} | Vendor: ${p.vendor || "N/A"} | Tags: ${p.tags || "none"}`;
        }).join("\n");

        return textResponse(`${data.products.length} products:\n\n${list}`);
      }

      case "get_product": {
        const { product_id } = args as { product_id: string };
        const data = await shopifyFetch<{ product: any }>(store, `/products/${product_id}.json`);
        const p = data.product;

        const variants = p.variants?.map((v: any) =>
          `  - [${v.id}] ${v.title} | SKU: ${v.sku || "N/A"} | Price: $${v.price} | Compare: $${v.compare_at_price || "N/A"} | Inventory: ${v.inventory_quantity}`
        ).join("\n") || "  none";

        const images = p.images?.map((i: any) => `  - ${i.src}`).join("\n") || "  none";

        return textResponse(
          `Product: ${p.title} [ID: ${p.id}]\n` +
          `Status: ${p.status}\n` +
          `Vendor: ${p.vendor || "N/A"}\n` +
          `Type: ${p.product_type || "N/A"}\n` +
          `Tags: ${p.tags || "none"}\n` +
          `Created: ${p.created_at}\n` +
          `Updated: ${p.updated_at}\n` +
          `Handle: ${p.handle}\n` +
          `URL: https://${getStoreDomain(store)}/products/${p.handle}\n\n` +
          `Description:\n${p.body_html?.replace(/<[^>]+>/g, "") || "N/A"}\n\n` +
          `Variants (${p.variants?.length || 0}):\n${variants}\n\n` +
          `Images (${p.images?.length || 0}):\n${images}`
        );
      }

      case "list_product_variants": {
        const { product_id } = args as { product_id: string };
        const data = await shopifyFetch<{ variants: any[] }>(store, `/products/${product_id}/variants.json`);
        if (!data.variants.length) return textResponse("No variants found.");

        const list = data.variants.map((v) =>
          `- [${v.id}] ${v.title} | Price: $${v.price} | Compare: $${v.compare_at_price || "N/A"} | SKU: ${v.sku || "N/A"} | Barcode: ${v.barcode || "N/A"} | Inventory: ${v.inventory_quantity}`
        ).join("\n");

        return textResponse(`${data.variants.length} variants:\n\n${list}`);
      }

      case "count_products": {
        const { status } = args as { status?: string };
        const params = status ? `?status=${status}` : "";
        const data = await shopifyFetch<{ count: number }>(store, `/products/count.json${params}`);
        return textResponse(`Product count${status ? ` (${status})` : ""}: ${data.count}`);
      }

      default:
        return errorResponse(`Unknown product tool: ${name}`);
    }
  } catch (error: any) {
    return errorResponse(`Error in ${name}: ${error.message}`);
  }
}
