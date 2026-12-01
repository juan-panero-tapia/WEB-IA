export interface AthleteProfile {
  user_id: number;
  email: string;
  is_active: boolean;
  access_expires_at: string | null;
  is_trial: boolean;
  first_name: string;
  last_name: string;
  birth_date: string | null;
  phone: string | null;
  bio: string | null;
  ftp_watts: number | null;
  created_at: string;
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
}
