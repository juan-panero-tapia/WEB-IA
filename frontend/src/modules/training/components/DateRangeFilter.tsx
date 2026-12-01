import { Button } from "@/shared/components/ui/button";

export type DateRange = "7d" | "14d" | "30d" | "60d" | "90d" | "180d" | "360d" | "all";

const OPTIONS: { label: string; value: DateRange }[] = [
  { label: "7 días", value: "7d" },
  { label: "30 días", value: "30d" },
  { label: "90 días", value: "90d" },
  { label: "180 días", value: "180d" },
  { label: "360 días", value: "360d" },
  { label: "Todas", value: "all" },
];

export function rangeToDays(r: DateRange): number {
  if (r === "all") return Number.POSITIVE_INFINITY;
  return parseInt(r, 10);
}

export function rangeToWeeks(r: DateRange): number {
  if (r === "all") return 52; // límite del endpoint de resumen semanal
  return Math.ceil(rangeToDays(r) / 7);
}

export function rangeToStartDate(r: DateRange): string | undefined {
  if (r === "all") return undefined;
  const days = rangeToDays(r);
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

interface Props {
  value: DateRange;
  onChange: (v: DateRange) => void;
}

export default function DateRangeFilter({ value, onChange }: Props) {
  return (
    <div className="flex gap-1">
      {OPTIONS.map((o) => (
        <Button
          key={o.value}
          size="sm"
          variant={value === o.value ? "default" : "outline"}
          className="h-7 px-2.5 text-xs"
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </Button>
      ))}
    </div>
  );
}
