/**
 * Post tools: list, get, create, update, publish, delete
 * Registers 6 tools on the McpServer instance.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  ListPostsSchema,
  GetPostSchema,
  CreatePostSchema,
  UpdatePostSchema,
  PublishPostSchema,
  DeletePostSchema,
} from "../schemas/posts.js";
import {
  makeApiRequest,
  buildToolResult,
  handleToolError,
  extractPagination,
  normalizeSingle,
  normalizeList,
} from "../services/inblog-client.js";
import { DEFAULT_PAGE, DEFAULT_LIMIT } from "../constants.js";
import type {
  Post,
  JsonApiSingleResponse,
  JsonApiListResponse,
  PaginationInfo,
} from "../types.js";

// ── Helpers ───────────────────────────────────────────────────────────

/**
 * Wrap a raw JSON-LD string in a JS snippet that injects a
 * <script type="application/ld+json"> tag into document.head.
 * Used to store FAQPage schema in head_end_script.
 *
 * Safe against arbitrary user input:
 * - JSON.stringify produces a valid JS string literal, correctly escaping
 *   quotes, backslashes, newlines, and control characters.
 * - `</` is additionally escaped to `<\/` so the outer <script> tag in the
 *   rendered HTML is not closed prematurely by any `</script>` sequence
 *   embedded in the JSON-LD (e.g., inside a description field).
 */
function faqJsonLdToScript(jsonLd: string): string {
  const jsLiteral = JSON.stringify(jsonLd).replace(/<\//g, "<\\/");
  return `(function(){var s=document.createElement('script');s.type='application/ld+json';s.textContent=${jsLiteral};document.head.appendChild(s)})();`;
}

/**
 * Build the custom_scripts payload from script-related args.
 * Returns undefined if no script fields are provided.
 */
function buildCustomScripts(args: {
  head_start_script?: string;
  json_ld_script?: string;
  faq_json_ld_script?: string;
}): Record<string, string> | undefined {
  const scripts: Record<string, string> = {};
  if (args.head_start_script !== undefined) scripts.head_start_script = args.head_start_script;
  if (args.json_ld_script !== undefined) scripts.json_ld_script = args.json_ld_script;
  if (args.faq_json_ld_script !== undefined) scripts.head_end_script = faqJsonLdToScript(args.faq_json_ld_script);
  return Object.keys(scripts).length > 0 ? scripts : undefined;
}

function formatPostMarkdown(post: Record<string, unknown>): string {
  const lines: string[] = [];
  lines.push(`## ${post.title ?? "(no title)"}`);
  lines.push("");
  lines.push(`- **ID**: ${post.id}`);
  lines.push(`- **Slug**: ${post.slug ?? "—"}`);
  lines.push(`- **Published**: ${post.published ? "Yes" : "No"}`);
  if (post.published_at) lines.push(`- **Published at**: ${post.published_at}`);
  if (post.meta_title) lines.push(`- **Meta title**: ${post.meta_title}`);
  if (post.meta_description) lines.push(`- **Meta description**: ${post.meta_description}`);
  if (post.image) {
    const imageUrl = typeof post.image === "object" && post.image !== null && "url" in post.image
      ? (post.image as { url: string }).url
      : String(post.image);
    lines.push(`- **Image**: ${imageUrl}`);
  }
  const scripts = post.custom_scripts as Record<string, unknown> | null | undefined;
  if (scripts?.head_start_script) lines.push(`- **head_start_script**: (set)`);
  if (scripts?.json_ld_script) lines.push(`- **json_ld_script (BlogPosting)**: (set)`);
  if (scripts?.head_end_script) lines.push(`- **head_end_script (FAQPage)**: (set)`);
  lines.push(`- **Created**: ${post.created_at ?? "—"}`);
  lines.push(`- **Updated**: ${post.updated_at ?? "—"}`);
  return lines.join("\n");
}

function formatPostListMarkdown(posts: Record<string, unknown>[], pagination: PaginationInfo): string {
  const lines: string[] = [];
  lines.push(`# Posts (${pagination.count} of ${pagination.total})`);
  lines.push(`Page ${pagination.page}/${pagination.totalPages}${pagination.has_more ? " — more pages available" : ""}`);
  lines.push("");

  for (const post of posts) {
    const status = post.published ? "Published" : "Draft";
    lines.push(`### ${post.title ?? "(no title)"}`);
    lines.push(`- ID: \`${post.id}\` | Slug: \`${post.slug}\` | ${status}`);
    if (post.published_at) lines.push(`- Published: ${post.published_at}`);
    lines.push("");
  }

  return lines.join("\n");
}

// ── Tool Registration ─────────────────────────────────────────────────

export function registerPostTools(server: McpServer): void {
  // ── 1. inblog_list_posts ──────────────────────────────────────────

  server.registerTool(
    "inblog_list_posts",
    {
      title: "List Posts",
      description: [
        "List blog posts with optional filtering, sorting, and pagination.",
        "",
        "Args:",
        "  filter_published (bool, optional): true=published, false=drafts, omit=all",
        "  sort (string, optional): Sort field (created_at, -created_at, updated_at, -updated_at, published_at, -published_at, title, -title). Default: -created_at",
        "  page (int, optional): Page number, 1-based. Default: 1",
        "  limit (int, optional): Items per page, 1-100. Default: 20",
        "  response_format (string, optional): 'markdown' (default) or 'json'",
        "",
        "Returns: List of posts with id, title, slug, published status, dates.",
        "Includes pagination metadata (total, count, page, totalPages, has_more).",
        "",
        "Examples:",
        "  List all posts: {}",
        "  Published only: {filter_published: true}",
        "  Page 2: {page: 2, limit: 10}",
        "",
        "Errors: 401 (auth), 403 (permission), 500 (server)",
      ].join("\n"),
      inputSchema: ListPostsSchema,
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

        // Note: inblog API ignores the `published` query param entirely,
        // so we fetch all posts and filter client-side.
        const params: Record<string, string | number> = { page, limit };
        if (args.sort) {
          params.sort = args.sort;
        }

        const response = await makeApiRequest<JsonApiListResponse<Post>>({
          method: "GET",
          url: "/posts",
          params,
        });

        let posts = normalizeList(response.data);

        // Client-side filtering: inblog API does not support server-side published filter
        if (args.filter_published !== undefined) {
          posts = posts.filter((p) => p.published === args.filter_published);
        }

        let pagination = extractPagination(response.meta, posts.length);
        // Rebuild pagination after client-side filtering
        if (args.filter_published !== undefined) {
          pagination = {
            total: posts.length,
            count: posts.length,
            page: 1,
            totalPages: 1,
            has_more: false,
          };
        }

        if (format === "json") {
          return buildToolResult(JSON.stringify({ posts, pagination }, null, 2));
        }

        return buildToolResult(formatPostListMarkdown(posts, pagination));
      } catch (error) {
        return handleToolError(error);
      }
    }
  );

  // ── 2. inblog_get_post ────────────────────────────────────────────

  server.registerTool(
    "inblog_get_post",
    {
      title: "Get Post",
      description: [
        "Get a single blog post by ID, including full content, metadata, and tags.",
        "",
        "Args:",
        "  post_id (string, required): The post ID",
        "  response_format (string, optional): 'markdown' (default) or 'json'",
        "",
        "Returns: Full post details including id, title, slug, content_html, meta_title,",
        "meta_description, image, published status, dates, and associated tags.",
        "",
        "Examples:",
        '  Get post: {post_id: "abc123"}',
        '  As JSON: {post_id: "abc123", response_format: "json"}',
        "",
        "Errors: 401 (auth), 404 (not found — check ID), 500 (server)",
      ].join("\n"),
      inputSchema: GetPostSchema,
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

        const response = await makeApiRequest<JsonApiSingleResponse<Post>>({
          method: "GET",
          url: `/posts/${args.post_id}`,
        });

        const post = normalizeSingle(response.data);

        if (format === "json") {
          return buildToolResult(JSON.stringify({ post }, null, 2));
        }

        const lines: string[] = [];
        lines.push(formatPostMarkdown(post));

        if (post.content_html) {
          lines.push("");
          lines.push("### Content (HTML)");
          lines.push("```html");
          lines.push(String(post.content_html));
          lines.push("```");
        }

        return buildToolResult(lines.join("\n"));
      } catch (error) {
        return handleToolError(error);
      }
    }
  );

  // ── 3. inblog_create_post ─────────────────────────────────────────

  server.registerTool(
    "inblog_create_post",
    {
      title: "Create Post",
      description: [
        "Create a new blog post. The post is created as a draft (unpublished).",
        "Use inblog_publish_post to publish it after creation.",
        "",
        "Args:",
        "  title (string, required): Post title",
        "  slug (string, required): URL slug (e.g., 'my-first-post'). Must be unique.",
        "  content_html (string, optional): Post body as HTML (TipTap editor format)",
        "  meta_title (string, optional): SEO meta title. Falls back to title.",
        "  meta_description (string, optional): SEO meta description. Recommended 150-160 chars.",
        "  image (string URL, optional): Featured image URL. inblog auto-uploads to R2 storage.",
        "  head_start_script (string, optional): JavaScript injected at <head> start (e.g., hreflang script).",
        "  json_ld_script (string, optional): Raw JSON-LD for BlogPosting schema (not a script tag).",
        "  faq_json_ld_script (string, optional): Raw JSON-LD for FAQPage schema. Auto-wrapped in <script> injection.",
        "",
        "Returns: Created post with id, title, slug, and status.",
        "",
        "Examples:",
        '  Minimal: {title: "My Post", slug: "my-post"}',
        '  Full: {title: "AI Guide", slug: "ai-guide", content_html: "<p>Hello</p>",',
        '         meta_title: "AI Guide | My Blog", meta_description: "Learn about AI..."}',
        "",
        "Errors: 401 (auth), 422 (validation — check title/slug), 500 (server)",
      ].join("\n"),
      inputSchema: CreatePostSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const attributes: Record<string, unknown> = {
          title: args.title,
          slug: args.slug,
        };
        if (args.content_html !== undefined) attributes.content_html = args.content_html;
        if (args.meta_title !== undefined) attributes.meta_title = args.meta_title;
        if (args.meta_description !== undefined) attributes.meta_description = args.meta_description;
        if (args.image !== undefined) attributes.image = args.image;
        const customScripts = buildCustomScripts(args);
        if (customScripts) attributes.custom_scripts = customScripts;

        const response = await makeApiRequest<JsonApiSingleResponse<Post>>({
          method: "POST",
          url: "/posts",
          data: {
            data: {
              type: "posts",
              attributes,
            },
          },
        });

        const post = normalizeSingle(response.data);

        const lines = [
          "Post created successfully.",
          "",
          `- **ID**: ${post.id}`,
          `- **Title**: ${post.title}`,
          `- **Slug**: ${post.slug}`,
          `- **Status**: Draft (use inblog_publish_post to publish)`,
        ];

        return buildToolResult(lines.join("\n"));
      } catch (error) {
        return handleToolError(error);
      }
    }
  );

  // ── 4. inblog_update_post ─────────────────────────────────────────

  server.registerTool(
    "inblog_update_post",
    {
      title: "Update Post",
      description: [
        "Update an existing blog post. Only specified fields are changed.",
        "",
        "Args:",
        "  post_id (string, required): The post ID to update",
        "  title (string, optional): New post title",
        "  slug (string, optional): New URL slug",
        "  content_html (string, optional): New post body as HTML",
        "  meta_title (string, optional): New SEO meta title",
        "  meta_description (string, optional): New SEO meta description",
        "  image (string URL, optional): New featured image URL",
        "  head_start_script (string, optional): New JavaScript injected at <head> start (e.g., hreflang script)",
        "  json_ld_script (string, optional): New raw JSON-LD for BlogPosting schema (not a script tag)",
        "  faq_json_ld_script (string, optional): New raw JSON-LD for FAQPage schema. Auto-wrapped in <script> injection.",
        "  published (bool, optional): Set published status (true=publish, false=unpublish)",
        "",
        "Returns: Updated post with id, title, slug, and changed fields.",
        "",
        "Examples:",
        '  Update title: {post_id: "abc123", title: "New Title"}',
        '  Update SEO: {post_id: "abc123", meta_title: "SEO Title", meta_description: "..."}',
        '  Unpublish: {post_id: "abc123", published: false}',
        "",
        "Errors: 401 (auth), 404 (not found), 422 (validation), 500 (server)",
      ].join("\n"),
      inputSchema: UpdatePostSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const attributes: Record<string, unknown> = {};
        if (args.title !== undefined) attributes.title = args.title;
        if (args.slug !== undefined) attributes.slug = args.slug;
        if (args.content_html !== undefined) attributes.content_html = args.content_html;
        if (args.meta_title !== undefined) attributes.meta_title = args.meta_title;
        if (args.meta_description !== undefined) attributes.meta_description = args.meta_description;
        if (args.image !== undefined) attributes.image = args.image;
        if (args.published !== undefined) attributes.published = args.published;
        const customScripts = buildCustomScripts(args);
        if (customScripts) attributes.custom_scripts = customScripts;

        if (Object.keys(attributes).length === 0) {
          return buildToolResult("No fields to update. Provide at least one field to change.", true);
        }

        const response = await makeApiRequest<JsonApiSingleResponse<Post>>({
          method: "PATCH",
          url: `/posts/${args.post_id}`,
          data: {
            data: {
              type: "posts",
              attributes,
            },
          },
        });

        const post = normalizeSingle(response.data);
        const updatedFields = Object.keys(attributes).join(", ");

        const lines = [
          "Post updated successfully.",
          "",
          `- **ID**: ${post.id}`,
          `- **Title**: ${post.title}`,
          `- **Slug**: ${post.slug}`,
          `- **Published**: ${post.published ? "Yes" : "No"}`,
          `- **Updated fields**: ${updatedFields}`,
        ];

        return buildToolResult(lines.join("\n"));
      } catch (error) {
        return handleToolError(error);
      }
    }
  );

  // ── 5. inblog_publish_post ────────────────────────────────────────

  server.registerTool(
    "inblog_publish_post",
    {
      title: "Publish Post",
      description: [
        "Publish a draft post. Uses PATCH /posts/{id} with published:true.",
        "Note: published_at is set automatically by the server — cannot be set manually.",
        "",
        "Args:",
        "  post_id (string, required): The post ID to publish",
        "",
        "Returns: Published post with id, title, slug, published_at timestamp.",
        "",
        "Examples:",
        '  {post_id: "abc123"}',
        "",
        "Errors: 401 (auth), 404 (not found), 500 (server)",
      ].join("\n"),
      inputSchema: PublishPostSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        // Use PATCH /posts/{id} with published:true
        // NOT the /publish endpoint which returns 500
        const response = await makeApiRequest<JsonApiSingleResponse<Post>>({
          method: "PATCH",
          url: `/posts/${args.post_id}`,
          data: {
            data: {
              type: "posts",
              attributes: {
                published: true,
              },
            },
          },
        });

        const post = normalizeSingle(response.data);

        const lines = [
          "Post published successfully.",
          "",
          `- **ID**: ${post.id}`,
          `- **Title**: ${post.title}`,
          `- **Slug**: ${post.slug}`,
          `- **Published at**: ${post.published_at ?? "(server will set)"}`,
        ];

        return buildToolResult(lines.join("\n"));
      } catch (error) {
        return handleToolError(error);
      }
    }
  );

  // ── 6. inblog_delete_post ─────────────────────────────────────────

  server.registerTool(
    "inblog_delete_post",
    {
      title: "Delete Post",
      description: [
        "Delete a blog post permanently. This action is irreversible.",
        "",
        "Args:",
        "  post_id (string, required): The post ID to delete",
        "",
        "Returns: Confirmation of deletion with the deleted post ID.",
        "",
        "Examples:",
        '  {post_id: "abc123"}',
        "",
        "Errors: 401 (auth), 404 (not found — already deleted or wrong ID), 500 (server)",
      ].join("\n"),
      inputSchema: DeletePostSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        await makeApiRequest<unknown>({
          method: "DELETE",
          url: `/posts/${args.post_id}`,
        });

        return buildToolResult(
          `Post deleted successfully.\n\n- **Deleted ID**: ${args.post_id}`
        );
      } catch (error) {
        return handleToolError(error);
      }
    }
  );
}
