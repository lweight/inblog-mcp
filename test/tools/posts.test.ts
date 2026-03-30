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
import { registerPostTools } from "../../src/tools/posts.js";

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

function makePostResource(id: string, attrs: Record<string, unknown> = {}) {
  return {
    id,
    type: "posts",
    attributes: {
      title: `Post ${id}`,
      slug: `post-${id}`,
      published: false,
      created_at: "2025-01-01",
      updated_at: "2025-01-02",
      ...attrs,
    },
  };
}

describe("Post 도구 핸들러", () => {
  let handlers: Map<string, ToolHandler>;

  beforeEach(() => {
    vi.clearAllMocks();
    const mock = createMockServer();
    handlers = mock.handlers;
    registerPostTools(mock.server);
  });

  it("6개 핸들러 등록됨", () => {
    expect(handlers.size).toBe(6);
    expect(handlers.has("inblog_list_posts")).toBe(true);
    expect(handlers.has("inblog_get_post")).toBe(true);
    expect(handlers.has("inblog_create_post")).toBe(true);
    expect(handlers.has("inblog_update_post")).toBe(true);
    expect(handlers.has("inblog_publish_post")).toBe(true);
    expect(handlers.has("inblog_delete_post")).toBe(true);
  });

  // ── inblog_list_posts ────────────────────────────────────────────

  describe("inblog_list_posts", () => {
    it("성공 — 게시물 목록 반환", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: [makePostResource("1"), makePostResource("2")],
        meta: { page: 1, total: 2, totalPages: 1 },
      });

      const result = await handlers.get("inblog_list_posts")!({});
      const text = result.content[0].text;

      expect(result.isError).toBeFalsy();
      expect(text).toContain("Posts (2 of 2)");
      expect(text).toContain("Post 1");
      expect(text).toContain("Post 2");
    });

    it("성공 — json 포맷", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: [makePostResource("1")],
        meta: { page: 1, total: 1, totalPages: 1 },
      });

      const result = await handlers.get("inblog_list_posts")!({ response_format: "json" });
      const parsed = JSON.parse(result.content[0].text);

      expect(parsed.posts).toHaveLength(1);
      expect(parsed.pagination).toBeDefined();
    });

    it("페이지네이션 — has_more 표시", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: [makePostResource("1")],
        meta: { page: 1, total: 30, totalPages: 3 },
      });

      const result = await handlers.get("inblog_list_posts")!({});
      expect(result.content[0].text).toContain("more pages available");
    });

    it("filter_published 클라이언트 사이드 필터링", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: [
          makePostResource("1", { published: true }),
          makePostResource("2", { published: false }),
        ],
        meta: { page: 1, total: 2, totalPages: 1 },
      });

      const result = await handlers.get("inblog_list_posts")!({ filter_published: true });
      const text = result.content[0].text;

      expect(text).toContain("Post 1");
      expect(text).not.toContain("Post 2");
    });

    it("filter_published=false → 드래프트만 반환", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: [
          makePostResource("1", { published: true }),
          makePostResource("2", { published: false }),
          makePostResource("3", { published: false }),
        ],
        meta: { page: 1, total: 3, totalPages: 1 },
      });

      const result = await handlers.get("inblog_list_posts")!({ filter_published: false });
      const text = result.content[0].text;

      expect(text).not.toContain("Post 1");
      expect(text).toContain("Post 2");
      expect(text).toContain("Post 3");
    });

    it("filter_published 사용 시 pagination 재구성 검증", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: [
          makePostResource("1", { published: true }),
          makePostResource("2", { published: false }),
          makePostResource("3", { published: true }),
        ],
        meta: { page: 1, total: 3, totalPages: 1 },
      });

      const result = await handlers.get("inblog_list_posts")!({
        filter_published: true,
        response_format: "json",
      });
      const parsed = JSON.parse(result.content[0].text);

      expect(parsed.posts).toHaveLength(2);
      expect(parsed.pagination).toEqual({
        total: 2,
        count: 2,
        page: 1,
        totalPages: 1,
        has_more: false,
      });
    });

    it("GET /posts 호출 확인", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: [],
        meta: { page: 1, total: 0, totalPages: 1 },
      });

      await handlers.get("inblog_list_posts")!({});

      expect(mockMakeApiRequest).toHaveBeenCalledWith(
        expect.objectContaining({ method: "GET", url: "/posts" })
      );
    });

    it("Published/Draft 상태 표시", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: [
          makePostResource("1", { published: true }),
          makePostResource("2", { published: false }),
        ],
        meta: { page: 1, total: 2, totalPages: 1 },
      });

      const result = await handlers.get("inblog_list_posts")!({});
      const text = result.content[0].text;

      expect(text).toContain("Published");
      expect(text).toContain("Draft");
    });

    it("기본 page/limit 값 API 전달 확인", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: [],
        meta: { page: 1, total: 0, totalPages: 1 },
      });

      await handlers.get("inblog_list_posts")!({});

      expect(mockMakeApiRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          params: expect.objectContaining({ page: 1, limit: 20 }),
        })
      );
    });

    it("sort 미지정 시 params에 sort 키 미포함", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: [],
        meta: { page: 1, total: 0, totalPages: 1 },
      });

      await handlers.get("inblog_list_posts")!({});

      const calledWith = mockMakeApiRequest.mock.calls[0][0] as any;
      expect(calledWith.params).not.toHaveProperty("sort");
    });

    it("sort 파라미터 API 전달 확인", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: [],
        meta: { page: 1, total: 0, totalPages: 1 },
      });

      await handlers.get("inblog_list_posts")!({ sort: "-updated_at" });

      expect(mockMakeApiRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          params: expect.objectContaining({ sort: "-updated_at" }),
        })
      );
    });

    it("빈 목록 처리", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: [],
        meta: { page: 1, total: 0, totalPages: 1 },
      });

      const result = await handlers.get("inblog_list_posts")!({});
      expect(result.isError).toBeFalsy();
      expect(result.content[0].text).toContain("Posts (0 of 0)");
    });

    it("API 에러 → isError=true", async () => {
      mockMakeApiRequest.mockRejectedValueOnce(new Error("timeout"));

      const result = await handlers.get("inblog_list_posts")!({});
      expect(result.isError).toBe(true);
    });
  });

  // ── inblog_get_post ──────────────────────────────────────────────

  describe("inblog_get_post", () => {
    it("성공 — 게시물 상세 반환", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makePostResource("abc", {
          title: "My Post",
          content_html: "<p>Hello</p>",
          published: true,
          published_at: "2025-06-01",
        }),
      });

      const result = await handlers.get("inblog_get_post")!({ post_id: "abc" });
      const text = result.content[0].text;

      expect(result.isError).toBeFalsy();
      expect(text).toContain("My Post");
      expect(text).toContain("<p>Hello</p>");
    });

    it("성공 — json 포맷", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makePostResource("abc"),
      });

      const result = await handlers.get("inblog_get_post")!({
        post_id: "abc",
        response_format: "json",
      });
      const parsed = JSON.parse(result.content[0].text);
      expect(parsed.post.id).toBe("abc");
    });

    it("title null → '(no title)' fallback", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: {
          id: "abc",
          type: "posts",
          attributes: { title: null, slug: "s", published: false, created_at: "2025-01-01", updated_at: "2025-01-02" },
        },
      });

      const result = await handlers.get("inblog_get_post")!({ post_id: "abc" });
      expect(result.content[0].text).toContain("(no title)");
    });

    it("meta_title, meta_description, published_at 표시", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makePostResource("abc", {
          meta_title: "SEO Title",
          meta_description: "SEO Desc",
          published: true,
          published_at: "2025-06-01T00:00:00Z",
        }),
      });

      const result = await handlers.get("inblog_get_post")!({ post_id: "abc" });
      const text = result.content[0].text;

      expect(text).toContain("Meta title");
      expect(text).toContain("SEO Title");
      expect(text).toContain("Meta description");
      expect(text).toContain("SEO Desc");
      expect(text).toContain("Published at");
      expect(text).toContain("2025-06-01");
    });

    it("image가 plain string일 때 그대로 표시", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makePostResource("abc", { image: "https://example.com/img.png" }),
      });

      const result = await handlers.get("inblog_get_post")!({ post_id: "abc" });
      const text = result.content[0].text;

      expect(text).toContain("Image");
      expect(text).toContain("https://example.com/img.png");
    });

    it("image가 object일 때 url 추출", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: {
          id: "abc",
          type: "posts",
          attributes: {
            title: "T",
            slug: "s",
            published: false,
            image: { url: "https://cdn.example.com/img.png" },
            created_at: "2025-01-01",
            updated_at: "2025-01-02",
          },
        },
      });

      const result = await handlers.get("inblog_get_post")!({ post_id: "abc" });
      expect(result.content[0].text).toContain("https://cdn.example.com/img.png");
    });

    it("content_html 없으면 Content 섹션 미포함", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makePostResource("abc", { title: "No Content" }),
      });

      const result = await handlers.get("inblog_get_post")!({ post_id: "abc" });
      const text = result.content[0].text;

      expect(text).toContain("No Content");
      expect(text).not.toContain("Content (HTML)");
    });

    it("API URL에 post_id 포함 확인", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makePostResource("xyz-123"),
      });

      await handlers.get("inblog_get_post")!({ post_id: "xyz-123" });

      expect(mockMakeApiRequest).toHaveBeenCalledWith(
        expect.objectContaining({ url: "/posts/xyz-123" })
      );
    });
  });

  // ── inblog_create_post ───────────────────────────────────────────

  describe("inblog_create_post", () => {
    it("성공 — 게시물 생성", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makePostResource("new-1", { title: "New Post", slug: "new-post" }),
      });

      const result = await handlers.get("inblog_create_post")!({
        title: "New Post",
        slug: "new-post",
      });
      const text = result.content[0].text;

      expect(result.isError).toBeFalsy();
      expect(text).toContain("created successfully");
      expect(text).toContain("new-1");
      expect(text).toContain("Draft");
    });

    it("JSON:API 포맷으로 전송 확인", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makePostResource("x"),
      });

      await handlers.get("inblog_create_post")!({
        title: "T",
        slug: "s",
        content_html: "<p>body</p>",
        meta_title: "MT",
      });

      expect(mockMakeApiRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          method: "POST",
          url: "/posts",
          data: {
            data: {
              type: "posts",
              attributes: expect.objectContaining({
                title: "T",
                slug: "s",
                content_html: "<p>body</p>",
                meta_title: "MT",
              }),
            },
          },
        })
      );
    });

    it("optional 필드 undefined → attributes에서 제외", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makePostResource("x"),
      });

      await handlers.get("inblog_create_post")!({ title: "T", slug: "s" });

      const calledWith = mockMakeApiRequest.mock.calls[0][0] as any;
      const attrs = calledWith.data.data.attributes;
      expect(attrs).toEqual({ title: "T", slug: "s" });
      expect(attrs).not.toHaveProperty("content_html");
      expect(attrs).not.toHaveProperty("meta_title");
      expect(attrs).not.toHaveProperty("meta_description");
      expect(attrs).not.toHaveProperty("image");
    });

    it("API 에러 → isError=true", async () => {
      mockMakeApiRequest.mockRejectedValueOnce(new Error("422 validation"));

      const result = await handlers.get("inblog_create_post")!({
        title: "T",
        slug: "s",
      });
      expect(result.isError).toBe(true);
    });
  });

  // ── inblog_update_post ───────────────────────────────────────────

  describe("inblog_update_post", () => {
    it("성공 — 필드 업데이트", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makePostResource("abc", { title: "Updated" }),
      });

      const result = await handlers.get("inblog_update_post")!({
        post_id: "abc",
        title: "Updated",
      });
      const text = result.content[0].text;

      expect(result.isError).toBeFalsy();
      expect(text).toContain("updated successfully");
      expect(text).toContain("title");
    });

    it("업데이트 필드 없으면 에러", async () => {
      const result = await handlers.get("inblog_update_post")!({
        post_id: "abc",
      });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("No fields to update");
    });

    it("복수 필드 업데이트 시 Updated fields 목록", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makePostResource("abc", { title: "New", published: true }),
      });

      const result = await handlers.get("inblog_update_post")!({
        post_id: "abc",
        title: "New",
        slug: "new-slug",
        published: true,
      });
      const text = result.content[0].text;

      expect(text).toContain("Updated fields");
      expect(text).toContain("title");
      expect(text).toContain("slug");
      expect(text).toContain("published");
    });

    it("지정 필드만 attributes에 포함 (나머지 제외)", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makePostResource("abc"),
      });

      await handlers.get("inblog_update_post")!({
        post_id: "abc",
        title: "New Title",
      });

      const calledWith = mockMakeApiRequest.mock.calls[0][0] as any;
      const attrs = calledWith.data.data.attributes;
      expect(attrs).toEqual({ title: "New Title" });
      expect(attrs).not.toHaveProperty("slug");
      expect(attrs).not.toHaveProperty("content_html");
      expect(attrs).not.toHaveProperty("published");
    });

    it("PATCH 메서드 + 정확한 URL 확인", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makePostResource("abc"),
      });

      await handlers.get("inblog_update_post")!({
        post_id: "abc",
        title: "New",
        published: true,
      });

      expect(mockMakeApiRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          method: "PATCH",
          url: "/posts/abc",
        })
      );
    });

    it("API 에러 → isError=true", async () => {
      mockMakeApiRequest.mockRejectedValueOnce(new Error("500 internal"));

      const result = await handlers.get("inblog_update_post")!({
        post_id: "abc",
        title: "X",
      });
      expect(result.isError).toBe(true);
    });
  });

  // ── inblog_publish_post ──────────────────────────────────────────

  describe("inblog_publish_post", () => {
    it("성공 — 게시물 발행", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makePostResource("abc", {
          published: true,
          published_at: "2025-06-01T00:00:00Z",
        }),
      });

      const result = await handlers.get("inblog_publish_post")!({ post_id: "abc" });
      const text = result.content[0].text;

      expect(result.isError).toBeFalsy();
      expect(text).toContain("published successfully");
      expect(text).toContain("2025-06-01");
    });

    it("published_at 없을 때 fallback 텍스트", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makePostResource("abc", { published: true }),
        // published_at not in attributes → undefined
      });

      const result = await handlers.get("inblog_publish_post")!({ post_id: "abc" });
      expect(result.content[0].text).toContain("(server will set)");
    });

    it("PATCH /posts/{id} + published:true 전송 확인", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makePostResource("abc"),
      });

      await handlers.get("inblog_publish_post")!({ post_id: "abc" });

      expect(mockMakeApiRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          method: "PATCH",
          url: "/posts/abc",
          data: {
            data: {
              type: "posts",
              attributes: { published: true },
            },
          },
        })
      );
    });

    it("API 에러 → isError=true", async () => {
      mockMakeApiRequest.mockRejectedValueOnce(new Error("not found"));

      const result = await handlers.get("inblog_publish_post")!({ post_id: "abc" });
      expect(result.isError).toBe(true);
    });
  });

  // ── inblog_delete_post ───────────────────────────────────────────

  describe("inblog_delete_post", () => {
    it("성공 — 게시물 삭제", async () => {
      mockMakeApiRequest.mockResolvedValueOnce(undefined);

      const result = await handlers.get("inblog_delete_post")!({ post_id: "abc" });
      const text = result.content[0].text;

      expect(result.isError).toBeFalsy();
      expect(text).toContain("deleted successfully");
      expect(text).toContain("abc");
    });

    it("DELETE 메서드 + 정확한 URL 확인", async () => {
      mockMakeApiRequest.mockResolvedValueOnce(undefined);

      await handlers.get("inblog_delete_post")!({ post_id: "post-999" });

      expect(mockMakeApiRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          method: "DELETE",
          url: "/posts/post-999",
        })
      );
    });

    it("API 에러 → isError=true", async () => {
      mockMakeApiRequest.mockRejectedValueOnce(new Error("404 not found"));

      const result = await handlers.get("inblog_delete_post")!({ post_id: "abc" });
      expect(result.isError).toBe(true);
    });
  });
});
