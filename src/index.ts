#!/usr/bin/env node

/**
 * inblog MCP Server
 *
 * MCP server for managing blogs on inblog.ai.
 * Provides tools for listing, creating, updating, publishing, and deleting posts,
 * managing tags, and querying blog settings.
 *
 * Transport: stdio (local use with Claude Code)
 * Auth: INBLOG_API_KEY environment variable (Bearer token)
 */

import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, resolve } from "path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerPostTools } from "./tools/posts.js";
import { registerTagTools } from "./tools/tags.js";
import { registerBlogTools } from "./tools/blog.js";

// ── Read version from package.json ────────────────────────────────────

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const pkg = JSON.parse(readFileSync(resolve(__dirname, "..", "package.json"), "utf-8"));

// ── Server Initialization ─────────────────────────────────────────────

const server = new McpServer(
  {
    name: pkg.name,
    version: pkg.version,
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// ── Register All Tools ────────────────────────────────────────────────

registerPostTools(server);   // 6 tools: list, get, create, update, publish, delete
registerTagTools(server);    // 4 tools: list, create, assign, delete
registerBlogTools(server);   // 1 tool:  get_blog

// ── Start Server ──────────────────────────────────────────────────────

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);

  // Log to stderr so it doesn't interfere with stdio MCP protocol on stdout
  console.error("inblog MCP server started (stdio transport)");
}

main().catch((error) => {
  console.error("Failed to start inblog MCP server:", error);
  process.exit(1);
});
