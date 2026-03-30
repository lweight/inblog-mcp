/**
 * Zod schemas for blog-related tool inputs.
 * All schemas use .strict() to reject unknown fields.
 */

import { z } from "zod";

// ── inblog_get_blog ───────────────────────────────────────────────────

export const GetBlogSchema = z
  .object({
    response_format: z
      .enum(["markdown", "json"])
      .optional()
      .describe("Output format. 'markdown' (default) for human-readable, 'json' for structured data."),
  })
  .strict();
