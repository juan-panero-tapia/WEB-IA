import { FormEvent, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import SectionHero from "@/shared/components/SectionHero";
import { useUploadStressTest } from "../hooks/useStressTests";
import type { ExpectedValueItem, TestType } from "../types";

const TEST_TYPES: { value: TestType; label: string }[] = [
  { value: "ramp", label: "Ramp test" },
  { value: "step", label: "Step / Lactate test" },
  { value: "incremental", label: "Incremental test" },
  { value: "field", label: "Field test" },
  { value: "custom", label: "Custom / Other" },
];

function today() {
  return new Date().toISOString().slice(0, 10);
}

function ExpectedValuesEditor({
  values,
  onChange,
}: {
  values: ExpectedValueItem[];
  onChange: (v: ExpectedValueItem[]) => void;
}) {
  function add() {
    onChange([...values, { key: `target_${Date.now()}`, label: "", value: 0, unit: null }]);
  }
  function update(i: number, patch: Partial<ExpectedValueItem>) {
    const next = [...values];
    next[i] = { ...next[i], ...patch };
    onChange(next);
  }
  function remove(i: number) {
    onChange(values.filter((_, idx) => idx !== i));
  }

  return (
    <div className="space-y-2">
      {values.map((v, i) => (
        <div key={i} className="grid grid-cols-12 gap-2 items-end">
          <div className="col-span-4 space-y-1">
            {i === 0 && <Label className="text-xs">Label</Label>}
            <Input
              value={v.label}
              placeholder="FTP Estimate"
              onChange={(e) => update(i, { label: e.target.value, key: e.target.value.toLowerCase().replace(/\s+/g, "_") || v.key })}
            />
          </div>
          <div className="col-span-3 space-y-1">
            {i === 0 && <Label className="text-xs">Expected value</Label>}
            <Input
              type="number"
              step="any"
              value={v.value}
              onChange={(e) => update(i, { value: parseFloat(e.target.value) || 0 })}
            />
          </div>
          <div className="col-span-3 space-y-1">
            {i === 0 && <Label className="text-xs">Unit (optional)</Label>}
            <Input
              value={v.unit ?? ""}
              placeholder="W, bpm…"
              onChange={(e) => update(i, { unit: e.target.value || null })}
            />
          </div>
          <div className="col-span-2">
            {i === 0 && <div className="text-xs invisible">x</div>}
            <Button variant="ghost" size="sm" className="text-destructive w-full" onClick={() => remove(i)}>
              Remove
            </Button>
          </div>
        </div>
      ))}
      <Button variant="outline" size="sm" onClick={add} type="button">+ Add target</Button>
    </div>
  );
}

export default function StressTestUploadPage() {
  const navigate = useNavigate();
  const upload = useUploadStressTest();
  const fileRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState("");
  const [testType, setTestType] = useState<TestType>("ramp");
  const [date, setDate] = useState(today());
  const [notes, setNotes] = useState("");
  const [expectedValues, setExpectedValues] = useState<ExpectedValueItem[]>([]);
  const [timeColumn, setTimeColumn] = useState("");
  const [headerRow, setHeaderRow] = useState(1);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");

    const file = fileRef.current?.files?.[0];
    if (!file) { setError("Please select a file"); return; }
    if (!name.trim()) { setError("Name is required"); return; }

    const formData = new FormData();
    formData.append("file", file);
    formData.append("name", name.trim());
    formData.append("test_type", testType);
    formData.append("date", date);
    if (notes.trim()) formData.append("notes", notes.trim());
    if (expectedValues.length > 0) {
      formData.append("expected_values", JSON.stringify(expectedValues));
    }
    if (timeColumn.trim()) formData.append("time_column", timeColumn.trim());
    formData.append("header_row", String(headerRow));

    try {
      const test = await upload.mutateAsync(formData);
      navigate(`/stress-tests/${test.id}`);
    } catch (err: any) {
      setError(err?.response?.data?.detail ?? "Upload failed — check file format and try again");
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <SectionHero badge="Stress Upload" title="Upload Stress Test" description="Carga archivos CSV o Excel y prepara el analisis de pruebas de esfuerzo con el mismo diseno del resto del panel." chips={["CSV", "Excel", "CPET", "Upload"]} actions={<Button variant="ghost" size="sm" onClick={() => navigate("/stress-tests")}>← Back to tests</Button>} />

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card className="rounded-2xl border-border/70 bg-background/85 shadow-sm">
          <CardHeader><CardTitle className="text-base">Test info</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1">
              <Label htmlFor="name">Name</Label>
              <Input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ramp Test — May 2026" required />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label>Test type</Label>
                <select
                  value={testType}
                  onChange={(e) => setTestType(e.target.value as TestType)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  {TEST_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="date">Date</Label>
                <Input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="notes">Notes (optional)</Label>
              <Input id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Protocol details, conditions…" />
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border/70 bg-background/85 shadow-sm">
          <CardHeader><CardTitle className="text-base">Data file</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1">
              <Label htmlFor="file">CSV or Excel file</Label>
              <input
                id="file"
                ref={fileRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm file:border-0 file:bg-transparent file:text-sm file:font-medium cursor-pointer"
                required
              />
              {fileName && (
                <p className="text-xs text-muted-foreground">{fileName}</p>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              The file should have a header row followed by data rows. The time column can be in seconds (e.g. 0, 30, 60) or MM:SS format (e.g. 0:30, 1:00).
            </p>

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              {showAdvanced ? "▲ Hide" : "▼ Show"} advanced options
            </button>

            {showAdvanced && (
              <div className="grid grid-cols-2 gap-4 pt-1">
                <div className="space-y-1">
                  <Label htmlFor="time_col">Time column name</Label>
                  <Input
                    id="time_col"
                    value={timeColumn}
                    onChange={(e) => setTimeColumn(e.target.value)}
                    placeholder="Auto-detect"
                  />
                  <p className="text-xs text-muted-foreground">Leave blank to auto-detect from header name</p>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="header_row">Header row number</Label>
                  <Input
                    id="header_row"
                    type="number"
                    min={1}
                    value={headerRow}
                    onChange={(e) => setHeaderRow(parseInt(e.target.value) || 1)}
                  />
                  <p className="text-xs text-muted-foreground">Row 1 = first row of file</p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border/70 bg-background/85 shadow-sm">
          <CardHeader>
            <div>
              <CardTitle className="text-base">Target values (optional)</CardTitle>
              <p className="text-xs text-muted-foreground mt-1">
                Expected / reference values for this test — used for comparison in the report.
              </p>
            </div>
          </CardHeader>
          <CardContent>
            <ExpectedValuesEditor values={expectedValues} onChange={setExpectedValues} />
          </CardContent>
        </Card>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="flex gap-3 rounded-2xl border border-border/70 bg-background/80 p-3 shadow-sm">
          <Button type="submit" disabled={upload.isPending}>
            {upload.isPending ? "Uploading…" : "Upload test"}
          </Button>
          <Button type="button" variant="outline" onClick={() => navigate("/stress-tests")}>Cancel</Button>
        </div>
      </form>
    </div>
  );
}
