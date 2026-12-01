export interface AcademyCategory {
  id: number;
  name: string;
  slug: string;
  parent_id: number | null;
  description: string | null;
  order: number;
  created_at: string;
}

export type ArticleStatus = "draft" | "published";

export interface ArticleSummary {
  id: number;
  title: string;
  slug: string;
  category_id: number | null;
  tags: string[];
  status: ArticleStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Article extends ArticleSummary {
  body: string;
  source_info: string | null;
  author_id: number | null;
}

export interface ArticleListResponse {
  data: ArticleSummary[];
  meta: { total: number; page: number; per_page: number };
  error: null;
}

export interface CategoryListResponse {
  data: AcademyCategory[];
  error: null;
}

export interface ArticleIn {
  title: string;
  slug: string;
  body: string;
  category_id: number | null;
  tags: string[];
  source_info: string | null;
}

export interface ArticleUpdateIn {
  title?: string;
  slug?: string;
  body?: string;
  category_id?: number | null;
  tags?: string[];
  source_info?: string | null;
}

export interface InstagramAsset {
  id: number;
  asset_type: "slide" | "pdf";
  position: number | null;
  filename: string;
  mime_type: string;
  byte_size: number;
  source_url: string | null;
}

export interface InstagramSlideNote {
  title: string;
  text: string;
}

export interface InstagramPostSummary {
  id: number;
  title: string;
  slug: string;
  caption: string | null;
  category_id: number | null;
  tags: string[];
  status: ArticleStatus;
  source_url: string;
  source_info: string | null;
  slide_count: number;
  cover_asset_id: number | null;
  pdf_asset_id: number | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface InstagramPost extends InstagramPostSummary {
  slide_notes: InstagramSlideNote[];
  slides: InstagramAsset[];
  pdf_asset: InstagramAsset | null;
}

export interface InstagramPostListResponse {
  data: InstagramPostSummary[];
  meta: { total: number; page: number; per_page: number };
  error: null;
}

export interface InstagramPostIn {
  title: string;
  slug: string;
  caption: string | null;
  category_id: number | null;
  tags: string[];
  source_url: string;
  source_info: string | null;
  dom_dump: string | null;
  slide_urls: string[];
  slide_notes: InstagramSlideNote[];
}

export interface InstagramPostImportIn {
  source_url: string;
  category_id: number | null;
  tags: string[];
  source_info: string | null;
}

export interface InstagramPostUpdateIn {
  title?: string;
  slug?: string;
  caption?: string | null;
  category_id?: number | null;
  tags?: string[];
  source_url?: string;
  source_info?: string | null;
  dom_dump?: string | null;
  slide_urls?: string[];
  slide_notes?: InstagramSlideNote[];
}


// ── Documentos (biblioteca de PDFs) ─────────────────────────────────────────

export interface AcademyDocument {
  id: number;
  title: string;
  course: string;
  filename: string;
  mime: string;
  size_bytes: number;
  sha256: string | null;
  summary: string | null;
  tags: string[];
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface AcademyDocumentsResponse {
  items: AcademyDocument[];
  courses: string[];
  total: number;
}
