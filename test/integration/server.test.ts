import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

vi.mock("../../src/services/inblog-client.js", async () => {
  const actual = await vi.importActual("../../src/services/inblog-client.js");
  return {
    ...actual,
    makeApiRequest: vi.fn(),
  };
});

import { makeApiRequest } from "../../src/services/inblog-client.js";
import { registerPostTools } from "../../src/tools/posts.js";
import { registerTagTools } from "../../src/tools/tags.js";
import { registerBlogTools } from "../../src/tools/blog.js";

const mockMakeApiRequest = vi.mocked(makeApiRequest);

let client: Client;
let mcpServer: McpServer;

beforeAll(async () => {
  mcpServer = new McpServer(
    { name: "inblog-test", version: "0.0.0" },
    { capabilities: { tools: {} } }
  );
  registerPostTools(mcpServer);
  registerTagTools(mcpServer);
  registerBlogTools(mcpServer);

  client = new Client({ name: "test-client", version: "1.0" });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([client.connect(ct), mcpServer.connect(st)]);
});

afterAll(async () => {
  await client.close();
});

// ── 도구 등록 검증 ──────────────────────────────────────────────────

describe("도구 등록 검증", () => {
  it("도구 11개 등록", async () => {
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(11);
  });

  it("도구 이름 목록 일치", async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual([
      "inblog_assign_tags",
      "inblog_create_post",
      "inblog_create_tag",
      "inblog_delete_post",
      "inblog_delete_tag",
      "inblog_get_blog",
      "inblog_get_post",
      "inblog_list_posts",
      "inblog_list_tags",
      "inblog_publish_post",
      "inblog_update_post",
    ]);
  });

  it("각 도구에 annotations 존재", async () => {
    const { tools } = await client.listTools();
    for (const tool of tools) {
      expect(tool.annotations).toBeDefined();
      expect(tool.annotations).toHaveProperty("readOnlyHint");
      expect(tool.annotations).toHaveProperty("destructiveHint");
    }
  });
});

// ── 도구 스키마 스냅샷 ──────────────────────────────────────────────

describe("도구 스키마 스냅샷", () => {
  it("inblog_list_posts inputSchema", async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "inblog_list_posts");
    expect(tool!.inputSchema).toMatchSnapshot();
  });

  it("inblog_create_post inputSchema", async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "inblog_create_post");
    expect(tool!.inputSchema).toMatchSnapshot();
  });

  it("inblog_assign_tags inputSchema", async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "inblog_assign_tags");
    expect(tool!.inputSchema).toMatchSnapshot();
  });

  it("inblog_get_blog inputSchema", async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "inblog_get_blog");
    expect(tool!.inputSchema).toMatchSnapshot();
  });
});

// ── MCP 프로토콜 동작 ───────────────────────────────────────────────

describe("MCP 프로토콜 동작", () => {
  it("유효 입력 → 정상 응답", async () => {
    mockMakeApiRequest.mockResolvedValueOnce({
      data: {
        id: "blog-1",
        type: "blogs",
        attributes: { title: "Test Blog", description: "desc" },
      },
    });

    const result = await client.callTool({
      name: "inblog_get_blog",
      arguments: {},
    });

    expect(result.isError).toBeFalsy();
    const text = (result.content as Array<{ type: string; text: string }>)[0].text;
    expect(text).toContain("Test Blog");
  });

  it("Zod 검증 실패 → 에러 응답 (필수 필드 누락)", async () => {
    // create_post requires title and slug
    const result = await client.callTool({
      name: "inblog_create_post",
      arguments: {},
    });

    expect(result.isError).toBe(true);
  });

  it("미정의 필드 → strict mode 거부", async () => {
    const result = await client.callTool({
      name: "inblog_get_blog",
      arguments: { unknown_field: true },
    });

    expect(result.isError).toBe(true);
  });

  it("존재하지 않는 도구 → isError 응답", async () => {
    const result = await client.callTool({
      name: "nonexistent_tool",
      arguments: {},
    });
    expect(result.isError).toBe(true);
    const text = (result.content as Array<{ type: string; text: string }>)[0].text;
    expect(text).toContain("nonexistent_tool");
  });
});

// ── 도구 annotation 검증 ────────────────────────────────────────────

describe("도구 annotation 검증", () => {
  it("readOnly 도구 — inblog_get_blog", async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "inblog_get_blog");
    expect(tool!.annotations!.readOnlyHint).toBe(true);
    expect(tool!.annotations!.destructiveHint).toBe(false);
  });

  it("readOnly 도구 — inblog_list_posts", async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "inblog_list_posts");
    expect(tool!.annotations!.readOnlyHint).toBe(true);
  });

  it("destructive 도구 — inblog_delete_post", async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "inblog_delete_post");
    expect(tool!.annotations!.readOnlyHint).toBe(false);
    expect(tool!.annotations!.destructiveHint).toBe(true);
  });

  it("비-readOnly 도구 — inblog_create_post", async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "inblog_create_post");
    expect(tool!.annotations!.readOnlyHint).toBe(false);
    expect(tool!.annotations!.destructiveHint).toBe(false);
  });

  it("idempotent 도구 — inblog_update_post", async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "inblog_update_post");
    expect(tool!.annotations!.idempotentHint).toBe(true);
  });

  it("destructive 도구 — inblog_delete_tag", async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "inblog_delete_tag");
    expect(tool!.annotations!.readOnlyHint).toBe(false);
    expect(tool!.annotations!.destructiveHint).toBe(true);
  });

  it("readOnly 도구 — inblog_list_tags", async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "inblog_list_tags");
    expect(tool!.annotations!.readOnlyHint).toBe(true);
    expect(tool!.annotations!.destructiveHint).toBe(false);
  });

  it("readOnly + idempotent 도구 — inblog_get_post", async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "inblog_get_post");
    expect(tool!.annotations!.readOnlyHint).toBe(true);
    expect(tool!.annotations!.idempotentHint).toBe(true);
    expect(tool!.annotations!.destructiveHint).toBe(false);
  });

  it("비-readOnly + idempotent 도구 — inblog_publish_post", async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "inblog_publish_post");
    expect(tool!.annotations!.readOnlyHint).toBe(false);
    expect(tool!.annotations!.idempotentHint).toBe(true);
    expect(tool!.annotations!.destructiveHint).toBe(false);
  });

  it("비-readOnly + idempotent 도구 — inblog_assign_tags", async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "inblog_assign_tags");
    expect(tool!.annotations!.readOnlyHint).toBe(false);
    expect(tool!.annotations!.idempotentHint).toBe(true);
    expect(tool!.annotations!.destructiveHint).toBe(false);
  });

  it("비-idempotent 도구 — inblog_create_tag", async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "inblog_create_tag");
    expect(tool!.annotations!.readOnlyHint).toBe(false);
    expect(tool!.annotations!.idempotentHint).toBe(false);
    expect(tool!.annotations!.destructiveHint).toBe(false);
  });
});
