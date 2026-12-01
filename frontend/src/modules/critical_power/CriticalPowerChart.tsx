import { useMemo } from "react";
import type { FitResult, Trial } from "./api";

interface Props {
  result: FitResult | null;
  trials: Trial[];
  /** Alto del viewBox; el ancho se adapta al contenedor. */
  height?: number;
}

export default function CriticalPowerChart({ result, trials, height = 320 }: Props) {
  const width = 680;
  const pad = { l: 56, r: 22, t: 20, b: 38 };
  const xMax = 22;
  const maxPower = Math.max(400, ...trials.map((t) => t.power_w), result?.cp_w ?? 0);
  const yMax = Math.ceil((maxPower * 1.35) / 50) * 50;

  const x = (min: number) => pad.l + ((width - pad.l - pad.r) * min) / xMax;
  const y = (w: number) => pad.t + (height - pad.t - pad.b) * (1 - w / yMax);

  const curve = useMemo(() => {
    if (!result) return "";
    const points: string[] = [];
    for (let min = 0.4; min <= xMax; min += 0.1) {
      const seconds = min * 60;
      const power = result.p_max_w
        ? result.cp_w + result.w_prime_j / (seconds + result.w_prime_j / (result.p_max_w - result.cp_w))
        : result.cp_w + result.w_prime_j / seconds;
      points.push(`${x(min).toFixed(1)},${y(Math.min(power, yMax)).toFixed(1)}`);
    }
    return `M ${points.join(" L ")}`;
  }, [result, yMax]);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full">
      <rect
        x={pad.l}
        y={pad.t}
        width={width - pad.l - pad.r}
        height={height - pad.t - pad.b}
        fill="hsl(var(--muted) / 0.35)"
        rx="8"
      />
      {[0, 0.25, 0.5, 0.75, 1].map((f) => (
        <line
          key={`h${f}`}
          x1={pad.l}
          x2={width - pad.r}
          y1={y(yMax * f)}
          y2={y(yMax * f)}
          stroke="hsl(var(--border))"
          strokeWidth="1"
        />
      ))}
      {[0, 5, 10, 15, 20].map((min) => (
        <g key={`v${min}`}>
          <line
            x1={x(min)}
            x2={x(min)}
            y1={pad.t}
            y2={height - pad.b}
            stroke="hsl(var(--border))"
            strokeWidth="1"
          />
          <text
            x={x(min)}
            y={height - pad.b + 16}
            textAnchor="middle"
            fontSize="10"
            fill="hsl(var(--muted-foreground))"
          >
            {min} min
          </text>
        </g>
      ))}
      {[0, yMax / 2, yMax].map((w, i) => (
        <text
          key={`y${i}`}
          x={pad.l - 8}
          y={y(w) + 4}
          textAnchor="end"
          fontSize="10"
          fill="hsl(var(--muted-foreground))"
        >
          {Math.round(w)} W
        </text>
      ))}
      {result && (
        <>
          <line
            x1={pad.l}
            x2={width - pad.r}
            y1={y(result.cp_w)}
            y2={y(result.cp_w)}
            stroke="#c2410c"
            strokeWidth="1.6"
            strokeDasharray="7 5"
          />
          <text
            x={width - pad.r - 4}
            y={y(result.cp_w) - 6}
            textAnchor="end"
            fontSize="11"
            fontWeight="700"
            fill="#c2410c"
          >
            CP {Math.round(result.cp_w)} W
          </text>
          <path d={curve} fill="none" stroke="#0f766e" strokeWidth="2.8" strokeLinejoin="round" />
        </>
      )}
      {trials.map((t, i) => (
        <circle key={i} cx={x(t.duration_min)} cy={y(t.power_w)} r="4.5" fill="#c2410c" stroke="#fff" strokeWidth="2" />
      ))}
    </svg>
  );
}
