import { describe, it, expect } from "vitest";
import {
  ListTagsSchema,
  CreateTagSchema,
  AssignTagsSchema,
  DeleteTagSchema,
} from "../../src/schemas/tags.js";

// ── ListTagsSchema ───────────────────────────────────────────────────

describe("ListTagsSchema", () => {
  it("빈 객체 유효 (모두 optional)", () => {
    expect(ListTagsSchema.parse({})).toEqual({});
  });

  it("전체 필드 유효", () => {
    const input = { page: 3, limit: 50, response_format: "json" as const };
    expect(ListTagsSchema.parse(input)).toEqual(input);
  });

  it("page=0 거부 (min 1)", () => {
    expect(() => ListTagsSchema.parse({ page: 0 })).toThrow();
  });

  it("limit=0 거부 (min 1)", () => {
    expect(() => ListTagsSchema.parse({ limit: 0 })).toThrow();
  });

  it("limit=101 거부 (max 100)", () => {
    expect(() => ListTagsSchema.parse({ limit: 101 })).toThrow();
  });

  it("미정의 필드 거부 (strict)", () => {
    expect(() => ListTagsSchema.parse({ search: "foo" })).toThrow();
  });
});

// ── CreateTagSchema ──────────────────────────────────────────────────

describe("CreateTagSchema", () => {
  it("유효한 name + slug", () => {
    const result = CreateTagSchema.parse({ name: "SEO", slug: "seo" });
    expect(result).toEqual({ name: "SEO", slug: "seo" });
  });

  it("name 누락 거부", () => {
    expect(() => CreateTagSchema.parse({ slug: "seo" })).toThrow();
  });

  it("slug 누락 거부", () => {
    expect(() => CreateTagSchema.parse({ name: "SEO" })).toThrow();
  });

  it("빈 name 거부 (min 1)", () => {
    expect(() => CreateTagSchema.parse({ name: "", slug: "s" })).toThrow();
  });

  it("빈 slug 거부 (min 1)", () => {
    expect(() => CreateTagSchema.parse({ name: "N", slug: "" })).toThrow();
  });

  it("미정의 필드 거부 (strict)", () => {
    expect(() =>
      CreateTagSchema.parse({ name: "N", slug: "n", description: "desc" })
    ).toThrow();
  });
});

// ── AssignTagsSchema ─────────────────────────────────────────────────

describe("AssignTagsSchema", () => {
  it("유효한 post_id + tag_ids", () => {
    const result = AssignTagsSchema.parse({
      post_id: "post123",
      tag_ids: ["tag1", "tag2"],
    });
    expect(result.post_id).toBe("post123");
    expect(result.tag_ids).toEqual(["tag1", "tag2"]);
  });

  it("post_id 누락 거부", () => {
    expect(() => AssignTagsSchema.parse({ tag_ids: ["tag1"] })).toThrow();
  });

  it("tag_ids 누락 거부", () => {
    expect(() => AssignTagsSchema.parse({ post_id: "p1" })).toThrow();
  });

  it("빈 tag_ids 배열 거부 (min 1)", () => {
    expect(() =>
      AssignTagsSchema.parse({ post_id: "p1", tag_ids: [] })
    ).toThrow();
  });

  it("잘못된 post_id 형식 거부 (regex)", () => {
    expect(() =>
      AssignTagsSchema.parse({ post_id: "abc/def", tag_ids: ["t1"] })
    ).toThrow();
  });

  it("잘못된 tag_id 형식 거부 (regex)", () => {
    expect(() =>
      AssignTagsSchema.parse({ post_id: "p1", tag_ids: ["tag/bad"] })
    ).toThrow();
  });

  it("미정의 필드 거부 (strict)", () => {
    expect(() =>
      AssignTagsSchema.parse({ post_id: "p1", tag_ids: ["t1"], replace: true })
    ).toThrow();
  });
});

// ── DeleteTagSchema ──────────────────────────────────────────────────

describe("DeleteTagSchema", () => {
  it("유효한 tag_id", () => {
    const result = DeleteTagSchema.parse({ tag_id: "tag123" });
    expect(result.tag_id).toBe("tag123");
  });

  it("tag_id 누락 거부", () => {
    expect(() => DeleteTagSchema.parse({})).toThrow();
  });

  it("잘못된 tag_id 형식 거부", () => {
    expect(() => DeleteTagSchema.parse({ tag_id: "tag!@#" })).toThrow();
  });

  it("미정의 필드 거부 (strict)", () => {
    expect(() =>
      DeleteTagSchema.parse({ tag_id: "tag1", force: true })
    ).toThrow();
  });
});
