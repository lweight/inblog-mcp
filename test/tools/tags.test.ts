import { describe, it, expect, vi, beforeEach } from "vitest";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

vi.mock("../../src/services/inblog-client.js", async () => {
  const actual = await vi.importActual("../../src/services/inblog-client.js");
  return {
    ...actual,
    makeApiRequest: vi.fn(),
  };
});

import { makeApiRequest } from "../../src/services/inblog-client.js";
import { registerTagTools } from "../../src/tools/tags.js";

const mockMakeApiRequest = vi.mocked(makeApiRequest);

type ToolHandler = (args: Record<string, unknown>) => Promise<{ content: Array<{ type: string; text: string }>; isError?: boolean }>;

function createMockServer() {
  const handlers = new Map<string, ToolHandler>();
  return {
    server: {
      registerTool: vi.fn((name: string, _config: unknown, handler: ToolHandler) => {
        handlers.set(name, handler);
      }),
    } as unknown as McpServer,
    handlers,
  };
}

function makeTagResource(id: string, attrs: Record<string, unknown> = {}) {
  return {
    id,
    type: "tags",
    attributes: {
      name: `Tag ${id}`,
      slug: `tag-${id}`,
      ...attrs,
    },
  };
}

describe("Tag 도구 핸들러", () => {
  let handlers: Map<string, ToolHandler>;

  beforeEach(() => {
    vi.clearAllMocks();
    const mock = createMockServer();
    handlers = mock.handlers;
    registerTagTools(mock.server);
  });

  it("4개 핸들러 등록됨", () => {
    expect(handlers.size).toBe(4);
    expect(handlers.has("inblog_list_tags")).toBe(true);
    expect(handlers.has("inblog_create_tag")).toBe(true);
    expect(handlers.has("inblog_assign_tags")).toBe(true);
    expect(handlers.has("inblog_delete_tag")).toBe(true);
  });

  // ── inblog_list_tags ─────────────────────────────────────────────

  describe("inblog_list_tags", () => {
    it("성공 — 태그 목록 반환", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: [makeTagResource("1"), makeTagResource("2"), makeTagResource("3")],
        meta: { page: 1, total: 3, totalPages: 1 },
      });

      const result = await handlers.get("inblog_list_tags")!({});
      const text = result.content[0].text;

      expect(result.isError).toBeFalsy();
      expect(text).toContain("Tags (3 of 3)");
      expect(text).toContain("Tag 1");
      expect(text).toContain("Tag 2");
      expect(text).toContain("Tag 3");
    });

    it("성공 — json 포맷", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: [makeTagResource("1")],
        meta: { page: 1, total: 1, totalPages: 1 },
      });

      const result = await handlers.get("inblog_list_tags")!({ response_format: "json" });
      const parsed = JSON.parse(result.content[0].text);

      expect(parsed.tags).toHaveLength(1);
      expect(parsed.pagination).toBeDefined();
    });

    it("페이지네이션 파라미터 전달 확인", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: [],
        meta: { page: 3, total: 0, totalPages: 3 },
      });

      await handlers.get("inblog_list_tags")!({ page: 3, limit: 10 });

      expect(mockMakeApiRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          params: { page: 3, limit: 10 },
        })
      );
    });

    it("GET /tags 호출 확인", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: [],
        meta: { page: 1, total: 0, totalPages: 1 },
      });

      await handlers.get("inblog_list_tags")!({});

      expect(mockMakeApiRequest).toHaveBeenCalledWith(
        expect.objectContaining({ method: "GET", url: "/tags" })
      );
    });

    it("빈 태그 목록 처리", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: [],
        meta: { page: 1, total: 0, totalPages: 1 },
      });

      const result = await handlers.get("inblog_list_tags")!({});
      expect(result.isError).toBeFalsy();
      expect(result.content[0].text).toContain("Tags (0 of 0)");
    });

    it("기본 page/limit 값 전달 확인", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: [],
        meta: { page: 1, total: 0, totalPages: 1 },
      });

      await handlers.get("inblog_list_tags")!({});

      expect(mockMakeApiRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          params: { page: 1, limit: 20 },
        })
      );
    });

    it("API 에러 → isError=true", async () => {
      mockMakeApiRequest.mockRejectedValueOnce(new Error("server error"));

      const result = await handlers.get("inblog_list_tags")!({});
      expect(result.isError).toBe(true);
    });
  });

  // ── inblog_create_tag ────────────────────────────────────────────

  describe("inblog_create_tag", () => {
    it("성공 — 태그 생성", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makeTagResource("new-1", { name: "SEO", slug: "seo" }),
      });

      const result = await handlers.get("inblog_create_tag")!({
        name: "SEO",
        slug: "seo",
      });
      const text = result.content[0].text;

      expect(result.isError).toBeFalsy();
      expect(text).toContain("created successfully");
      expect(text).toContain("new-1");
      expect(text).toContain("SEO");
    });

    it("JSON:API 포맷으로 전송 확인", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makeTagResource("x"),
      });

      await handlers.get("inblog_create_tag")!({ name: "Dev", slug: "dev" });

      expect(mockMakeApiRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          method: "POST",
          url: "/tags",
          data: {
            data: {
              type: "tags",
              attributes: { name: "Dev", slug: "dev" },
            },
          },
        })
      );
    });

    it("API 에러 → isError=true", async () => {
      mockMakeApiRequest.mockRejectedValueOnce(new Error("duplicate slug"));

      const result = await handlers.get("inblog_create_tag")!({
        name: "X",
        slug: "x",
      });
      expect(result.isError).toBe(true);
    });
  });

  // ── inblog_assign_tags ───────────────────────────────────────────

  describe("inblog_assign_tags", () => {
    it("성공 — 태그 할당", async () => {
      mockMakeApiRequest.mockResolvedValueOnce(undefined);

      const result = await handlers.get("inblog_assign_tags")!({
        post_id: "post-1",
        tag_ids: ["tag-a", "tag-b"],
      });
      const text = result.content[0].text;

      expect(result.isError).toBeFalsy();
      expect(text).toContain("assigned successfully");
      expect(text).toContain("post-1");
      expect(text).toContain("tag-a");
      expect(text).toContain("tag-b");
      expect(text).toContain("2 tag(s)");
    });

    it("POST /posts/{id}/tags + JSON:API data 전송 확인", async () => {
      mockMakeApiRequest.mockResolvedValueOnce(undefined);

      await handlers.get("inblog_assign_tags")!({
        post_id: "p1",
        tag_ids: ["t1", "t2"],
      });

      expect(mockMakeApiRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          method: "POST",
          url: "/posts/p1/tags",
          data: {
            data: [
              { type: "tags", id: "t1" },
              { type: "tags", id: "t2" },
            ],
          },
        })
      );
    });

    it("API 에러 → isError=true", async () => {
      mockMakeApiRequest.mockRejectedValueOnce(new Error("not found"));

      const result = await handlers.get("inblog_assign_tags")!({
        post_id: "p1",
        tag_ids: ["t1"],
      });
      expect(result.isError).toBe(true);
    });
  });

  // ── inblog_delete_tag ────────────────────────────────────────────

  describe("inblog_delete_tag", () => {
    it("성공 — 태그 삭제", async () => {
      mockMakeApiRequest.mockResolvedValueOnce(undefined);

      const result = await handlers.get("inblog_delete_tag")!({ tag_id: "tag-99" });
      const text = result.content[0].text;

      expect(result.isError).toBeFalsy();
      expect(text).toContain("deleted successfully");
      expect(text).toContain("tag-99");
    });

    it("DELETE /tags/{id} 호출 확인", async () => {
      mockMakeApiRequest.mockResolvedValueOnce(undefined);

      await handlers.get("inblog_delete_tag")!({ tag_id: "tag-abc" });

      expect(mockMakeApiRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          method: "DELETE",
          url: "/tags/tag-abc",
        })
      );
    });

    it("API 에러 → isError=true", async () => {
      mockMakeApiRequest.mockRejectedValueOnce(new Error("404"));

      const result = await handlers.get("inblog_delete_tag")!({ tag_id: "t1" });
      expect(result.isError).toBe(true);
    });
  });
});
