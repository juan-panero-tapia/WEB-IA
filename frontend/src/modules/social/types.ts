export type SocialMediaType = "image" | "video" | "carousel";
export type SocialPostStatus = "draft" | "scheduled" | "published" | "failed";

export interface SocialPost {
  id: number;
  owner_user_id: number;
  network: string;
  caption: string;
  media: string[];
  media_type: SocialMediaType;
  scheduled_for: string | null;
  status: SocialPostStatus;
  published_at: string | null;
  external_id: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
}

export interface SocialPostInput {
  caption: string;
  media: string[];
  media_type: SocialMediaType;
  scheduled_for: string | null;
  publish_now?: boolean;
}

export interface SocialPostUpdateInput {
  caption?: string;
  media?: string[];
  media_type?: SocialMediaType;
  scheduled_for?: string | null;
}
