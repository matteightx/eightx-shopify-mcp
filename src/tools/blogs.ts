import { z } from "zod";
import { shopifyFetch, getStoreDomain, defaultStore } from "../auth.js";
import { textResponse, errorResponse, type ToolResponse } from "../types.js";

const storeParam = z.string().optional().describe("Store alias (e.g. 'store-a'). Defaults to first configured store.");

export const blogTools = {
  list_blogs: {
    description: "List all blogs in the store (each blog is a channel, e.g. 'News', 'Updates').",
    inputSchema: z.object({
      store: storeParam,
    }),
  },

  list_articles: {
    description: "List blog posts (articles) for a specific blog. Returns title, author, published status, and URL.",
    inputSchema: z.object({
      store: storeParam,
      blog_id: z.string().describe("Blog ID to list articles from"),
      limit: z.number().optional().default(50).describe("Number of articles to return (max 250)"),
      published_status: z.enum(["published", "unpublished", "any"]).optional().default("any").describe("Filter by published status"),
      author: z.string().optional().describe("Filter by author name"),
    }),
  },

  get_article: {
    description: "Get full details of a blog article including body content, tags, and SEO fields.",
    inputSchema: z.object({
      store: storeParam,
      blog_id: z.string().describe("Blog ID"),
      article_id: z.string().describe("Article ID"),
    }),
  },

  count_articles: {
    description: "Get a count of articles in a blog, optionally filtered by published status.",
    inputSchema: z.object({
      store: storeParam,
      blog_id: z.string().describe("Blog ID"),
      published_status: z.enum(["published", "unpublished", "any"]).optional().default("any"),
    }),
  },
};

export async function handleBlogTool(
  name: string,
  args: Record<string, unknown>
): Promise<ToolResponse> {
  const store = (args.store as string | undefined) ?? defaultStore;

  try {
    switch (name) {
      case "list_blogs": {
        const data = await shopifyFetch<{ blogs: any[] }>(store, "/blogs.json");
        if (!data.blogs.length) return textResponse("No blogs found.");

        const list = data.blogs.map((b) =>
          `- [${b.id}] ${b.title} | Comments: ${b.commentable} | Handle: ${b.handle}`
        ).join("\n");

        return textResponse(`${data.blogs.length} blogs:\n\n${list}`);
      }

      case "list_articles": {
        const { blog_id, limit, published_status, author } = args as {
          blog_id: string;
          limit?: number;
          published_status?: string;
          author?: string;
        };
        const params = new URLSearchParams();
        if (limit) params.set("limit", String(limit));
        if (published_status && published_status !== "any") params.set("published_status", published_status);
        if (author) params.set("author", author);

        const data = await shopifyFetch<{ articles: any[] }>(store, `/blogs/${blog_id}/articles.json?${params}`);
        if (!data.articles.length) return textResponse("No articles found.");

        const domain = getStoreDomain(store);
        const list = data.articles.map((a) => {
          const status = a.published_at ? "published" : "draft";
          return `- [${a.id}] ${a.title} | Author: ${a.author} | Status: ${status} | Tags: ${a.tags || "none"} | URL: https://${domain}/blogs/${a.blog_id}/${a.handle}`;
        }).join("\n");

        return textResponse(`${data.articles.length} articles:\n\n${list}`);
      }

      case "get_article": {
        const { blog_id, article_id } = args as { blog_id: string; article_id: string };
        const data = await shopifyFetch<{ article: any }>(store, `/blogs/${blog_id}/articles/${article_id}.json`);
        const a = data.article;
        const domain = getStoreDomain(store);

        return textResponse(
          `Article: ${a.title} [ID: ${a.id}]\n` +
          `Blog ID: ${a.blog_id}\n` +
          `Author: ${a.author}\n` +
          `Status: ${a.published_at ? "published" : "draft"}\n` +
          `Published: ${a.published_at || "N/A"}\n` +
          `Tags: ${a.tags || "none"}\n` +
          `Handle: ${a.handle}\n` +
          `URL: https://${domain}/blogs/${a.blog_id}/${a.handle}\n` +
          `SEO Title: ${a.metafields_global_title_tag || "N/A"}\n` +
          `SEO Description: ${a.metafields_global_description_tag || "N/A"}\n\n` +
          `Summary:\n${a.summary_html?.replace(/<[^>]+>/g, "") || "N/A"}\n\n` +
          `Body:\n${a.body_html?.replace(/<[^>]+>/g, "") || "N/A"}`
        );
      }

      case "count_articles": {
        const { blog_id, published_status } = args as { blog_id: string; published_status?: string };
        const params = published_status && published_status !== "any" ? `?published_status=${published_status}` : "";
        const data = await shopifyFetch<{ count: number }>(store, `/blogs/${blog_id}/articles/count.json${params}`);
        return textResponse(`Article count${published_status && published_status !== "any" ? ` (${published_status})` : ""}: ${data.count}`);
      }

      default:
        return errorResponse(`Unknown blog tool: ${name}`);
    }
  } catch (error: any) {
    return errorResponse(`Error in ${name}: ${error.message}`);
  }
}
