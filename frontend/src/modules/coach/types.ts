export interface CoachAthlete {
  user_id: number;
  email: string;
  first_name: string;
  last_name: string;
  is_active: boolean;
  ftp_watts: number | null;
}

export interface Coach {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  is_active: boolean;
  athlete_count: number;
  role: "coach" | "admin";
}

export interface CoachListResponse {
  data: Coach[];
  meta: { total: number };
  error: null;
}

export interface CoachAthleteListResponse {
  data: CoachAthlete[];
  meta: { total: number };
  error: null;
}

export interface CreateCoachBody {
  email: string;
  password: string;
  first_name: string;
  last_name: string;
}
