#!/usr/bin/env node
// One-time Shopify OAuth token generator.
//
// Usage:
//   CLIENT_ID=xxx CLIENT_SECRET=yyy node get-token.mjs
//
// You'll be prompted for the store domain (e.g. example-shop.myshopify.com).
// On success, you'll see an access token starting with "shpat_". Add it to
// your SHOPIFY_STORES env var as `alias:domain:shpat_xxxxxx`.
//
// Built by 8x — eightx.co. License: MIT.

import http from "http";
import { createInterface } from "readline";
import { exec } from "child_process";

const CLIENT_ID = process.env.CLIENT_ID;
const CLIENT_SECRET = process.env.CLIENT_SECRET;
const PORT = 9999;
const REDIRECT_URI = `http://localhost:${PORT}/callback`;
const SCOPES = "read_products,read_orders,read_customers,read_inventory,read_product_listings,read_content,read_locations";

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error("Usage: CLIENT_ID=xxx CLIENT_SECRET=yyy node get-token.mjs");
  process.exit(1);
}

const rl = createInterface({ input: process.stdin, output: process.stdout });

rl.question("Enter store domain (e.g. example-shop.myshopify.com): ", (domain) => {
  domain = domain.trim();
  rl.close();

  const authUrl =
    `https://${domain}/admin/oauth/authorize` +
    `?client_id=${CLIENT_ID}` +
    `&scope=${SCOPES}` +
    `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}` +
    `&grant_options[]=offline`;

  console.log("\nOpening browser for authorization...");
  console.log("If it doesn't open, visit this URL manually:\n");
  console.log(authUrl + "\n");

  // Open browser
  const cmd =
    process.platform === "win32"
      ? `start "" "${authUrl}"`
      : process.platform === "darwin"
      ? `open "${authUrl}"`
      : `xdg-open "${authUrl}"`;
  exec(cmd);

  // Start local server to catch the callback
  const server = http.createServer(async (req, res) => {
    if (!req.url.startsWith("/callback")) return;

    const url = new URL(req.url, `http://localhost:${PORT}`);
    const code = url.searchParams.get("code");

    if (!code) {
      res.end("No code received. Something went wrong.");
      server.close();
      return;
    }

    res.end("<html><body><h2>Success! You can close this tab.</h2></body></html>");

    // Exchange code for token
    try {
      const tokenRes = await fetch(`https://${domain}/admin/oauth/access_token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: CLIENT_ID,
          client_secret: CLIENT_SECRET,
          code,
        }),
      });

      const data = await tokenRes.json();

      if (data.access_token) {
        console.log("✓ Token obtained successfully!\n");
        console.log(`Store:  ${domain}`);
        console.log(`Token:  ${data.access_token}`);
        console.log(`Scope:  ${data.scope}`);
        console.log("\nAdd this to your SHOPIFY_STORES env var as:");
        console.log(`  <alias>:${domain}:${data.access_token}`);
      } else {
        console.error("Failed to get token:", JSON.stringify(data, null, 2));
      }
    } catch (err) {
      console.error("Error exchanging code:", err.message);
    }

    server.close();
  });

  server.listen(PORT, () => {
    console.log(`Waiting for OAuth callback on port ${PORT}...`);
  });
});
