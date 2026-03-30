import { describe, it, expect } from "vitest";
import { AxiosError, AxiosHeaders } from "axios";
import {
  buildToolResult,
  buildErrorResult,
  handleApiError,
  handleToolError,
  InblogApiError,
  extractPagination,
  normalizeSingle,
  normalizeList,
} from "../../src/services/inblog-client.js";
import { CHARACTER_LIMIT, REQUEST_TIMEOUT } from "../../src/constants.js";

// ── InblogApiError ───────────────────────────────────────────────────

describe("InblogApiError", () => {
  it("속성 올바르게 설정됨", () => {
    const err = new InblogApiError(401, "Auth failed", "Check key");
    expect(err.status).toBe(401);
    expect(err.message).toBe("Auth failed");
    expect(err.suggestion).toBe("Check key");
  });

  it('name이 "InblogApiError"', () => {
    const err = new InblogApiError(500, "msg", "sug");
    expect(err.name).toBe("InblogApiError");
  });

  it("instanceof Error", () => {
    const err = new InblogApiError(400, "m", "s");
    expect(err).toBeInstanceOf(Error);
  });
});

// ── buildToolResult ──────────────────────────────────────────────────

describe("buildToolResult", () => {
  it("일반 텍스트 반환", () => {
    const result = buildToolResult("hello");
    expect(result).toEqual({
      content: [{ type: "text", text: "hello" }],
      isError: false,
    });
  });

  it("isError=true 전달", () => {
    const result = buildToolResult("error msg", true);
    expect(result.isError).toBe(true);
  });

  it("CHARACTER_LIMIT 이하 미절삭", () => {
    const text = "a".repeat(CHARACTER_LIMIT);
    const result = buildToolResult(text);
    expect(result.content[0].type === "text" && result.content[0].text.length).toBe(CHARACTER_LIMIT);
    expect(result.content[0].type === "text" && result.content[0].text).not.toContain("truncated");
  });

  it("CHARACTER_LIMIT 초과 절삭", () => {
    const text = "a".repeat(CHARACTER_LIMIT + 5000);
    const result = buildToolResult(text);
    const content = result.content[0];
    expect(content.type).toBe("text");
    if (content.type === "text") {
      expect(content.text).toContain("truncated");
      expect(content.text).toContain(String(CHARACTER_LIMIT + 5000));
    }
  });
});

// ── buildErrorResult ─────────────────────────────────────────────────

describe("buildErrorResult", () => {
  it("InblogApiError → 'Error:' + 'Suggestion:' 포맷", () => {
    const err = new InblogApiError(401, "Auth failed", "Check your key");
    const result = buildErrorResult(err);
    expect(result.isError).toBe(true);
    const text = result.content[0];
    expect(text.type).toBe("text");
    if (text.type === "text") {
      expect(text.text).toContain("Error: Auth failed");
      expect(text.text).toContain("Suggestion: Check your key");
    }
  });
});

// ── handleApiError ───────────────────────────────────────────────────

describe("handleApiError", () => {
  /**
   * 실제 AxiosError 인스턴스를 생성하여 instanceof 체크를 통과시킴.
   */
  function makeAxiosError(
    status: number,
    data: unknown,
    code?: string
  ): AxiosError {
    const headers = new AxiosHeaders();
    const config = { headers } as any;
    const response = {
      status,
      statusText: `Status ${status}`,
      headers: {},
      config,
      data,
    };
    return new AxiosError(
      `Request failed with status ${status}`,
      code ?? "ERR_BAD_REQUEST",
      config,
      {},
      response
    );
  }

  // ── AxiosError + response 분기 ──────────────────────────────────

  it("401 → Authentication failed + API key suggestion", () => {
    const err = makeAxiosError(401, { message: "Invalid token" });
    const result = handleApiError(err);
    expect(result.status).toBe(401);
    expect(result.message).toContain("Authentication failed");
    expect(result.message).toContain("Invalid token");
    expect(result.suggestion).toContain("INBLOG_API_KEY");
  });

  it("403 → Permission denied", () => {
    const err = makeAxiosError(403, { message: "Forbidden" });
    const result = handleApiError(err);
    expect(result.status).toBe(403);
    expect(result.message).toContain("Permission denied");
    expect(result.suggestion).toContain("scope");
  });

  it("404 → Resource not found", () => {
    const err = makeAxiosError(404, { message: "Post not found" });
    const result = handleApiError(err);
    expect(result.status).toBe(404);
    expect(result.message).toContain("not found");
    expect(result.suggestion).toContain("resource ID");
  });

  it("422 → Validation error", () => {
    const err = makeAxiosError(422, { message: "slug already exists" });
    const result = handleApiError(err);
    expect(result.status).toBe(422);
    expect(result.message).toContain("Validation error");
    expect(result.suggestion).toContain("title");
    expect(result.suggestion).toContain("slug");
  });

  it("429 → Rate limit exceeded", () => {
    const err = makeAxiosError(429, { message: "Too many requests" });
    const result = handleApiError(err);
    expect(result.status).toBe(429);
    expect(result.message).toContain("Rate limit");
    expect(result.suggestion).toContain("Wait");
  });

  it("500 → inblog server error", () => {
    const err = makeAxiosError(500, { message: "Internal error" });
    const result = handleApiError(err);
    expect(result.status).toBe(500);
    expect(result.message).toContain("server error");
    expect(result.suggestion).toContain("Try again");
  });

  it("503 → inblog server error (500+)", () => {
    const err = makeAxiosError(503, { error: "Service unavailable" });
    const result = handleApiError(err);
    expect(result.status).toBe(503);
    expect(result.message).toContain("server error");
  });

  it("418 → 기타 HTTP 에러 (default)", () => {
    const err = makeAxiosError(418, { message: "I'm a teapot" });
    const result = handleApiError(err);
    expect(result.status).toBe(418);
    expect(result.message).toContain("API error (418)");
    expect(result.suggestion).toContain("request parameters");
  });

  // ── 서버 응답 data 파싱 분기 ────────────────────────────────────

  it("data.message 문자열 → 메시지로 사용", () => {
    const err = makeAxiosError(400, { message: "Bad request" });
    const result = handleApiError(err);
    expect(result.message).toContain("Bad request");
  });

  it("data.error 문자열 → 메시지로 사용 (message 없을 때)", () => {
    const err = makeAxiosError(400, { error: "Something went wrong" });
    const result = handleApiError(err);
    expect(result.message).toContain("Something went wrong");
  });

  it("data가 비구조화 → JSON.stringify fallback", () => {
    const err = makeAxiosError(400, { code: 123, detail: "weird" });
    const result = handleApiError(err);
    expect(result.message).toContain("code");
    expect(result.message).toContain("123");
  });

  // ── AxiosError + ECONNABORTED (timeout) ─────────────────────────

  it("ECONNABORTED → timeout 에러", () => {
    const headers = new AxiosHeaders();
    const config = { headers } as any;
    const err = new AxiosError(
      "timeout exceeded",
      "ECONNABORTED",
      config,
      {}
      // response 없음
    );
    const result = handleApiError(err);
    expect(result.status).toBe(0);
    expect(result.message).toContain("timed out");
    expect(result.suggestion).toContain(String(REQUEST_TIMEOUT / 1000));
  });

  // ── AxiosError + response 없음 + 비-ECONNABORTED ────────────────

  it("ERR_NETWORK (response 없음) → instanceof Error 분기로 처리", () => {
    const headers = new AxiosHeaders();
    const config = { headers } as any;
    const err = new AxiosError(
      "Network Error",
      "ERR_NETWORK",
      config,
      {}
      // response 없음
    );
    const result = handleApiError(err);
    expect(result).toBeInstanceOf(InblogApiError);
    expect(result.status).toBe(0);
    expect(result.message).toBe("Network Error");
    expect(result.suggestion).toContain("unexpected");
  });

  // ── 비-AxiosError 분기 ─────────────────────────────────────────

  it("일반 Error → InblogApiError 변환", () => {
    const result = handleApiError(new Error("network fail"));
    expect(result).toBeInstanceOf(InblogApiError);
    expect(result.status).toBe(0);
    expect(result.message).toBe("network fail");
    expect(result.suggestion).toContain("unexpected");
  });

  it("문자열 에러 → InblogApiError 변환", () => {
    const result = handleApiError("something broke");
    expect(result).toBeInstanceOf(InblogApiError);
    expect(result.status).toBe(0);
    expect(result.message).toBe("something broke");
  });

  it("undefined 에러 → InblogApiError 변환", () => {
    const result = handleApiError(undefined);
    expect(result).toBeInstanceOf(InblogApiError);
    expect(result.status).toBe(0);
  });
});

// ── handleToolError ──────────────────────────────────────────────────

describe("handleToolError", () => {
  it("InblogApiError → isError=true 결과", () => {
    const apiErr = new InblogApiError(401, "Auth failed", "Check API key");
    const result = handleToolError(apiErr);
    expect(result.isError).toBe(true);
    const text = result.content[0];
    expect(text.type).toBe("text");
    if (text.type === "text") {
      expect(text.text).toContain("Auth failed");
      expect(text.text).toContain("Check API key");
    }
  });

  it("일반 Error → isError=true 결과", () => {
    const result = handleToolError(new Error("unexpected"));
    expect(result.isError).toBe(true);
    const text = result.content[0];
    if (text.type === "text") {
      expect(text.text).toContain("unexpected");
    }
  });

  it("문자열 에러 → isError=true 결과", () => {
    const result = handleToolError("oops");
    expect(result.isError).toBe(true);
  });
});

// ── extractPagination ────────────────────────────────────────────────

describe("extractPagination", () => {
  it("meta 있을 때 정상 추출", () => {
    const result = extractPagination(
      { page: 2, total: 50, totalPages: 5 },
      10
    );
    expect(result).toEqual({
      total: 50,
      count: 10,
      page: 2,
      totalPages: 5,
      has_more: true,
    });
  });

  it("마지막 페이지면 has_more=false", () => {
    const result = extractPagination(
      { page: 5, total: 50, totalPages: 5 },
      10
    );
    expect(result.has_more).toBe(false);
  });

  it("meta undefined일 때 기본값", () => {
    const result = extractPagination(undefined, 3);
    expect(result).toEqual({
      total: 3,
      count: 3,
      page: 1,
      totalPages: 1,
      has_more: false,
    });
  });

  it("meta 부분 누락 시 기본값 적용", () => {
    const result = extractPagination({ limit: 20 }, 5);
    expect(result.page).toBe(1);
    expect(result.total).toBe(5);
    expect(result.totalPages).toBe(1);
  });
});

// ── normalizeSingle / normalizeList ──────────────────────────────────

describe("normalizeSingle", () => {
  it("id + attributes 평탄화", () => {
    const resource = {
      id: "123",
      type: "posts" as const,
      attributes: { title: "Hello", slug: "hello" },
    };
    expect(normalizeSingle(resource)).toEqual({
      id: "123",
      title: "Hello",
      slug: "hello",
    });
  });

  it("attributes가 빈 객체일 때", () => {
    const resource = { id: "1", type: "posts" as const, attributes: {} };
    expect(normalizeSingle(resource)).toEqual({ id: "1" });
  });
});

describe("normalizeList", () => {
  it("배열 내 모든 리소스 평탄화", () => {
    const resources = [
      { id: "1", type: "posts" as const, attributes: { title: "A" } },
      { id: "2", type: "posts" as const, attributes: { title: "B" } },
    ];
    const result = normalizeList(resources);
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({ id: "1", title: "A" });
    expect(result[1]).toEqual({ id: "2", title: "B" });
  });

  it("빈 배열 처리", () => {
    expect(normalizeList([])).toEqual([]);
  });
});
