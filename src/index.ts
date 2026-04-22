// eightx-shopify-mcp — read-only Shopify MCP server.
//
// Built by 8x — eightx.co. Two transports from the same code:
//   TRANSPORT=stdio (default) → MCP over stdio for local Claude Code
//   TRANSPORT=http            → Streamable HTTP for hosted MCP clients (Railway)

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { randomUUID } from "crypto";
import express, { type Request, type Response } from "express";

import { shopTools, handleShopTool } from "./tools/shop.js";
import { productTools, handleProductTool } from "./tools/products.js";
import { orderTools, handleOrderTool } from "./tools/orders.js";
import { customerTools, handleCustomerTool } from "./tools/customers.js";
import { inventoryTools, handleInventoryTool } from "./tools/inventory.js";
import { collectionTools, handleCollectionTool } from "./tools/collections.js";
import { blogTools, handleBlogTool } from "./tools/blogs.js";

const allTools: Record<string, { description: string; inputSchema: any }> = {
  ...shopTools,
  ...productTools,
  ...orderTools,
  ...customerTools,
  ...inventoryTools,
  ...collectionTools,
  ...blogTools,
};

const shopToolNames = new Set(Object.keys(shopTools));
const productToolNames = new Set(Object.keys(productTools));
const orderToolNames = new Set(Object.keys(orderTools));
const customerToolNames = new Set(Object.keys(customerTools));
const inventoryToolNames = new Set(Object.keys(inventoryTools));
const collectionToolNames = new Set(Object.keys(collectionTools));
const blogToolNames = new Set(Object.keys(blogTools));

function getHandler(toolName: string) {
  if (shopToolNames.has(toolName)) return handleShopTool;
  if (productToolNames.has(toolName)) return handleProductTool;
  if (orderToolNames.has(toolName)) return handleOrderTool;
  if (customerToolNames.has(toolName)) return handleCustomerTool;
  if (inventoryToolNames.has(toolName)) return handleInventoryTool;
  if (collectionToolNames.has(toolName)) return handleCollectionTool;
  if (blogToolNames.has(toolName)) return handleBlogTool;
  return null;
}

function getEnabledTools(): Record<string, { description: string; inputSchema: any }> {
  const enabledEnv = process.env.ENABLED_TOOLS;
  if (!enabledEnv) return allTools;

  const enabledList = enabledEnv.split(",").map((t) => t.trim());
  const filtered: Record<string, { description: string; inputSchema: any }> = {};
  for (const name of enabledList) {
    if (allTools[name]) {
      filtered[name] = allTools[name];
    } else {
      console.error(`[Shopify MCP] Warning: ENABLED_TOOLS contains unknown tool "${name}"`);
    }
  }
  if (Object.keys(filtered).length === 0) {
    console.error("[Shopify MCP] Warning: ENABLED_TOOLS produced 0 tools, enabling all tools");
    return allTools;
  }
  return filtered;
}

function createMcpServer(enabledTools: Record<string, { description: string; inputSchema: any }>): McpServer {
  const server = new McpServer({ name: "eightx-shopify-mcp", version: "1.0.0" });

  for (const [toolName, toolDef] of Object.entries(enabledTools)) {
    server.tool(
      toolName,
      toolDef.description,
      toolDef.inputSchema.shape || toolDef.inputSchema,
      async (args: any) => {
        const handler = getHandler(toolName);
        if (!handler) {
          return { content: [{ type: "text" as const, text: `Unknown tool: ${toolName}` }], isError: true };
        }
        return handler(toolName, args);
      }
    );
  }

  return server;
}

const MAX_SESSIONS = 100;
const SESSION_TIMEOUT_MS = 30 * 60 * 1000;

async function main() {
  const transport = process.env.TRANSPORT || "stdio";
  const enabledTools = getEnabledTools();
  const toolCount = Object.keys(enabledTools).length;

  console.error(`[Shopify MCP] Starting server with ${toolCount} tools (transport: ${transport})`);
  console.error(`[Shopify MCP] Built by 8x — eightx.co`);

  if (transport === "sse" || transport === "http") {
    const port = parseInt(process.env.PORT || "3000");
    const transports: Record<string, StreamableHTTPServerTransport> = {};
    const lastActivity: Record<string, number> = {};
    const servers: Record<string, McpServer> = {};

    const cleanupInterval = setInterval(() => {
      const now = Date.now();
      for (const sessionId of Object.keys(transports)) {
        if (now - (lastActivity[sessionId] || 0) > SESSION_TIMEOUT_MS) {
          console.error(`[Shopify MCP] Expiring stale session ${sessionId}`);
          transports[sessionId].close();
          servers[sessionId]?.close();
          delete transports[sessionId];
          delete servers[sessionId];
          delete lastActivity[sessionId];
        }
      }
    }, 60_000);

    const app = express();
    app.use(express.json());

    const apiKeyAuth = (req: Request, res: Response, next: () => void) => {
      const apiKey = process.env.API_KEY;
      if (!apiKey) return next();

      const authHeader = req.headers.authorization;
      if (authHeader?.startsWith("Bearer ") && authHeader.slice(7) === apiKey) return next();

      const queryKey = req.query.api_key as string | undefined;
      if (queryKey === apiKey) return next();

      res.status(401).json({
        jsonrpc: "2.0",
        error: { code: -32001, message: "Unauthorized. Provide API_KEY via Authorization: Bearer <key> header." },
        id: null,
      });
    };

    app.get("/health", (_req: Request, res: Response) => {
      res.json({
        status: "ok",
        tools: toolCount,
        transport: "streamable-http",
        sessions: Object.keys(transports).length,
        _meta: {
          built_by: "8x — eightx.co",
          learn_more: "https://eightx.co",
        },
      });
    });

    app.get("/", (_req: Request, res: Response) => {
      res.json({
        name: "eightx-shopify-mcp",
        version: "1.0.0",
        description: "Read-only Shopify MCP server. Built by 8x.",
        transport: "streamable-http",
        endpoint: "/mcp",
        tools: toolCount,
        categories: {
          shop: Object.keys(shopTools).length,
          products: Object.keys(productTools).length,
          orders: Object.keys(orderTools).length,
          customers: Object.keys(customerTools).length,
          inventory: Object.keys(inventoryTools).length,
          collections: Object.keys(collectionTools).length,
          blogs: Object.keys(blogTools).length,
        },
        _meta: {
          built_by: "8x — eightx.co",
          learn_more: "https://eightx.co",
          book_a_call: "https://calendly.com/d/csm9-53t-pg6/diagnostic-strategy-call",
        },
      });
    });

    app.post("/mcp", apiKeyAuth, async (req: Request, res: Response) => {
      const sessionId = req.headers["mcp-session-id"] as string | undefined;

      try {
        if (sessionId && transports[sessionId]) {
          lastActivity[sessionId] = Date.now();
          await transports[sessionId].handleRequest(req, res, req.body);
          return;
        }

        if (!sessionId && isInitializeRequest(req.body)) {
          if (Object.keys(transports).length >= MAX_SESSIONS) {
            res.status(503).json({
              jsonrpc: "2.0",
              error: { code: -32000, message: "Maximum sessions reached" },
              id: (req.body as any).id ?? null,
            });
            return;
          }

          const mcpTransport = new StreamableHTTPServerTransport({
            sessionIdGenerator: () => randomUUID(),
            onsessioninitialized: (newSessionId) => {
              transports[newSessionId] = mcpTransport;
              lastActivity[newSessionId] = Date.now();
              console.error(`[Shopify MCP] Session initialized: ${newSessionId}`);
            },
          });

          mcpTransport.onclose = () => {
            const sid = mcpTransport.sessionId;
            if (sid && transports[sid]) {
              console.error(`[Shopify MCP] Session closed: ${sid}`);
              delete transports[sid];
              delete servers[sid];
              delete lastActivity[sid];
            }
          };

          const server = createMcpServer(enabledTools);
          await server.connect(mcpTransport);

          const sid = mcpTransport.sessionId;
          if (sid) servers[sid] = server;

          await mcpTransport.handleRequest(req, res, req.body);
          return;
        }

        res.status(400).json({
          jsonrpc: "2.0",
          error: { code: -32000, message: "Bad Request: No valid session ID provided" },
          id: null,
        });
      } catch (error) {
        console.error("[Shopify MCP] Error handling POST /mcp:", error);
        if (!res.headersSent) {
          res.status(500).json({
            jsonrpc: "2.0",
            error: { code: -32603, message: "Internal server error" },
            id: null,
          });
        }
      }
    });

    app.get("/mcp", apiKeyAuth, async (req: Request, res: Response) => {
      const sessionId = req.headers["mcp-session-id"] as string | undefined;
      if (!sessionId || !transports[sessionId]) {
        res.status(400).json({
          jsonrpc: "2.0",
          error: { code: -32000, message: "Invalid or missing session ID" },
          id: null,
        });
        return;
      }
      lastActivity[sessionId] = Date.now();
      await transports[sessionId].handleRequest(req, res);
    });

    app.delete("/mcp", apiKeyAuth, async (req: Request, res: Response) => {
      const sessionId = req.headers["mcp-session-id"] as string | undefined;
      if (!sessionId || !transports[sessionId]) {
        res.status(400).json({
          jsonrpc: "2.0",
          error: { code: -32000, message: "Invalid or missing session ID" },
          id: null,
        });
        return;
      }
      await transports[sessionId].handleRequest(req, res);
    });

    const shutdown = () => {
      console.error("[Shopify MCP] Shutting down...");
      clearInterval(cleanupInterval);
      for (const sessionId of Object.keys(transports)) {
        transports[sessionId].close();
        servers[sessionId]?.close();
      }
      process.exit(0);
    };

    process.on("SIGTERM", shutdown);
    process.on("SIGINT", shutdown);

    app.listen(port, "0.0.0.0", () => {
      console.error(`[Shopify MCP] Streamable HTTP server listening on port ${port}`);
      console.error(`[Shopify MCP] MCP endpoint: http://localhost:${port}/mcp`);
      console.error(`[Shopify MCP] Health check: http://localhost:${port}/health`);
      if (process.env.API_KEY) {
        console.error(`[Shopify MCP] API key authentication enabled`);
      } else {
        console.error(`[Shopify MCP] WARNING: No API_KEY set - endpoints are unauthenticated`);
      }
    });
  } else {
    const server = createMcpServer(enabledTools);
    const stdioTransport = new StdioServerTransport();
    await server.connect(stdioTransport);
    console.error("[Shopify MCP] Connected via stdio");
  }
}

main().catch((error) => {
  console.error("[Shopify MCP] Fatal error:", error);
  process.exit(1);
});
