import { useState } from "react";
import ZoneDistribution from "@/modules/training/components/ZoneDistribution";
import { useTrainingActivities } from "@/modules/integrations/hooks/useIntegrations";
import { type DateRange, rangeToStartDate } from "@/modules/training/components/DateRangeFilter";

const RANGE_OPTIONS: { label: string; value: DateRange }[] = [
  { label: "7d", value: "1w" },
  { label: "30d", value: "4w" },
  { label: "90d", value: "13w" },
  { label: "180d", value: "26w" },
  { label: "360d", value: "52w" },
  { label: "Todo", value: "99w" },
];

interface Props {
  range?: DateRange;
  userId?: number | null;
}

export default function ZoneDistributionWidget({ range: propRange, userId = null }: Props = {}) {
  const [internalRange, setInternalRange] = useState<DateRange>("26w");
  const range = propRange ?? internalRange;
  const standalone = propRange === undefined;
  const startDate = rangeToStartDate(range);

  const { data: activitiesResp, isLoading } = useTrainingActivities(userId, 1, 500, { startDate });
  const activities = activitiesResp?.data ?? [];

  return (
    <div className="space-y-2">
      <ZoneDistribution
        activities={activities}
        isLoading={isLoading}
        controls={
          standalone ? (
            <div className="flex gap-1 rounded-md border border-border bg-muted/30 p-1">
              {RANGE_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  onClick={() => setInternalRange(o.value)}
                  className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                    range === o.value
                      ? "bg-primary text-primary-foreground"
                      : "bg-transparent text-muted-foreground hover:bg-accent"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          ) : undefined
        }
      />
    </div>
  );
}
