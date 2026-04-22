// Shopify Admin REST API — multi-store client
//
// Configure stores via SHOPIFY_STORES (comma-separated alias:domain:token):
//   SHOPIFY_STORES=store-a:store-a.myshopify.com:shpat_xxx,store-b:store-b.myshopify.com:shpat_yyy

interface StoreConfig {
  domain: string;
  token: string;
  baseUrl: string;
}

const apiVersion = process.env.SHOPIFY_API_VERSION || "2025-01";
const stores = new Map<string, StoreConfig>();

const storesEnv = process.env.SHOPIFY_STORES;

if (!storesEnv) {
  console.error(
    "[Shopify MCP] ERROR: SHOPIFY_STORES is required. Format: alias:domain:token"
  );
  process.exit(1);
}

for (const entry of storesEnv.split(",")) {
  const parts = entry.trim().split(":");
  if (parts.length < 3) {
    console.error(
      `[Shopify MCP] Invalid SHOPIFY_STORES entry (expected alias:domain:token): "${entry}"`
    );
    continue;
  }
  const [alias, domain, ...tokenParts] = parts;
  const token = tokenParts.join(":");
  stores.set(alias, {
    domain,
    token,
    baseUrl: `https://${domain}/admin/api/${apiVersion}`,
  });
}

if (stores.size === 0) {
  console.error("[Shopify MCP] ERROR: No valid stores configured");
  process.exit(1);
}

export const defaultStore = stores.keys().next().value as string;

export function listStores(): string[] {
  return Array.from(stores.keys());
}

export function getStoreDomain(store: string = defaultStore): string {
  return stores.get(store)?.domain ?? "";
}

export async function shopifyFetch<T>(
  store: string,
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const config = stores.get(store);
  if (!config) {
    throw new Error(
      `Unknown store: "${store}". Available stores: ${listStores().join(", ")}`
    );
  }

  const url = `${config.baseUrl}${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      "X-Shopify-Access-Token": config.token,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Shopify API error ${res.status}: ${text}`);
  }

  return res.json() as Promise<T>;
}
