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

/**
 * Extract the original JSON-LD string from a faqJsonLdToScript wrapper output.
 * Finds the JS string literal between `s.textContent=` and `;document.head.appendChild`,
 * then JSON.parse it (valid because the helper uses JSON.stringify).
 */
function extractInjectedJsonLd(wrapped: string): string {
  const startMarker = "s.textContent=";
  const endMarker = ";document.head.appendChild";
  const start = wrapped.indexOf(startMarker);
  const end = wrapped.indexOf(endMarker, start + startMarker.length);
  if (start === -1 || end === -1) {
    throw new Error("Could not locate textContent literal in wrapper: " + wrapped);
  }
  const literal = wrapped.slice(start + startMarker.length, end);
  return JSON.parse(literal);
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

    it("custom_scripts 있으면 마크다운에 표시 (head_start / json_ld / head_end)", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makePostResource("abc", {
          custom_scripts: {
            head_start_script: "<link rel='alternate' />",
            json_ld_script: '{"@type":"BlogPosting"}',
            head_end_script: "(wrapped FAQ JSON-LD)",
          },
        }),
      });

      const result = await handlers.get("inblog_get_post")!({ post_id: "abc" });
      const text = result.content[0].text;

      expect(text).toContain("head_start_script");
      expect(text).toContain("json_ld_script (BlogPosting)");
      expect(text).toContain("head_end_script (FAQPage)");
    });

    it("custom_scripts 없으면 스크립트 관련 줄 미표시", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makePostResource("abc"),
      });

      const result = await handlers.get("inblog_get_post")!({ post_id: "abc" });
      const text = result.content[0].text;

      expect(text).not.toContain("head_start_script");
      expect(text).not.toContain("json_ld_script");
      expect(text).not.toContain("head_end_script");
    });

    it("custom_scripts가 빈 객체이면 스크립트 줄 미표시", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makePostResource("abc", { custom_scripts: {} }),
      });

      const result = await handlers.get("inblog_get_post")!({ post_id: "abc" });
      const text = result.content[0].text;

      expect(text).not.toContain("head_start_script");
      expect(text).not.toContain("json_ld_script");
      expect(text).not.toContain("head_end_script");
    });

    it("custom_scripts 부분 세팅 — 일부만 표시", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({
        data: makePostResource("abc", {
          custom_scripts: { json_ld_script: '{"@type":"BlogPosting"}' },
        }),
      });

      const result = await handlers.get("inblog_get_post")!({ post_id: "abc" });
      const text = result.content[0].text;

      expect(text).toContain("json_ld_script (BlogPosting)");
      expect(text).not.toContain("head_start_script");
      expect(text).not.toContain("head_end_script");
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

    // ── custom_scripts 처리 (head_start_script, json_ld_script, faq_json_ld_script) ──

    it("스크립트 필드 미제공 시 attributes.custom_scripts 키 부재", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({ data: makePostResource("x") });

      await handlers.get("inblog_create_post")!({ title: "T", slug: "s" });

      const attrs = (mockMakeApiRequest.mock.calls[0][0] as any).data.data.attributes;
      expect(attrs).not.toHaveProperty("custom_scripts");
    });

    it("head_start_script → custom_scripts.head_start_script 그대로 전달", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({ data: makePostResource("x") });

      const raw = "<link rel='alternate' hreflang='en' href='...' />";
      await handlers.get("inblog_create_post")!({
        title: "T",
        slug: "s",
        head_start_script: raw,
      });

      const attrs = (mockMakeApiRequest.mock.calls[0][0] as any).data.data.attributes;
      expect(attrs.custom_scripts).toEqual({ head_start_script: raw });
    });

    it("json_ld_script → custom_scripts.json_ld_script 그대로 전달", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({ data: makePostResource("x") });

      const raw = '{"@context":"https://schema.org","@type":"BlogPosting","headline":"Test"}';
      await handlers.get("inblog_create_post")!({
        title: "T",
        slug: "s",
        json_ld_script: raw,
      });

      const attrs = (mockMakeApiRequest.mock.calls[0][0] as any).data.data.attributes;
      expect(attrs.custom_scripts).toEqual({ json_ld_script: raw });
    });

    it("faq_json_ld_script → JS 래퍼로 감싸서 custom_scripts.head_end_script에 저장 (필드명 변환)", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({ data: makePostResource("x") });

      const raw = '{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question"}]}';
      await handlers.get("inblog_create_post")!({
        title: "T",
        slug: "s",
        faq_json_ld_script: raw,
      });

      const attrs = (mockMakeApiRequest.mock.calls[0][0] as any).data.data.attributes;
      // 핵심: 필드명이 faq_json_ld_script가 아닌 head_end_script로 변환됨
      expect(attrs.custom_scripts).toHaveProperty("head_end_script");
      expect(attrs.custom_scripts).not.toHaveProperty("faq_json_ld_script");

      const wrapped = attrs.custom_scripts.head_end_script as string;
      // 구조적 형태 (이스케이프 내부 포맷에는 의존하지 않음)
      expect(wrapped).toContain("document.createElement('script')");
      expect(wrapped).toContain("application/ld+json");
      expect(wrapped).toContain("document.head.appendChild(s)");
      // round-trip: 래퍼를 파싱해 나온 값이 원본 문자열과 정확히 일치
      expect(extractInjectedJsonLd(wrapped)).toBe(raw);
    });

    it("faq_json_ld_script round-trip — 백슬래시 포함", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({ data: makePostResource("x") });

      // 원본에 백슬래시 1개 포함: {"regex":"a\b"} (5-byte 값 a, \, b)
      const raw = '{"regex":"a\\b"}';
      await handlers.get("inblog_create_post")!({
        title: "T",
        slug: "s",
        faq_json_ld_script: raw,
      });

      const attrs = (mockMakeApiRequest.mock.calls[0][0] as any).data.data.attributes;
      const wrapped = attrs.custom_scripts.head_end_script as string;
      expect(extractInjectedJsonLd(wrapped)).toBe(raw);
    });

    it("faq_json_ld_script round-trip — single quote 포함 (구 버전 버그 regression)", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({ data: makePostResource("x") });

      // JSON 값 안에 single quote — 유효한 JSON이지만 구 버전에서는 깨졌음
      const raw = '{"author":"O\'Brien","title":"It\'s fine"}';
      await handlers.get("inblog_create_post")!({
        title: "T",
        slug: "s",
        faq_json_ld_script: raw,
      });

      const attrs = (mockMakeApiRequest.mock.calls[0][0] as any).data.data.attributes;
      const wrapped = attrs.custom_scripts.head_end_script as string;
      expect(extractInjectedJsonLd(wrapped)).toBe(raw);
    });

    it("faq_json_ld_script round-trip — double quote 이스케이프 포함", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({ data: makePostResource("x") });

      const raw = '{"description":"a \\"quoted\\" word"}';
      await handlers.get("inblog_create_post")!({
        title: "T",
        slug: "s",
        faq_json_ld_script: raw,
      });

      const attrs = (mockMakeApiRequest.mock.calls[0][0] as any).data.data.attributes;
      const wrapped = attrs.custom_scripts.head_end_script as string;
      expect(extractInjectedJsonLd(wrapped)).toBe(raw);
    });

    it("faq_json_ld_script round-trip — 개행 문자 (\\n literal)", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({ data: makePostResource("x") });

      // 실제 개행 문자가 들어간 경우 (JSON-LD 텍스트에 raw newline)
      const raw = '{"description":"line1\nline2"}';
      await handlers.get("inblog_create_post")!({
        title: "T",
        slug: "s",
        faq_json_ld_script: raw,
      });

      const attrs = (mockMakeApiRequest.mock.calls[0][0] as any).data.data.attributes;
      const wrapped = attrs.custom_scripts.head_end_script as string;
      expect(extractInjectedJsonLd(wrapped)).toBe(raw);
    });

    it("faq_json_ld_script round-trip — 유니코드 / 이모지", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({ data: makePostResource("x") });

      const raw = '{"title":"안녕하세요 🎉"}';
      await handlers.get("inblog_create_post")!({
        title: "T",
        slug: "s",
        faq_json_ld_script: raw,
      });

      const attrs = (mockMakeApiRequest.mock.calls[0][0] as any).data.data.attributes;
      const wrapped = attrs.custom_scripts.head_end_script as string;
      expect(extractInjectedJsonLd(wrapped)).toBe(raw);
    });

    it("faq_json_ld_script round-trip — 빈 문자열", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({ data: makePostResource("x") });

      await handlers.get("inblog_create_post")!({
        title: "T",
        slug: "s",
        faq_json_ld_script: "",
      });

      const attrs = (mockMakeApiRequest.mock.calls[0][0] as any).data.data.attributes;
      const wrapped = attrs.custom_scripts.head_end_script as string;
      expect(extractInjectedJsonLd(wrapped)).toBe("");
    });

    it("faq_json_ld_script HTML safety — </script> 시퀀스 포함 시 outer script 조기 종료 방지", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({ data: makePostResource("x") });

      // JSON-LD 값 안에 </script> — HTML에 rendering될 때 outer script 태그를 깨뜨리면 안 됨
      const raw = '{"description":"Use </script> tag"}';
      await handlers.get("inblog_create_post")!({
        title: "T",
        slug: "s",
        faq_json_ld_script: raw,
      });

      const attrs = (mockMakeApiRequest.mock.calls[0][0] as any).data.data.attributes;
      const wrapped = attrs.custom_scripts.head_end_script as string;

      // 래퍼 소스 어디에도 literal </script> 가 없어야 함
      expect(wrapped).not.toContain("</script>");
      expect(wrapped).not.toContain("</");
      // 대신 <\/ 형태로 이스케이프됨
      expect(wrapped).toContain("<\\/script>");
      // round-trip 의미는 유지 (JS 런타임에서는 여전히 원본 JSON-LD 복원)
      expect(extractInjectedJsonLd(wrapped)).toBe(raw);
    });

    it("faq_json_ld_script HTML safety — 여러 개의 </ 시퀀스 모두 이스케이프", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({ data: makePostResource("x") });

      const raw = '{"a":"</b></c></script>"}';
      await handlers.get("inblog_create_post")!({
        title: "T",
        slug: "s",
        faq_json_ld_script: raw,
      });

      const attrs = (mockMakeApiRequest.mock.calls[0][0] as any).data.data.attributes;
      const wrapped = attrs.custom_scripts.head_end_script as string;
      expect(wrapped).not.toContain("</");
      expect(extractInjectedJsonLd(wrapped)).toBe(raw);
    });

    it("3개 스크립트 필드 모두 제공 시 custom_scripts 3키 완성", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({ data: makePostResource("x") });

      // head_start와 json_ld는 그대로 저장, faq는 head_end_script로 래핑되어 저장
      const faqRaw = '{"@type":"FAQPage"}';
      await handlers.get("inblog_create_post")!({
        title: "T",
        slug: "s",
        head_start_script: "<link>",
        json_ld_script: '{"@type":"BlogPosting"}',
        faq_json_ld_script: faqRaw,
      });

      const attrs = (mockMakeApiRequest.mock.calls[0][0] as any).data.data.attributes;
      expect(Object.keys(attrs.custom_scripts).sort()).toEqual([
        "head_end_script",
        "head_start_script",
        "json_ld_script",
      ]);
      expect(attrs.custom_scripts.head_start_script).toBe("<link>");
      expect(attrs.custom_scripts.json_ld_script).toBe('{"@type":"BlogPosting"}');
      expect(extractInjectedJsonLd(attrs.custom_scripts.head_end_script)).toBe(faqRaw);
    });

    it("스크립트 필드와 일반 필드 조합 전송", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({ data: makePostResource("x") });

      await handlers.get("inblog_create_post")!({
        title: "T",
        slug: "s",
        content_html: "<p>body</p>",
        json_ld_script: '{"@type":"BlogPosting"}',
      });

      const attrs = (mockMakeApiRequest.mock.calls[0][0] as any).data.data.attributes;
      expect(attrs).toEqual({
        title: "T",
        slug: "s",
        content_html: "<p>body</p>",
        custom_scripts: { json_ld_script: '{"@type":"BlogPosting"}' },
      });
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

    // ── custom_scripts 처리 ──

    it("스크립트 필드만 단독 업데이트 가능 (다른 필드 없어도 허용)", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({ data: makePostResource("abc") });

      const result = await handlers.get("inblog_update_post")!({
        post_id: "abc",
        json_ld_script: '{"@type":"BlogPosting"}',
      });

      expect(result.isError).toBeFalsy();
      const attrs = (mockMakeApiRequest.mock.calls[0][0] as any).data.data.attributes;
      expect(attrs).toEqual({
        custom_scripts: { json_ld_script: '{"@type":"BlogPosting"}' },
      });
    });

    it("faq_json_ld_script 업데이트도 head_end_script로 변환 + JS 래퍼", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({ data: makePostResource("abc") });

      const raw = '{"@type":"FAQPage"}';
      await handlers.get("inblog_update_post")!({
        post_id: "abc",
        faq_json_ld_script: raw,
      });

      const attrs = (mockMakeApiRequest.mock.calls[0][0] as any).data.data.attributes;
      expect(attrs.custom_scripts).toHaveProperty("head_end_script");
      expect(attrs.custom_scripts).not.toHaveProperty("faq_json_ld_script");
      expect(attrs.custom_scripts.head_end_script).toContain("application/ld+json");
      expect(extractInjectedJsonLd(attrs.custom_scripts.head_end_script)).toBe(raw);
    });

    it("faq_json_ld_script 업데이트도 single quote / </script> 안전", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({ data: makePostResource("abc") });

      const raw = '{"q":"It\'s </script> safe"}';
      await handlers.get("inblog_update_post")!({
        post_id: "abc",
        faq_json_ld_script: raw,
      });

      const attrs = (mockMakeApiRequest.mock.calls[0][0] as any).data.data.attributes;
      const wrapped = attrs.custom_scripts.head_end_script as string;
      expect(wrapped).not.toContain("</");
      expect(extractInjectedJsonLd(wrapped)).toBe(raw);
    });

    it("스크립트 필드 업데이트 시 Updated fields 목록에 custom_scripts 노출", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({ data: makePostResource("abc") });

      const result = await handlers.get("inblog_update_post")!({
        post_id: "abc",
        head_start_script: "<link />",
      });

      expect(result.content[0].text).toContain("custom_scripts");
    });

    it("일반 필드 + 스크립트 필드 조합 업데이트", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({ data: makePostResource("abc") });

      await handlers.get("inblog_update_post")!({
        post_id: "abc",
        title: "New Title",
        head_start_script: "<link />",
      });

      const attrs = (mockMakeApiRequest.mock.calls[0][0] as any).data.data.attributes;
      expect(attrs).toEqual({
        title: "New Title",
        custom_scripts: { head_start_script: "<link />" },
      });
    });

    it("스크립트 필드 undefined 개별 처리 — 제공된 것만 custom_scripts에 포함", async () => {
      mockMakeApiRequest.mockResolvedValueOnce({ data: makePostResource("abc") });

      await handlers.get("inblog_update_post")!({
        post_id: "abc",
        head_start_script: "<a>",
        faq_json_ld_script: '{"@type":"FAQPage"}',
        // json_ld_script 제외
      });

      const attrs = (mockMakeApiRequest.mock.calls[0][0] as any).data.data.attributes;
      expect(attrs.custom_scripts).toHaveProperty("head_start_script");
      expect(attrs.custom_scripts).toHaveProperty("head_end_script");
      expect(attrs.custom_scripts).not.toHaveProperty("json_ld_script");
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
