import { type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { useSleepTimeline } from "@/modules/sleep/hooks/useSleep";

function toHours(secs: number | null): number | null {
  return secs != null ? Math.round((secs / 3600) * 10) / 10 : null;
}

function fmtDate(d: string): string {
  return new Date(d + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export default function SleepModule() {
  const { data: records, isLoading } = useSleepTimeline();
  const navigate = useNavigate();

  if (isLoading) return <ModuleShell><p className="text-sm text-muted-foreground">Loading…</p></ModuleShell>;

  if (!records || records.length === 0) {
    return (
      <ModuleShell>
        <div className="flex flex-col items-center justify-center py-6 gap-3 text-center">
          <p className="text-sm text-muted-foreground">No sleep data yet.</p>
          <p className="text-xs text-muted-foreground">Connect Garmin to automatically track nightly sleep.</p>
          <Button variant="outline" size="sm" onClick={() => navigate("/profile")}>
            Configurar Garmin
          </Button>
        </div>
      </ModuleShell>
    );
  }

  const sorted = [...records].sort((a, b) => a.date.localeCompare(b.date));
  const last7 = sorted.slice(-7);

  const chartData = last7.map((r) => ({
    label: fmtDate(r.date),
    Deep: toHours(r.deep_sleep_seconds),
    REM: toHours(r.rem_sleep_seconds),
    Light: toHours(r.light_sleep_seconds),
    score: r.sleep_score,
  }));

  const avgTotal = last7.reduce((s, r) => s + (r.total_sleep_seconds ?? 0), 0) / last7.length;
  const avgScore = last7.filter((r) => r.sleep_score).reduce((s, r) => s + (r.sleep_score ?? 0), 0) /
    (last7.filter((r) => r.sleep_score).length || 1);

  return (
    <ModuleShell>
      <div className="flex gap-4 mb-3">
        <div className="space-y-0.5">
          <p className="text-xs text-muted-foreground">Avg sleep (7d)</p>
          <p className="text-lg font-semibold tabular-nums">{toHours(avgTotal)}h</p>
        </div>
        {avgScore > 0 && (
          <div className="space-y-0.5">
            <p className="text-xs text-muted-foreground">Avg score</p>
            <p className="text-lg font-semibold tabular-nums">{Math.round(avgScore)}</p>
          </div>
        )}
      </div>
      <ResponsiveContainer width="100%" height={160}>
        <BarChart data={chartData} margin={{ top: 0, right: 0, bottom: 0, left: -20 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 10 }} />
          <YAxis tick={{ fontSize: 10 }} unit="h" width={36} />
          <Tooltip
            contentStyle={{ fontSize: 11 }}
            formatter={(v: number, name: string) => [`${v}h`, name]}
          />
          <Bar dataKey="Deep" stackId="a" fill="#1d4ed8" radius={[0, 0, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="REM" stackId="a" fill="#7c3aed" isAnimationActive={false} />
          <Bar dataKey="Light" stackId="a" fill="#93c5fd" radius={[3, 3, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
      <p className="text-xs text-muted-foreground mt-1 text-right">Last 7 nights · Source: Garmin</p>
    </ModuleShell>
  );
}

function ModuleShell({ children }: { children: ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-base">Sleep</CardTitle></CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
