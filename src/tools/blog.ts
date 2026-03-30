/**
 * Blog tools: get blog info
 * Registers 1 tool on the McpServer instance.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { GetBlogSchema } from "../schemas/blog.js";
import {
  makeApiRequest,
  buildToolResult,
  handleToolError,
  normalizeSingle,
} from "../services/inblog-client.js";
import type { Blog, JsonApiSingleResponse } from "../types.js";

// ── Tool Registration ─────────────────────────────────────────────────

export function registerBlogTools(server: McpServer): void {
  // ── 1. inblog_get_blog ────────────────────────────────────────────

  server.registerTool(
    "inblog_get_blog",
    {
      title: "Get Blog Info",
      description: [
        "Get blog settings and information (title, description, domain, etc.).",
        "",
        "Args:",
        "  response_format (string, optional): 'markdown' (default) or 'json'",
        "",
        "Returns: Blog details including id, title, description, domain, logo.",
        "",
        "Examples:",
        "  Get blog info: {}",
        '  As JSON: {response_format: "json"}',
        "",
        "Errors: 401 (auth), 500 (server)",
      ].join("\n"),
      inputSchema: GetBlogSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const format = args.response_format ?? "markdown";

        const response = await makeApiRequest<JsonApiSingleResponse<Blog>>({
          method: "GET",
          url: "/blogs/me",
        });

        const blog = normalizeSingle(response.data);

        if (format === "json") {
          return buildToolResult(JSON.stringify({ blog }, null, 2));
        }

        const lines: string[] = [];
        lines.push("# Blog Info");
        lines.push("");
        lines.push(`- **ID**: ${blog.id}`);
        lines.push(`- **Title**: ${blog.title ?? "—"}`);
        lines.push(`- **Description**: ${blog.description ?? "—"}`);
        lines.push(`- **Domain**: ${blog.domain ?? "—"}`);
        if (blog.logo) {
          const logoUrl = typeof blog.logo === "object" && blog.logo !== null && "url" in blog.logo
            ? (blog.logo as { url: string }).url
            : String(blog.logo);
          lines.push(`- **Logo**: ${logoUrl}`);
        }

        // Include any other attributes
        const knownKeys = new Set(["id", "title", "description", "domain", "logo"]);
        for (const [key, value] of Object.entries(blog)) {
          if (!knownKeys.has(key) && value !== null && value !== undefined) {
            lines.push(`- **${key}**: ${typeof value === "object" ? JSON.stringify(value) : String(value)}`);
          }
        }

        return buildToolResult(lines.join("\n"));
      } catch (error) {
        return handleToolError(error);
      }
    }
  );
}
