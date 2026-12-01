export type WellnessFieldType = "scale" | "boolean" | "text";

export interface WellnessFieldDef {
  key: string;
  label: string;
  type: WellnessFieldType;
  min: number | null;
  max: number | null;
  order: number;
  is_active: boolean;
}

export interface WellnessConfig {
  id: number | null;
  fields: WellnessFieldDef[];
  updated_at: string | null;
  updated_by: number | null;
}

export interface UserWellnessConfig {
  user_id: number;
  fields: WellnessFieldDef[];
  updated_at: string;
}

export interface WeightEntry {
  id: number;
  date: string;
  weight_kg: number;
  source: string;
  notes: string | null;
  created_at: string;
  muscle_mass_kg?: number | null;
  water_percentage?: number | null;
  bone_mass_kg?: number | null;
  body_fat_percentage?: number | null;
  visceral_fat?: number | null;
  bmi?: number | null;
}

export interface WeightListResponse {
  data: WeightEntry[];
  meta: { total: number; page: number; per_page: number };
  error: null;
}

export interface WellnessEntry {
  id: number;
  date: string;
  values: Record<string, number | boolean | string>;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface WellnessListResponse {
  data: WellnessEntry[];
  meta: { total: number; page: number; per_page: number };
  error: null;
}

// ── Training comments ──────────────────────────────────────────────────────────

export type Sensation = "muy_mal" | "mal" | "normal" | "bien" | "muy_bien";

export interface TrainingComment {
  id: number;
  activity_id: number | null;
  activity_name: string | null;
  comment: string;
  sensation: Sensation;
  created_at: string;
}

export interface TrainingCommentListResponse {
  data: TrainingComment[];
  meta: { total: number; page: number; per_page: number };
  error: null;
}

// ── Performance factors ────────────────────────────────────────────────────────

export type FactorCategory =
  | "sueño" | "nutrición" | "trabajo" | "familia"
  | "enfermedad" | "viaje" | "clima" | "equipamiento" | "otro";

export type FactorImpact = "positivo" | "neutro" | "negativo";

export interface PerformanceFactor {
  id: number;
  date: string;
  title: string;
  category: FactorCategory;
  impact: FactorImpact;
  notes: string | null;
  created_at: string;
}

export interface PerformanceFactorListResponse {
  data: PerformanceFactor[];
  meta: { total: number; page: number; per_page: number };
  error: null;
}
