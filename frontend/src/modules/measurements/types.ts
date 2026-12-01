export interface MeasurementFieldDef {
  key: string;
  label: string;
  unit: string;
  sort_order: number;
}

export interface MeasurementDefinition {
  id: number;
  user_id: number;
  name: string;
  description: string | null;
  color: string | null;
  fields: MeasurementFieldDef[];
  created_at: string;
  updated_at: string;
}

export interface MeasurementEntry {
  id: number;
  user_id: number;
  definition_id: number;
  definition_name: string;
  measured_at: string;
  notes: string | null;
  values: Record<string, number | null>;
  fields: MeasurementFieldDef[];
  created_at: string;
}

export interface MeasurementEntryListResponse {
  data: MeasurementEntry[];
  meta: { total: number; page: number; per_page: number };
  error: null;
}
