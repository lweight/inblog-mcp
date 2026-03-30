import { describe, it, expect } from "vitest";
import { GetBlogSchema } from "../../src/schemas/blog.js";

describe("GetBlogSchema", () => {
  it("빈 객체 유효", () => {
    expect(GetBlogSchema.parse({})).toEqual({});
  });

  it('response_format="markdown" 유효', () => {
    const result = GetBlogSchema.parse({ response_format: "markdown" });
    expect(result.response_format).toBe("markdown");
  });

  it('response_format="json" 유효', () => {
    const result = GetBlogSchema.parse({ response_format: "json" });
    expect(result.response_format).toBe("json");
  });

  it("잘못된 response_format 거부", () => {
    expect(() => GetBlogSchema.parse({ response_format: "xml" })).toThrow();
  });

  it("미정의 필드 거부 (strict)", () => {
    expect(() => GetBlogSchema.parse({ extra: true })).toThrow();
  });
});
