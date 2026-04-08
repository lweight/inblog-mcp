/**
 * Zod schemas for post-related tool inputs.
 * All schemas use .strict() to reject unknown fields.
 */

import { z } from "zod";

// ── inblog_list_posts ─────────────────────────────────────────────────

export const ListPostsSchema = z
  .object({
    filter_published: z
      .boolean()
      .optional()
      .describe("Filter by published status. true = published only, false = drafts only, omit = all."),
    sort: z
      .enum(["created_at", "-created_at", "updated_at", "-updated_at", "published_at", "-published_at", "title", "-title"])
      .optional()
      .describe("Sort field. Prefix with - for descending. Default: -created_at."),
    page: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe("Page number (1-based). Default: 1."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe("Items per page (1-100). Default: 20."),
    response_format: z
      .enum(["markdown", "json"])
      .optional()
      .describe("Output format. 'markdown' (default) for human-readable, 'json' for structured data."),
  })
  .strict();

// ── inblog_get_post ───────────────────────────────────────────────────

export const GetPostSchema = z
  .object({
    post_id: z
      .string()
      .min(1)
      .regex(/^[a-zA-Z0-9_-]+$/, "Invalid post ID format")
      .describe("The post ID to retrieve."),
    response_format: z
      .enum(["markdown", "json"])
      .optional()
      .describe("Output format. 'markdown' (default) for human-readable, 'json' for structured data."),
  })
  .strict();

// ── inblog_create_post ────────────────────────────────────────────────

export const CreatePostSchema = z
  .object({
    title: z
      .string()
      .min(1)
      .describe("Post title. Required."),
    slug: z
      .string()
      .min(1)
      .describe("URL slug for the post (e.g., 'my-first-post'). Required. Must be unique."),
    content_html: z
      .string()
      .optional()
      .describe("Post body as HTML (TipTap editor format). Optional."),
    meta_title: z
      .string()
      .optional()
      .describe("SEO meta title. Falls back to title if omitted."),
    meta_description: z
      .string()
      .optional()
      .describe("SEO meta description. Recommended 150-160 chars."),
    image: z
      .string()
      .url()
      .optional()
      .describe("Featured image URL. inblog auto-uploads to R2 storage."),
    head_start_script: z
      .string()
      .optional()
      .describe("JavaScript injected at <head> start. Use for hreflang alternate links (e.g., hreflang injection script)."),
    json_ld_script: z
      .string()
      .optional()
      .describe("JSON-LD string for BlogPosting schema. Injected as <script type='application/ld+json'>. Pass the raw JSON object string, not a script tag."),
    faq_json_ld_script: z
      .string()
      .optional()
      .describe("JSON-LD string for FAQPage schema. Automatically wrapped in a <script type='application/ld+json'> injection and stored in head_end_script. Pass the raw JSON object string."),
  })
  .strict();

// ── inblog_update_post ────────────────────────────────────────────────

export const UpdatePostSchema = z
  .object({
    post_id: z
      .string()
      .min(1)
      .regex(/^[a-zA-Z0-9_-]+$/, "Invalid post ID format")
      .describe("The post ID to update."),
    title: z
      .string()
      .min(1)
      .optional()
      .describe("New post title."),
    slug: z
      .string()
      .min(1)
      .optional()
      .describe("New URL slug."),
    content_html: z
      .string()
      .optional()
      .describe("New post body as HTML."),
    meta_title: z
      .string()
      .optional()
      .describe("New SEO meta title."),
    meta_description: z
      .string()
      .optional()
      .describe("New SEO meta description."),
    image: z
      .string()
      .url()
      .optional()
      .describe("New featured image URL."),
    head_start_script: z
      .string()
      .optional()
      .describe("New JavaScript injected at <head> start. Use for hreflang alternate links."),
    json_ld_script: z
      .string()
      .optional()
      .describe("New JSON-LD string for BlogPosting schema. Pass the raw JSON object string, not a script tag."),
    faq_json_ld_script: z
      .string()
      .optional()
      .describe("New JSON-LD string for FAQPage schema. Automatically wrapped in a <script type='application/ld+json'> injection and stored in head_end_script. Pass the raw JSON object string."),
    published: z
      .boolean()
      .optional()
      .describe("Set published status. true = publish, false = unpublish."),
  })
  .strict();

// ── inblog_publish_post ───────────────────────────────────────────────

export const PublishPostSchema = z
  .object({
    post_id: z
      .string()
      .min(1)
      .regex(/^[a-zA-Z0-9_-]+$/, "Invalid post ID format")
      .describe("The post ID to publish."),
  })
  .strict();

// ── inblog_delete_post ────────────────────────────────────────────────

export const DeletePostSchema = z
  .object({
    post_id: z
      .string()
      .min(1)
      .regex(/^[a-zA-Z0-9_-]+$/, "Invalid post ID format")
      .describe("The post ID to delete. This action is irreversible."),
  })
  .strict();
