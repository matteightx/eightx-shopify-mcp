import { z } from "zod";
import { shopifyFetch, defaultStore } from "../auth.js";
import { textResponse, errorResponse, type ToolResponse } from "../types.js";

const storeParam = z.string().optional().describe("Store alias (e.g. 'store-a'). Defaults to first configured store.");

export const customerTools = {
  list_customers: {
    description: "List customers in the store. Filter by created date or search by name/email.",
    inputSchema: z.object({
      store: storeParam,
      limit: z.number().optional().default(50).describe("Number of customers (max 250)"),
      query: z.string().optional().describe("Search query (name, email, phone, etc.)"),
      created_at_min: z.string().optional().describe("Customers created after this date (ISO 8601)"),
      created_at_max: z.string().optional().describe("Customers created before this date (ISO 8601)"),
    }),
  },

  get_customer: {
    description: "Get full details of a customer by ID including addresses, tags, and stats.",
    inputSchema: z.object({
      store: storeParam,
      customer_id: z.string().describe("Shopify customer ID"),
    }),
  },

  search_customers: {
    description: "Search for customers by name, email, phone, or any other field.",
    inputSchema: z.object({
      store: storeParam,
      query: z.string().describe("Search query (e.g. 'john@example.com' or 'John Doe')"),
      limit: z.number().optional().default(10).describe("Max results"),
    }),
  },

  get_customer_orders: {
    description: "Get all orders placed by a specific customer.",
    inputSchema: z.object({
      store: storeParam,
      customer_id: z.string().describe("Customer ID"),
      limit: z.number().optional().default(10).describe("Max orders to return"),
    }),
  },

  count_customers: {
    description: "Get total number of customers in the store.",
    inputSchema: z.object({
      store: storeParam,
    }),
  },
};

export async function handleCustomerTool(
  name: string,
  args: Record<string, unknown>
): Promise<ToolResponse> {
  const store = (args.store as string | undefined) ?? defaultStore;

  try {
    switch (name) {
      case "list_customers": {
        const { limit, query, created_at_min, created_at_max } = args as any;
        const params = new URLSearchParams();
        if (limit) params.set("limit", String(limit));
        if (query) params.set("query", query);
        if (created_at_min) params.set("created_at_min", created_at_min);
        if (created_at_max) params.set("created_at_max", created_at_max);

        const data = await shopifyFetch<{ customers: any[] }>(store, `/customers.json?${params}`);
        if (!data.customers.length) return textResponse("No customers found.");

        const list = data.customers.map((c) =>
          `- [${c.id}] ${c.first_name} ${c.last_name} | ${c.email || "no email"} | Orders: ${c.orders_count} | Spent: $${c.total_spent} | Tags: ${c.tags || "none"}`
        ).join("\n");

        return textResponse(`${data.customers.length} customers:\n\n${list}`);
      }

      case "get_customer": {
        const { customer_id } = args as { customer_id: string };
        const data = await shopifyFetch<{ customer: any }>(store, `/customers/${customer_id}.json`);
        const c = data.customer;

        const addresses = c.addresses?.map((a: any) =>
          `  - ${a.address1}, ${a.city}, ${a.province} ${a.zip}, ${a.country}${a.default ? " (default)" : ""}`
        ).join("\n") || "  none";

        return textResponse(
          `Customer: ${c.first_name} ${c.last_name} [ID: ${c.id}]\n` +
          `Email: ${c.email || "N/A"}\n` +
          `Phone: ${c.phone || "N/A"}\n` +
          `Orders: ${c.orders_count} | Total Spent: $${c.total_spent}\n` +
          `Accepts Marketing: ${c.accepts_marketing}\n` +
          `Tags: ${c.tags || "none"}\n` +
          `Note: ${c.note || "none"}\n` +
          `Created: ${c.created_at}\n` +
          `Last Order: ${c.last_order_name || "N/A"}\n\n` +
          `Addresses:\n${addresses}`
        );
      }

      case "search_customers": {
        const { query, limit } = args as { query: string; limit?: number };
        const params = new URLSearchParams({ query });
        if (limit) params.set("limit", String(limit));

        const data = await shopifyFetch<{ customers: any[] }>(store, `/customers/search.json?${params}`);
        if (!data.customers.length) return textResponse("No customers found.");

        const list = data.customers.map((c) =>
          `- [${c.id}] ${c.first_name} ${c.last_name} | ${c.email || "no email"} | Phone: ${c.phone || "N/A"} | Orders: ${c.orders_count} | Spent: $${c.total_spent}`
        ).join("\n");

        return textResponse(`${data.customers.length} results:\n\n${list}`);
      }

      case "get_customer_orders": {
        const { customer_id, limit } = args as { customer_id: string; limit?: number };
        const params = new URLSearchParams({ status: "any" });
        if (limit) params.set("limit", String(limit));

        const data = await shopifyFetch<{ orders: any[] }>(store, `/customers/${customer_id}/orders.json?${params}`);
        if (!data.orders.length) return textResponse("No orders found for this customer.");

        const list = data.orders.map((o) =>
          `- [${o.id}] #${o.order_number} | $${o.total_price} ${o.currency} | ${o.financial_status} | ${o.fulfillment_status || "unfulfilled"} | ${o.created_at?.split("T")[0]}`
        ).join("\n");

        return textResponse(`${data.orders.length} orders:\n\n${list}`);
      }

      case "count_customers": {
        const data = await shopifyFetch<{ count: number }>(store, "/customers/count.json");
        return textResponse(`Total customers: ${data.count}`);
      }

      default:
        return errorResponse(`Unknown customer tool: ${name}`);
    }
  } catch (error: any) {
    return errorResponse(`Error in ${name}: ${error.message}`);
  }
}
