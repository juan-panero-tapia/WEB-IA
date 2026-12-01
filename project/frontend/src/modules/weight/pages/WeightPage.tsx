import { useState } from "react";
import WeightWidget from "@/modules/dashboard/widgets/WeightWidget";
import SectionHero from "@/shared/components/SectionHero";

const PERIOD_OPTIONS = [
  { label: "7d",   value: 7    },
  { label: "30d",  value: 30   },
  { label: "90d",  value: 90   },
  { label: "180d", value: 180  },
  { label: "360d", value: 360  },
  { label: "Todo", value: 9999 },
];

export default function WeightPage() {
  const [period, setPeriod] = useState(90);

  return (
    <div className="space-y-6">
      <SectionHero
        badge="Body Metrics"
        title="Peso corporal y composicion"
        description="Sigue la evolucion del peso y la composicion corporal con un acceso visual consistente en toda la plataforma."
        chips={["Peso", "Composicion", "Tendencia"]}
        actions={<div className="flex gap-1">
          {PERIOD_OPTIONS.map((o) => (
            <button
              key={o.value}
              onClick={() => setPeriod(o.value)}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                period === o.value
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-accent"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>}
      />

      {/* Main weight widget — full width, period controlled by page */}
      <WeightWidget period={period} onPeriodChange={setPeriod} />
    </div>
  );
}
