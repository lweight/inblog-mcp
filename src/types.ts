/**
 * TypeScript interfaces for inblog API entities
 * Response format follows JSON:API specification (data.attributes structure)
 */

// ── Post ──────────────────────────────────────────────────────────────

export interface CustomScripts {
  head_start_script?: string | null;
  head_end_script?: string | null;
  body_start_script?: string | null;
  body_end_script?: string | null;
  json_ld_script?: string | null;
}

export interface PostAttributes {
  title: string;
  slug: string;
  content_html?: string | null;
  meta_title?: string | null;
  meta_description?: string | null;
  image?: string | null;
  custom_scripts?: CustomScripts | null;
  published?: boolean;
  published_at?: string | null;
  created_at?: string;
  updated_at?: string;
  // Additional fields that may appear
  [key: string]: unknown;
}

export interface Post {
  id: string;
  type: "posts";
  attributes: PostAttributes;
  relationships?: Record<string, unknown>;
}

// ── Tag ───────────────────────────────────────────────────────────────

export interface TagAttributes {
  name: string;
  slug: string;
  description?: string | null;
  created_at?: string;
  updated_at?: string;
  [key: string]: unknown;
}

export interface Tag {
  id: string;
  type: "tags";
  attributes: TagAttributes;
}

// ── Blog ──────────────────────────────────────────────────────────────

export interface BlogAttributes {
  title?: string;
  description?: string;
  domain?: string;
  logo?: string | null;
  [key: string]: unknown;
}

export interface Blog {
  id: string;
  type: "blogs";
  attributes: BlogAttributes;
}

// ── JSON:API Response Wrappers ────────────────────────────────────────

export interface JsonApiSingleResponse<T> {
  data: T;
}

export interface JsonApiListResponse<T> {
  data: T[];
  meta?: PaginationMeta;
}

export interface PaginationMeta {
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
  [key: string]: unknown;
}

// ── Normalized Pagination Info ────────────────────────────────────────

export interface PaginationInfo {
  total: number;
  count: number;
  page: number;
  totalPages: number;
  has_more: boolean;
}

