/**
 * Zod schemas for tag-related tool inputs.
 * All schemas use .strict() to reject unknown fields.
 */

import { z } from "zod";

// ── inblog_list_tags ──────────────────────────────────────────────────

export const ListTagsSchema = z
  .object({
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

// ── inblog_create_tag ─────────────────────────────────────────────────

export const CreateTagSchema = z
  .object({
    name: z
      .string()
      .min(1)
      .describe("Tag display name. Required."),
    slug: z
      .string()
      .min(1)
      .describe("Tag URL slug. Required. Must be unique."),
  })
  .strict();

// ── inblog_assign_tags ────────────────────────────────────────────────

export const AssignTagsSchema = z
  .object({
    post_id: z
      .string()
      .min(1)
      .regex(/^[a-zA-Z0-9_-]+$/, "Invalid post ID format")
      .describe("The post ID to assign tags to."),
    tag_ids: z
      .array(z.string().min(1).regex(/^[a-zA-Z0-9_-]+$/, "Invalid tag ID format"))
      .min(1)
      .describe("Array of tag IDs to assign to the post. Replaces existing tag assignments."),
  })
  .strict();

// ── inblog_delete_tag ─────────────────────────────────────────────────

export const DeleteTagSchema = z
  .object({
    tag_id: z
      .string()
      .min(1)
      .regex(/^[a-zA-Z0-9_-]+$/, "Invalid tag ID format")
      .describe("The tag ID to delete. This action is irreversible."),
  })
  .strict();
