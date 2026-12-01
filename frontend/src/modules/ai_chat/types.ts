export interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
  report_id: number | null;
  report_filename: string | null;
  action_result?: {
    status: string;
    workout_id?: string;
    workout_name?: string;
    scheduled_date?: string | null;
    summary?: string;
  } | null;
  created_at: string;
}

export interface ChatSession {
  id: number;
  is_active: boolean;
  target_user_id: number | null;
  created_at: string;
  updated_at: string;
  last_message: string | null;
}

export interface ChatResponse {
  message: ChatMessage;
  session_id: number;
  tokens_used_today: number;
  daily_limit: number;
}

export interface AiReport {
  id: number;
  title: string;
  description: string | null;
  filename: string;
  created_at: string;
  expires_at: string | null;
}

export interface TokenUsage {
  used_today: number;
  daily_limit: number;
  is_admin: boolean;
  tokens_in?: number;
  tokens_out?: number;
  requests?: number;
  ai_enabled?: boolean;
  role?: string | null;
}

export interface AiUsageRow {
  user_id: number;
  email: string;
  name?: string | null;
  date: string;
  tokens_in: number;
  tokens_out: number;
  requests: number;
  daily_limit: number;
  percent: number;
}

// ── AI Key management types ───────────────────────────────────────────────────

export type AiProvider = "deepseek" | "openai" | "groq" | "together";

export interface AiProviderKey {
  id: number;
  provider: AiProvider;
  model: string;
  label: string;
  is_active: boolean;
  key_masked: string;
  base_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface AiKeyIn {
  provider: AiProvider;
  api_key: string;
  model: string;
  label: string;
  base_url?: string | null;
}

export interface AiKeyUpdate {
  api_key?: string;
  model?: string;
  label?: string;
  base_url?: string | null;
  is_active?: boolean;
}

/** Platform key that an athlete has been granted access to (from athlete's POV). */
export interface MyAiAccess {
  grant_id: number;
  key_id: number;
  key_label: string;
  key_provider: AiProvider;
  key_model: string;
  granted_at: string;
}

/** Grant record as seen by admin. */
export interface AiGrant {
  id: number;
  athlete_user_id: number;
  athlete_name: string;
  athlete_email: string;
  key_id: number;
  key_label: string;
  key_provider: AiProvider;
  key_model: string;
  granted_at: string;
}
