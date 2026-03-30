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
import { registerBlogTools } from "../../src/tools/blog.js";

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

describe("inblog_get_blog 핸들러", () => {
  let handlers: Map<string, ToolHandler>;

  beforeEach(() => {
    vi.clearAllMocks();
    const mock = createMockServer();
    handlers = mock.handlers;
    registerBlogTools(mock.server);
  });

  it("핸들러 등록됨", () => {
    expect(handlers.has("inblog_get_blog")).toBe(true);
  });

  it("성공 — markdown 포맷", async () => {
    mockMakeApiRequest.mockResolvedValueOnce({
      data: {
        id: "blog-1",
        type: "blogs",
        attributes: {
          title: "My Blog",
          description: "A test blog",
          domain: "myblog.inblog.ai",
        },
      },
    });

    const handler = handlers.get("inblog_get_blog")!;
    const result = await handler({});
    const text = result.content[0].text;

    expect(result.isError).toBeFalsy();
    expect(text).toContain("Blog Info");
    expect(text).toContain("blog-1");
    expect(text).toContain("My Blog");
    expect(text).toContain("myblog.inblog.ai");
  });

  it("성공 — json 포맷", async () => {
    mockMakeApiRequest.mockResolvedValueOnce({
      data: {
        id: "blog-1",
        type: "blogs",
        attributes: { title: "My Blog", description: "desc" },
      },
    });

    const handler = handlers.get("inblog_get_blog")!;
    const result = await handler({ response_format: "json" });
    const parsed = JSON.parse(result.content[0].text);

    expect(parsed.blog.id).toBe("blog-1");
    expect(parsed.blog.title).toBe("My Blog");
  });

  it("title/description/domain null → '—' fallback", async () => {
    mockMakeApiRequest.mockResolvedValueOnce({
      data: {
        id: "blog-1",
        type: "blogs",
        attributes: { title: null, description: null, domain: null },
      },
    });

    const result = await handlers.get("inblog_get_blog")!({});
    const text = result.content[0].text;

    // "—" appears 3 times for null title, description, domain
    const dashes = (text.match(/—/g) || []).length;
    expect(dashes).toBeGreaterThanOrEqual(3);
  });

  it("logo가 문자열일 때 표시", async () => {
    mockMakeApiRequest.mockResolvedValueOnce({
      data: {
        id: "blog-1",
        type: "blogs",
        attributes: { title: "B", logo: "https://example.com/logo.png" },
      },
    });

    const result = await handlers.get("inblog_get_blog")!({});
    expect(result.content[0].text).toContain("Logo");
    expect(result.content[0].text).toContain("https://example.com/logo.png");
  });

  it("logo가 object일 때 url 추출", async () => {
    mockMakeApiRequest.mockResolvedValueOnce({
      data: {
        id: "blog-1",
        type: "blogs",
        attributes: { title: "B", logo: { url: "https://cdn.example.com/logo.png" } },
      },
    });

    const result = await handlers.get("inblog_get_blog")!({});
    expect(result.content[0].text).toContain("https://cdn.example.com/logo.png");
  });

  it("추가 attributes (string) → String() 출력", async () => {
    mockMakeApiRequest.mockResolvedValueOnce({
      data: {
        id: "blog-1",
        type: "blogs",
        attributes: { title: "B", custom_field: "custom_value" },
      },
    });

    const result = await handlers.get("inblog_get_blog")!({});
    expect(result.content[0].text).toContain("custom_field");
    expect(result.content[0].text).toContain("custom_value");
  });

  it("추가 attributes (object) → JSON.stringify 출력", async () => {
    mockMakeApiRequest.mockResolvedValueOnce({
      data: {
        id: "blog-1",
        type: "blogs",
        attributes: { title: "B", settings: { theme: "dark", lang: "ko" } },
      },
    });

    const result = await handlers.get("inblog_get_blog")!({});
    const text = result.content[0].text;
    expect(text).toContain("settings");
    expect(text).toContain("theme");
    expect(text).toContain("dark");
  });

  it("API 호출 URL '/blogs/me' 확인", async () => {
    mockMakeApiRequest.mockResolvedValueOnce({
      data: { id: "b1", type: "blogs", attributes: { title: "B" } },
    });

    await handlers.get("inblog_get_blog")!({});

    expect(mockMakeApiRequest).toHaveBeenCalledWith(
      expect.objectContaining({ method: "GET", url: "/blogs/me" })
    );
  });

  it("API 에러 → isError=true", async () => {
    mockMakeApiRequest.mockRejectedValueOnce(new Error("Network error"));

    const handler = handlers.get("inblog_get_blog")!;
    const result = await handler({});

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Network error");
  });
});
