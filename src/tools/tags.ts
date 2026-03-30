/**
 * Tag tools: list, create, assign, delete
 * Registers 4 tools on the McpServer instance.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  ListTagsSchema,
  CreateTagSchema,
  AssignTagsSchema,
  DeleteTagSchema,
} from "../schemas/tags.js";
import {
  makeApiRequest,
  buildToolResult,
  handleToolError,
  extractPagination,
  normalizeList,
  normalizeSingle,
} from "../services/inblog-client.js";
import { DEFAULT_PAGE, DEFAULT_LIMIT } from "../constants.js";
import type {
  Tag,
  JsonApiSingleResponse,
  JsonApiListResponse,
  PaginationInfo,
} from "../types.js";

// ── Helpers ───────────────────────────────────────────────────────────

function formatTagListMarkdown(tags: Record<string, unknown>[], pagination: PaginationInfo): string {
  const lines: string[] = [];
  lines.push(`# Tags (${pagination.count} of ${pagination.total})`);
  lines.push(`Page ${pagination.page}/${pagination.totalPages}${pagination.has_more ? " — more pages available" : ""}`);
  lines.push("");

  for (const tag of tags) {
    lines.push(`- **${tag.name}** (ID: \`${tag.id}\`, slug: \`${tag.slug}\`)`);
  }

  return lines.join("\n");
}

// ── Tool Registration ─────────────────────────────────────────────────

export function registerTagTools(server: McpServer): void {
  // ── 1. inblog_list_tags ───────────────────────────────────────────

  server.registerTool(
    "inblog_list_tags",
    {
      title: "List Tags",
      description: [
        "List all blog tags with pagination.",
        "",
        "Args:",
        "  page (int, optional): Page number, 1-based. Default: 1",
        "  limit (int, optional): Items per page, 1-100. Default: 20",
        "  response_format (string, optional): 'markdown' (default) or 'json'",
        "",
        "Returns: List of tags with id, name, slug.",
        "Includes pagination metadata (total, count, page, totalPages, has_more).",
        "",
        "Examples:",
        "  List all tags: {}",
        "  As JSON: {response_format: \"json\"}",
        "",
        "Errors: 401 (auth), 500 (server)",
      ].join("\n"),
      inputSchema: ListTagsSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const page = args.page ?? DEFAULT_PAGE;
        const limit = args.limit ?? DEFAULT_LIMIT;
        const format = args.response_format ?? "markdown";

        const response = await makeApiRequest<JsonApiListResponse<Tag>>({
          method: "GET",
          url: "/tags",
          params: { page, limit },
        });

        const tags = normalizeList(response.data);
        const pagination = extractPagination(response.meta, tags.length);

        if (format === "json") {
          return buildToolResult(JSON.stringify({ tags, pagination }, null, 2));
        }

        return buildToolResult(formatTagListMarkdown(tags, pagination));
      } catch (error) {
        return handleToolError(error);
      }
    }
  );

  // ── 2. inblog_create_tag ──────────────────────────────────────────

  server.registerTool(
    "inblog_create_tag",
    {
      title: "Create Tag",
      description: [
        "Create a new blog tag.",
        "",
        "Args:",
        "  name (string, required): Tag display name (e.g., 'Product Update')",
        "  slug (string, required): Tag URL slug (e.g., 'product-update'). Must be unique.",
        "",
        "Returns: Created tag with id, name, slug.",
        "",
        "Examples:",
        '  {name: "SEO", slug: "seo"}',
        '  {name: "Product Update", slug: "product-update"}',
        "",
        "Errors: 401 (auth), 422 (validation — check name/slug uniqueness), 500 (server)",
      ].join("\n"),
      inputSchema: CreateTagSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const response = await makeApiRequest<JsonApiSingleResponse<Tag>>({
          method: "POST",
          url: "/tags",
          data: {
            data: {
              type: "tags",
              attributes: {
                name: args.name,
                slug: args.slug,
              },
            },
          },
        });

        const tag = normalizeSingle(response.data);

        const lines = [
          "Tag created successfully.",
          "",
          `- **ID**: ${tag.id}`,
          `- **Name**: ${tag.name}`,
          `- **Slug**: ${tag.slug}`,
        ];

        return buildToolResult(lines.join("\n"));
      } catch (error) {
        return handleToolError(error);
      }
    }
  );

  // ── 3. inblog_assign_tags ─────────────────────────────────────────

  server.registerTool(
    "inblog_assign_tags",
    {
      title: "Assign Tags to Post",
      description: [
        "Assign tags to a blog post. Replaces any existing tag assignments.",
        "Use inblog_list_tags to find tag IDs first.",
        "",
        "Args:",
        "  post_id (string, required): The post ID to assign tags to",
        "  tag_ids (string[], required): Array of tag IDs to assign. Min 1 tag.",
        "",
        "Returns: Confirmation with post ID and assigned tag IDs.",
        "",
        "Examples:",
        '  {post_id: "post123", tag_ids: ["tag1", "tag2"]}',
        '  {post_id: "post123", tag_ids: ["tag1"]}',
        "",
        "Errors: 401 (auth), 404 (post or tag not found), 422 (validation), 500 (server)",
      ].join("\n"),
      inputSchema: AssignTagsSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        await makeApiRequest<unknown>({
          method: "POST",
          url: `/posts/${args.post_id}/tags`,
          data: {
            data: args.tag_ids.map((id) => ({
              type: "tags",
              id,
            })),
          },
        });

        const lines = [
          "Tags assigned successfully.",
          "",
          `- **Post ID**: ${args.post_id}`,
          `- **Tag IDs**: ${args.tag_ids.join(", ")}`,
          `- **Count**: ${args.tag_ids.length} tag(s)`,
        ];

        return buildToolResult(lines.join("\n"));
      } catch (error) {
        return handleToolError(error);
      }
    }
  );

  // ── 4. inblog_delete_tag ────────────────────────────────────────────

  server.registerTool(
    "inblog_delete_tag",
    {
      title: "Delete Tag",
      description: [
        "Delete a blog tag permanently. This action is irreversible.",
        "",
        "Args:",
        "  tag_id (string, required): The tag ID to delete",
        "",
        "Returns: Confirmation of deletion with the deleted tag ID.",
        "",
        "Examples:",
        '  {tag_id: "12345"}',
        "",
        "Errors: 401 (auth), 404 (not found), 500 (server)",
      ].join("\n"),
      inputSchema: DeleteTagSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        await makeApiRequest<void>({
          method: "DELETE",
          url: `/tags/${args.tag_id}`,
        });

        const lines = [
          "Tag deleted successfully.",
          "",
          `- **Deleted ID**: ${args.tag_id}`,
        ];

        return buildToolResult(lines.join("\n"));
      } catch (error) {
        return handleToolError(error);
      }
    }
  );
}
