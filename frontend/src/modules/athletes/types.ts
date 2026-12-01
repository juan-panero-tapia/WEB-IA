export type AthleteRole = "athlete" | "analyst" | "self_coached" | "coach" | "admin";

export interface AthleteProfile {
  user_id: number;
  email: string;
  role: AthleteRole;
  is_active: boolean;
  access_expires_at: string | null;
  is_trial: boolean;
  first_name: string;
  last_name: string;
  birth_date: string | null;
  phone: string | null;
  bio: string | null;
  ftp_watts: number | null;
  cp_watts: number | null;
  frc_joules: number | null;
  max_heart_rate: number | null;
  power_zones: TrainingZone[] | null;
  hr_zones: TrainingZone[] | null;
  ai_enabled: boolean;
  ai_daily_token_limit: number;
  ai_tokens_used_today?: number | null;
  created_at: string;
}

export interface TrainingZone {
  zone: number;
  from_value: number;
  to_value: number | null;
}

export interface UpdateTrainingMetricsBody {
  ftp_watts?: number | null;
  cp_watts?: number | null;
  frc_joules?: number | null;
  max_heart_rate?: number | null;
  power_zones?: TrainingZone[] | null;
  hr_zones?: TrainingZone[] | null;
}

export interface UserPermission {
  user_id: number;
  features: Record<string, boolean>;
}

export interface AthleteListResponse {
  data: AthleteProfile[];
  meta: { total: number; page: number; per_page: number };
  error: null;
}

export interface CreateAthleteBody {
  email: string;
  password: string;
  first_name: string;
  last_name: string;
  birth_date?: string | null;
  phone?: string | null;
  ftp_watts?: number | null;
}

export interface UpdateAthleteBody {
  first_name?: string;
  last_name?: string;
  birth_date?: string | null;
  phone?: string | null;
  bio?: string | null;
  ftp_watts?: number | null;
  cp_watts?: number | null;
  frc_joules?: number | null;
  max_heart_rate?: number | null;
  power_zones?: TrainingZone[] | null;
  hr_zones?: TrainingZone[] | null;
  ai_enabled?: boolean;
  ai_daily_token_limit?: number;
}

export interface FullProfile {
  user_id: number;
  email: string;
  role: AthleteRole;
  is_active: boolean;
  personal: {
    first_name: string;
    last_name: string;
    birth_date: string | null;
    phone: string | null;
    bio: string | null;
  };
  sport: {
    ftp_watts: number | null;
    cp_watts: number | null;
    frc_joules: number | null;
    max_heart_rate: number | null;
    power_zones: TrainingZone[] | null;
    hr_zones: TrainingZone[] | null;
  };
  integrations: {
    garmin: boolean;
    intervals_icu: boolean;
    strava: boolean;
    instagram?: boolean;
  };
  ai: {
    ai_enabled: boolean;
    daily_token_limit: number;
    tokens_used_today: number;
    tokens_in_today: number;
    tokens_out_today: number;
    requests_today: number;
  };
}
