import { describe, it, expect } from "vitest";
import {
  ListPostsSchema,
  GetPostSchema,
  CreatePostSchema,
  UpdatePostSchema,
  PublishPostSchema,
  DeletePostSchema,
} from "../../src/schemas/posts.js";

// ── ListPostsSchema ──────────────────────────────────────────────────

describe("ListPostsSchema", () => {
  it("빈 객체 유효 (모두 optional)", () => {
    expect(ListPostsSchema.parse({})).toEqual({});
  });

  it("전체 필드 유효", () => {
    const input = {
      filter_published: true,
      sort: "-created_at" as const,
      page: 2,
      limit: 50,
      response_format: "json" as const,
    };
    expect(ListPostsSchema.parse(input)).toEqual(input);
  });

  it("page=0 거부 (min 1)", () => {
    expect(() => ListPostsSchema.parse({ page: 0 })).toThrow();
  });

  it("limit=0 거부 (min 1)", () => {
    expect(() => ListPostsSchema.parse({ limit: 0 })).toThrow();
  });

  it("limit=101 거부 (max 100)", () => {
    expect(() => ListPostsSchema.parse({ limit: 101 })).toThrow();
  });

  it("잘못된 sort 값 거부", () => {
    expect(() => ListPostsSchema.parse({ sort: "invalid" })).toThrow();
  });

  it("비정수 page 거부 (.int())", () => {
    expect(() => ListPostsSchema.parse({ page: 1.5 })).toThrow();
  });

  it("비정수 limit 거부 (.int())", () => {
    expect(() => ListPostsSchema.parse({ limit: 10.5 })).toThrow();
  });

  it("경계값: page=1, limit=1, limit=100 유효", () => {
    expect(ListPostsSchema.parse({ page: 1 }).page).toBe(1);
    expect(ListPostsSchema.parse({ limit: 1 }).limit).toBe(1);
    expect(ListPostsSchema.parse({ limit: 100 }).limit).toBe(100);
  });

  it("미정의 필드 거부 (strict)", () => {
    expect(() => ListPostsSchema.parse({ unknown: true })).toThrow();
  });
});

// ── GetPostSchema ────────────────────────────────────────────────────

describe("GetPostSchema", () => {
  it("유효한 post_id", () => {
    const result = GetPostSchema.parse({ post_id: "abc123" });
    expect(result.post_id).toBe("abc123");
  });

  it("post_id 누락 거부", () => {
    expect(() => GetPostSchema.parse({})).toThrow();
  });

  it("빈 post_id 거부 (min 1)", () => {
    expect(() => GetPostSchema.parse({ post_id: "" })).toThrow();
  });

  it("특수문자 post_id 거부 (regex)", () => {
    expect(() => GetPostSchema.parse({ post_id: "abc/123" })).toThrow();
  });

  it("하이픈, 언더스코어 허용", () => {
    const result = GetPostSchema.parse({ post_id: "abc-123_xyz" });
    expect(result.post_id).toBe("abc-123_xyz");
  });

  it("response_format 옵션 유효", () => {
    const result = GetPostSchema.parse({ post_id: "abc", response_format: "json" });
    expect(result.response_format).toBe("json");
  });

  it("미정의 필드 거부 (strict)", () => {
    expect(() => GetPostSchema.parse({ post_id: "abc", extra: true })).toThrow();
  });
});

// ── CreatePostSchema ─────────────────────────────────────────────────

describe("CreatePostSchema", () => {
  it("필수 필드만으로 유효", () => {
    const result = CreatePostSchema.parse({ title: "Hello", slug: "hello" });
    expect(result.title).toBe("Hello");
    expect(result.slug).toBe("hello");
  });

  it("전체 필드 유효", () => {
    const input = {
      title: "AI Guide",
      slug: "ai-guide",
      content_html: "<p>content</p>",
      meta_title: "SEO Title",
      meta_description: "Description here",
      image: "https://example.com/img.png",
    };
    expect(CreatePostSchema.parse(input)).toEqual(input);
  });

  it("title 누락 거부", () => {
    expect(() => CreatePostSchema.parse({ slug: "hello" })).toThrow();
  });

  it("slug 누락 거부", () => {
    expect(() => CreatePostSchema.parse({ title: "Hello" })).toThrow();
  });

  it("빈 title 거부 (min 1)", () => {
    expect(() => CreatePostSchema.parse({ title: "", slug: "hello" })).toThrow();
  });

  it("빈 slug 거부 (min 1)", () => {
    expect(() => CreatePostSchema.parse({ title: "Hello", slug: "" })).toThrow();
  });

  it("image에 잘못된 URL 거부", () => {
    expect(() =>
      CreatePostSchema.parse({ title: "T", slug: "s", image: "not-a-url" })
    ).toThrow();
  });

  it("미정의 필드 거부 (strict)", () => {
    expect(() =>
      CreatePostSchema.parse({ title: "T", slug: "s", unknown: true })
    ).toThrow();
  });
});

// ── UpdatePostSchema ─────────────────────────────────────────────────

describe("UpdatePostSchema", () => {
  it("post_id만으로 유효 (나머지 optional)", () => {
    const result = UpdatePostSchema.parse({ post_id: "abc123" });
    expect(result.post_id).toBe("abc123");
  });

  it("전체 필드 유효", () => {
    const input = {
      post_id: "abc123",
      title: "New Title",
      slug: "new-slug",
      content_html: "<p>updated</p>",
      meta_title: "New Meta",
      meta_description: "New desc",
      image: "https://example.com/new.png",
      published: true,
    };
    expect(UpdatePostSchema.parse(input)).toEqual(input);
  });

  it("post_id 누락 거부", () => {
    expect(() => UpdatePostSchema.parse({ title: "T" })).toThrow();
  });

  it("잘못된 post_id 형식 거부", () => {
    expect(() => UpdatePostSchema.parse({ post_id: "abc/xyz" })).toThrow();
  });

  it("image에 잘못된 URL 거부", () => {
    expect(() =>
      UpdatePostSchema.parse({ post_id: "abc", image: "not-url" })
    ).toThrow();
  });

  it("미정의 필드 거부 (strict)", () => {
    expect(() =>
      UpdatePostSchema.parse({ post_id: "abc", unknown: true })
    ).toThrow();
  });
});

// ── PublishPostSchema ────────────────────────────────────────────────

describe("PublishPostSchema", () => {
  it("유효한 post_id", () => {
    const result = PublishPostSchema.parse({ post_id: "abc123" });
    expect(result.post_id).toBe("abc123");
  });

  it("post_id 누락 거부", () => {
    expect(() => PublishPostSchema.parse({})).toThrow();
  });

  it("잘못된 post_id 형식 거부", () => {
    expect(() => PublishPostSchema.parse({ post_id: "abc/123" })).toThrow();
  });

  it("미정의 필드 거부 (strict)", () => {
    expect(() => PublishPostSchema.parse({ post_id: "abc", extra: 1 })).toThrow();
  });
});

// ── DeletePostSchema ─────────────────────────────────────────────────

describe("DeletePostSchema", () => {
  it("유효한 post_id", () => {
    const result = DeletePostSchema.parse({ post_id: "abc123" });
    expect(result.post_id).toBe("abc123");
  });

  it("post_id 누락 거부", () => {
    expect(() => DeletePostSchema.parse({})).toThrow();
  });

  it("잘못된 post_id 형식 거부", () => {
    expect(() => DeletePostSchema.parse({ post_id: "abc!@#" })).toThrow();
  });

  it("미정의 필드 거부 (strict)", () => {
    expect(() => DeletePostSchema.parse({ post_id: "abc", force: true })).toThrow();
  });
});
