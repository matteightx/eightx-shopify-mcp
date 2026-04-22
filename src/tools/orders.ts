import { z } from "zod";
import { shopifyFetch, defaultStore } from "../auth.js";
import { textResponse, errorResponse, type ToolResponse } from "../types.js";

const storeParam = z.string().optional().describe("Store alias (e.g. 'store-a'). Defaults to first configured store.");

export const orderTools = {
  list_orders: {
    description: "List orders in the store. Filter by status, financial status, or date range.",
    inputSchema: z.object({
      store: storeParam,
      limit: z.number().optional().default(50).describe("Number of orders to return (max 250)"),
      status: z.enum(["open", "closed", "cancelled", "any"]).optional().default("any").describe("Order fulfillment status"),
      financial_status: z.enum(["paid", "pending", "refunded", "partially_refunded", "authorized", "any"]).optional().describe("Financial status filter"),
      fulfillment_status: z.enum(["shipped", "partial", "unshipped", "unfulfilled", "any"]).optional().describe("Fulfillment status filter"),
      created_at_min: z.string().optional().describe("Filter orders created after this date (ISO 8601, e.g. 2024-01-01)"),
      created_at_max: z.string().optional().describe("Filter orders created before this date (ISO 8601)"),
    }),
  },

  get_order: {
    description: "Get full details of an order by ID including line items, customer, shipping, and payment info.",
    inputSchema: z.object({
      store: storeParam,
      order_id: z.string().describe("Shopify order ID"),
    }),
  },

  count_orders: {
    description: "Get a count of orders, optionally filtered by status.",
    inputSchema: z.object({
      store: storeParam,
      status: z.enum(["open", "closed", "cancelled", "any"]).optional().default("any"),
      financial_status: z.enum(["paid", "pending", "refunded", "partially_refunded", "authorized", "any"]).optional(),
    }),
  },

  get_order_risks: {
    description: "Get fraud risk analysis for an order.",
    inputSchema: z.object({
      store: storeParam,
      order_id: z.string().describe("Order ID"),
    }),
  },
};

export async function handleOrderTool(
  name: string,
  args: Record<string, unknown>
): Promise<ToolResponse> {
  const store = (args.store as string | undefined) ?? defaultStore;

  try {
    switch (name) {
      case "list_orders": {
        const { limit, status, financial_status, fulfillment_status, created_at_min, created_at_max } = args as any;
        const params = new URLSearchParams();
        if (limit) params.set("limit", String(limit));
        if (status) params.set("status", status);
        if (financial_status) params.set("financial_status", financial_status);
        if (fulfillment_status) params.set("fulfillment_status", fulfillment_status);
        if (created_at_min) params.set("created_at_min", created_at_min);
        if (created_at_max) params.set("created_at_max", created_at_max);

        const data = await shopifyFetch<{ orders: any[] }>(store, `/orders.json?${params}`);
        if (!data.orders.length) return textResponse("No orders found.");

        const list = data.orders.map((o) => {
          const itemCount = o.line_items?.length || 0;
          const customer = o.customer ? `${o.customer.first_name} ${o.customer.last_name}` : o.email || "Guest";
          return (
            `- [${o.id}] #${o.order_number} | ${customer} | Total: $${o.total_price} ${o.currency} | ` +
            `Financial: ${o.financial_status} | Fulfillment: ${o.fulfillment_status || "unfulfilled"} | Items: ${itemCount} | ${o.created_at?.split("T")[0]}`
          );
        }).join("\n");

        return textResponse(`${data.orders.length} orders:\n\n${list}`);
      }

      case "get_order": {
        const { order_id } = args as { order_id: string };
        const data = await shopifyFetch<{ order: any }>(store, `/orders/${order_id}.json`);
        const o = data.order;

        const customer = o.customer
          ? `${o.customer.first_name} ${o.customer.last_name} (${o.customer.email})`
          : o.email || "Guest";

        const items = o.line_items?.map((item: any) =>
          `  - ${item.name} x${item.quantity} @ $${item.price} each | SKU: ${item.sku || "N/A"} | Total: $${item.line_price || (parseFloat(item.price) * item.quantity).toFixed(2)}`
        ).join("\n") || "  none";

        const shipping = o.shipping_address
          ? `${o.shipping_address.name}, ${o.shipping_address.address1}, ${o.shipping_address.city}, ${o.shipping_address.province} ${o.shipping_address.zip}, ${o.shipping_address.country}`
          : "N/A";

        return textResponse(
          `Order #${o.order_number} [ID: ${o.id}]\n` +
          `Customer: ${customer}\n` +
          `Date: ${o.created_at}\n` +
          `Financial Status: ${o.financial_status}\n` +
          `Fulfillment Status: ${o.fulfillment_status || "unfulfilled"}\n` +
          `Subtotal: $${o.subtotal_price} | Shipping: $${o.total_shipping_price_set?.shop_money?.amount || "0.00"} | Total: $${o.total_price} ${o.currency}\n` +
          `Discount: $${o.total_discounts || "0.00"}\n` +
          `Tax: $${o.total_tax || "0.00"}\n` +
          `Payment Gateway: ${o.payment_gateway || "N/A"}\n` +
          `Shipping Address: ${shipping}\n` +
          `Note: ${o.note || "none"}\n` +
          `Tags: ${o.tags || "none"}\n\n` +
          `Line Items (${o.line_items?.length || 0}):\n${items}`
        );
      }

      case "count_orders": {
        const { status, financial_status } = args as any;
        const params = new URLSearchParams();
        if (status) params.set("status", status);
        if (financial_status) params.set("financial_status", financial_status);
        const data = await shopifyFetch<{ count: number }>(store, `/orders/count.json?${params}`);
        return textResponse(`Order count: ${data.count}`);
      }

      case "get_order_risks": {
        const { order_id } = args as { order_id: string };
        const data = await shopifyFetch<{ risks: any[] }>(store, `/orders/${order_id}/risks.json`);
        if (!data.risks.length) return textResponse("No risks found for this order.");

        const list = data.risks.map((r) =>
          `- Score: ${r.score} | Level: ${r.recommendation} | Source: ${r.source}\n  Message: ${r.message}`
        ).join("\n");

        return textResponse(`Order risks:\n\n${list}`);
      }

      default:
        return errorResponse(`Unknown order tool: ${name}`);
    }
  } catch (error: any) {
    return errorResponse(`Error in ${name}: ${error.message}`);
  }
}
