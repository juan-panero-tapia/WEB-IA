export type TestType = "ramp" | "step" | "incremental" | "field" | "custom";

export interface ExpectedValueItem {
  key: string;
  label: string;
  value: number;
  unit: string | null;
}

export interface ColumnMeta {
  label: string;
  unit: string | null;
}

// ── CPET types ────────────────────────────────────────────────────────────────

export interface TrainingZone {
  zone: string;
  name: string;
  watts: string;
  bpm: string;
  w_lo: number | null;
  w_hi: number | null;
  hr_lo: number | null;
  hr_hi: number | null;
}

export interface CpetThreshold {
  t_str: string;
  t_sec: number;
  W: number | null;
  VO2kg: number | null;
  VO2abs: number | null;
  RQ: number | null;
  VE_VO2: number | null;
  VE_VCO2: number | null;
  PetO2: number | null;
  PetCO2: number | null;
  HR: number | null;
  nadir_ve_vo2?: number;
  nadir_ve_vco2?: number;
}

export interface CpetSmoothedPoint {
  t_sec: number;
  t_min: number;
  VO2: number | null;
  VCO2: number | null;
  VO2_L: number | null;
  VCO2_L: number | null;
  VO2kg: number | null;
  RQ: number | null;
  VE_VO2: number | null;
  VE_VCO2: number | null;
  VE: number | null;
  HR: number | null;
  W: number | null;
  PetO2: number | null;
  PetCO2: number | null;
  Grasa: number | null;
  CHO: number | null;
}

export interface VslopeScatterPoint {
  VO2_L: number;
  VCO2_L: number;
  t_sec: number;
}

export interface CpetAnalysis {
  maximal: {
    vo2max_kg: number | null;
    vo2max_abs: number | null;
    hrmax: number | null;
    rqmax: number | null;
    wmax: number | null;
    vemax: number | null;
  };
  vt1: CpetThreshold;
  vt2: CpetThreshold;
  vslope: {
    slope1: number | null;
    slope2: number | null;
    vo2_L: number | null;
    vo2_kg: number | null;
    scatter: VslopeScatterPoint[];
  };
  zones: TrainingZone[];
  quality: {
    max_test_confirmed: boolean;
    rqmax: number | null;
    hrmax_achieved: boolean;
    has_power: boolean;
  };
  smooth_data: CpetSmoothedPoint[];
}

// ── Stress test types ─────────────────────────────────────────────────────────

export interface StressTest {
  id: number;
  user_id: number;
  name: string;
  test_type: TestType;
  date: string;
  notes: string | null;
  expected_values: ExpectedValueItem[];
  column_meta: Record<string, ColumnMeta>;
  file_name: string | null;
  point_count: number;
  has_analysis: boolean;
  created_at: string;
  updated_at: string;
}

export interface DataPoint {
  id: number;
  elapsed_seconds: number;
  values: Record<string, number>;
  seq: number;
}

export interface StressTestDetail extends StressTest {
  data_points: DataPoint[];
  columns: string[];
  analysis_results: CpetAnalysis | null;
}

export interface StressTestListResponse {
  data: StressTest[];
  meta: { total: number; page: number; per_page: number };
  error: null;
}

export interface StressTestUpdate {
  name?: string;
  test_type?: TestType;
  date?: string;
  notes?: string | null;
  expected_values?: ExpectedValueItem[];
  column_meta?: Record<string, ColumnMeta>;
}
