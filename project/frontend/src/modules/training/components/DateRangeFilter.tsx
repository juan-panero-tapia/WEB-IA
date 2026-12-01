import { Button } from "@/shared/components/ui/button";

export type DateRange = "1w" | "4w" | "8w" | "13w" | "16w" | "26w" | "52w" | "99w";

const OPTIONS: { label: string; value: DateRange }[] = [
  { label: "7d", value: "1w" },
  { label: "30d", value: "4w" },
  { label: "90d", value: "13w" },
  { label: "180d", value: "26w" },
  { label: "360d", value: "52w" },
  { label: "Todo", value: "99w" },
];

export function rangeToWeeks(r: DateRange): number {
  const n = parseInt(r, 10);
  if (!Number.isFinite(n)) return 16;
  // La API rechaza mas de 52 semanas (422): acotamos siempre el valor pedido.
  return Math.min(Math.max(n, 1), 52);
}

export function rangeToStartDate(r: DateRange): string {
  const weeks = rangeToWeeks(r);
  const d = new Date();
  d.setDate(d.getDate() - weeks * 7);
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
