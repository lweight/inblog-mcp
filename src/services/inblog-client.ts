/**
 * Shared HTTP client for inblog API
 * Handles authentication, error mapping, response normalization, and truncation.
 */

import axios, { AxiosError, AxiosInstance, AxiosRequestConfig } from "axios";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { API_BASE_URL, CHARACTER_LIMIT, REQUEST_TIMEOUT } from "../constants.js";
import type {
  PaginationInfo,
  PaginationMeta,
} from "../types.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

// ── API Client Singleton ──────────────────────────────────────────────

let client: AxiosInstance | null = null;

/**
 * Parse a key from .env file content.
 * Strips surrounding quotes from values.
 */
function parseEnvKey(content: string, keyName: string): string | undefined {
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const eqIdx = trimmed.indexOf("=");
    const name = trimmed.substring(0, eqIdx).trim();
    let value = trimmed.substring(eqIdx + 1).trim();
    // Strip surrounding quotes (single or double)
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (name === keyName) return value;
  }
  return undefined;
}

/**
 * Try to load a key from .env file.
 * Checks: (1) process.cwd(), (2) walks up from the server file location.
 */
function loadKeyFromEnvFile(keyName: string): string | undefined {
  // 1. Check the working directory (where Claude Code launches the server)
  try {
    const content = readFileSync(resolve(process.cwd(), ".env"), "utf-8");
    const value = parseEnvKey(content, keyName);
    if (value) return value;
  } catch {
    // no .env in cwd
  }

  // 2. Walk up from this file's location (up to 10 levels)
  const __filename = fileURLToPath(import.meta.url);
  let dir = dirname(__filename);
  for (let i = 0; i < 10; i++) {
    try {
      const content = readFileSync(resolve(dir, ".env"), "utf-8");
      const value = parseEnvKey(content, keyName);
      if (value) return value;
    } catch {
      // no .env at this level
    }
    const parent = resolve(dir, "..");
    if (parent === dir) break;
    dir = parent;
  }
  return undefined;
}

function getApiKey(): string {
  let key = process.env.INBLOG_API_KEY;
  if (!key) {
    key = loadKeyFromEnvFile("INBLOG_API_KEY");
  }
  if (!key) {
    throw new Error(
      "INBLOG_API_KEY environment variable is not set. " +
        "Set it in your MCP server configuration or .env file."
    );
  }
  return key;
}

export function getClient(): AxiosInstance {
  if (!client) {
    client = axios.create({
      baseURL: API_BASE_URL,
      timeout: REQUEST_TIMEOUT,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${getApiKey()}`,
      },
    });
  }
  return client;
}

// ── API Request Helper ────────────────────────────────────────────────

export async function makeApiRequest<T>(
  config: AxiosRequestConfig
): Promise<T> {
  try {
    const response = await getClient().request<T>(config);
    return response.data;
  } catch (error) {
    throw handleApiError(error);
  }
}

// ── Error Handling ────────────────────────────────────────────────────

export class InblogApiError extends Error {
  status: number;
  suggestion: string;

  constructor(status: number, message: string, suggestion: string) {
    super(message);
    this.name = "InblogApiError";
    this.status = status;
    this.suggestion = suggestion;
  }
}

export function handleApiError(error: unknown): InblogApiError {
  if (error instanceof AxiosError && error.response) {
    const status = error.response.status;
    const data = error.response.data as Record<string, unknown> | undefined;
    const serverMessage =
      typeof data?.message === "string"
        ? data.message
        : typeof data?.error === "string"
          ? data.error
          : JSON.stringify(data);

    switch (status) {
      case 401:
        return new InblogApiError(status, `Authentication failed: ${serverMessage}`,
          "Check that INBLOG_API_KEY is valid. Regenerate from inblog dashboard > Settings > API Keys.");
      case 403:
        return new InblogApiError(status, `Permission denied: ${serverMessage}`,
          "This API key may lack the required scope. Check API key permissions in inblog dashboard.");
      case 404:
        return new InblogApiError(status, `Resource not found: ${serverMessage}`,
          "Verify the resource ID is correct. Use list tools to find valid IDs.");
      case 422:
        return new InblogApiError(status, `Validation error: ${serverMessage}`,
          "Check required fields. Posts need title and slug. Tags need name and slug.");
      case 429:
        return new InblogApiError(status, `Rate limit exceeded: ${serverMessage}`,
          "Wait a moment before retrying. Reduce request frequency.");
      default:
        if (status >= 500) {
          return new InblogApiError(status, `inblog server error (${status}): ${serverMessage}`,
            "This is an inblog server issue. Try again later. If persistent, check inblog status.");
        }
        return new InblogApiError(status, `API error (${status}): ${serverMessage}`,
          "Unexpected error. Check your request parameters.");
    }
  }

  if (error instanceof AxiosError && error.code === "ECONNABORTED") {
    return new InblogApiError(0, "Request timed out",
      `The request took longer than ${REQUEST_TIMEOUT / 1000}s. inblog API may be slow or unreachable.`);
  }

  if (error instanceof Error) {
    return new InblogApiError(0, error.message,
      "An unexpected error occurred. Check network connectivity.");
  }

  return new InblogApiError(0, String(error), "An unknown error occurred.");
}

/**
 * Convert any caught error to an MCP error result.
 * Use in tool catch blocks to avoid repetitive instanceof checks.
 */
export function handleToolError(error: unknown): CallToolResult {
  const apiErr = error instanceof InblogApiError
    ? error
    : handleApiError(error);
  return buildErrorResult(apiErr);
}

// ── Response Formatting ───────────────────────────────────────────────

/**
 * Build a successful MCP tool result with text content.
 */
export function buildToolResult(text: string, isError = false): CallToolResult {
  const truncated = truncateText(text);
  return {
    content: [{ type: "text" as const, text: truncated }],
    isError,
  };
}

/**
 * Build an error MCP tool result.
 */
export function buildErrorResult(error: InblogApiError): CallToolResult {
  const text = `Error: ${error.message}\n\nSuggestion: ${error.suggestion}`;
  return buildToolResult(text, true);
}

/**
 * Truncate text to CHARACTER_LIMIT with notice.
 */
function truncateText(text: string): string {
  if (text.length <= CHARACTER_LIMIT) {
    return text;
  }
  const truncated = text.substring(0, CHARACTER_LIMIT);
  return (
    truncated +
    `\n\n--- Response truncated (${text.length} chars, limit: ${CHARACTER_LIMIT}). Use filters or pagination to reduce response size. ---`
  );
}

// ── Pagination Helper ─────────────────────────────────────────────────

/**
 * Extract normalized pagination info from JSON:API meta.
 */
export function extractPagination(
  meta: PaginationMeta | undefined,
  dataCount: number
): PaginationInfo {
  const page = meta?.page ?? 1;
  const total = meta?.total ?? dataCount;
  const totalPages = meta?.totalPages ?? 1;

  return {
    total,
    count: dataCount,
    page,
    totalPages,
    has_more: page < totalPages,
  };
}

// ── JSON:API Normalization ────────────────────────────────────────────

/**
 * Flatten a JSON:API single resource to a plain object with id.
 */
export function normalizeSingle<T extends { id: string; attributes: Record<string, unknown> }>(
  resource: T
): Record<string, unknown> {
  return {
    id: resource.id,
    ...resource.attributes,
  };
}

/**
 * Flatten a JSON:API resource array to plain objects with id.
 */
export function normalizeList<T extends { id: string; attributes: Record<string, unknown> }>(
  resources: T[]
): Record<string, unknown>[] {
  return resources.map(normalizeSingle);
}
