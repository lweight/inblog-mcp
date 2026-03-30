# @lweight/inblog-mcp

## 프로젝트 개요
- **목적**: [inblog.ai](https://inblog.ai) 블로그 플랫폼 API용 MCP 서버
- **회사**: 라이트웨이트(주) (Lightweight Inc.)
- **npm**: `@lweight/inblog-mcp` (public, MIT)
- **GitHub**: `lweight/inblog-mcp`

## 구조

```
src/
├── index.ts              ← 서버 엔트리, 3개 도구 모듈 등록
├── constants.ts          ← API 베이스 URL, 제한값
├── types.ts              ← 공통 타입 정의
├── schemas/              ← Zod 입력 스키마
│   ├── blog.ts
│   ├── posts.ts
│   └── tags.ts
├── services/
│   └── inblog-client.ts  ← HTTP 클라이언트 (axios)
└── tools/                ← MCP 도구 핸들러
    ├── blog.ts           ← inblog_get_blog
    ├── posts.ts          ← list, get, create, update, publish, delete
    └── tags.ts           ← list, create, assign, delete
```

## 요구사항
- Node.js >= 18

## 개발

```bash
npm install          # 의존성 설치
npm run build        # TypeScript 컴파일 (tsc)
npm run dev          # watch 모드
```

## 환경변수
- `INBLOG_API_KEY` (필수) — inblog 대시보드 > Settings > API Keys

## API 특성
- **인증**: Bearer token (`Authorization: Bearer <key>`)
- **응답 형식**: JSON:API spec (`data.attributes` 구조)
- **출력 포맷**: 도구마다 `output_format` 파라미터 지원 (`markdown` | `json`)
- **응답 truncation**: 25,000자 초과 시 자동 잘림 + 안내 메시지
- **타임아웃**: 30초
- **입력 검증**: Zod strict mode (미정의 필드 거부)
- **Tool annotations**: `readOnlyHint`, `destructiveHint`, `idempotentHint` 명시

## 도구 추가 패턴
1. `src/schemas/` — Zod 입력 스키마 정의
2. `src/services/inblog-client.ts` — API 호출 메서드 추가
3. `src/tools/` — 도구 핸들러 작성 (register 함수에 추가)
4. `src/index.ts` — 새 모듈이면 `registerXxxTools(server)` 등록

## 테스트
- MCP Inspector 또는 Claude Code에서 직접 사용하여 검증
- Claude Code 설정: `npx -y @lweight/inblog-mcp` (env에 API 키)

## 배포

```bash
npm publish --access public
```

- `prepublishOnly` 스크립트가 자동으로 빌드 실행
- npm org: `@lweight` (계정: lightweightkr)

## 규칙
- 커밋 메시지: 한국어
- Transport: stdio 전용
- 도구 11개 (Posts 6, Tags 4, Blog 1)
