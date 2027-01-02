import * as React from "react";
import * as RechartsPrimitive from "recharts";
import { cn } from "@/lib/utils";

// shadcn/ui Chart cho Recharts v3. Khác bản gốc: không có dark mode nên màu gán thẳng vào CSS var `--color-<key>`
// bằng style, không sinh thẻ <style>.

export type ChartConfig = Record<string, { label?: React.ReactNode; color?: string }>;

const ChartContext = React.createContext<ChartConfig | null>(null);

function useChartConfig() {
  const config = React.useContext(ChartContext);
  if (!config) throw new Error("ChartTooltipContent phải nằm trong <ChartContainer />");
  return config;
}

interface ChartContainerProps extends React.ComponentProps<"div"> {
  config: ChartConfig;
  children: React.ComponentProps<typeof RechartsPrimitive.ResponsiveContainer>["children"];
}

/** Chiều cao đặt qua `className` (vd `h-[260px]`) */
function ChartContainer({ config, className, style, children, ...props }: ChartContainerProps) {
  const colorVars = Object.fromEntries(
    Object.entries(config)
      .filter(([, item]) => item.color)
      .map(([key, item]) => [`--color-${key}`, item.color]),
  ) as React.CSSProperties;

  return (
    <ChartContext.Provider value={config}>
      <div
        data-slot="chart"
        className={cn(
          "w-full min-w-0 text-xs",
          "[&_.recharts-cartesian-axis-tick_text]:fill-muted-foreground [&_.recharts-cartesian-axis-tick_text]:tabular-nums",
          "[&_.recharts-cartesian-grid_line]:stroke-border",
          "[&_.recharts-rectangle.recharts-tooltip-cursor]:fill-muted",
          "[&_.recharts-layer]:outline-none [&_.recharts-sector]:outline-none [&_.recharts-surface]:outline-none",
          className,
        )}
        style={{ ...colorVars, ...style }}
        {...props}
      >
        <RechartsPrimitive.ResponsiveContainer width="100%" height="100%">
          {children}
        </RechartsPrimitive.ResponsiveContainer>
      </div>
    </ChartContext.Provider>
  );
}

const ChartTooltip = RechartsPrimitive.Tooltip;

interface ChartTooltipContentProps<T> {
  /** Recharts tự truyền vào khi render */
  active?: boolean;
  payload?: readonly { dataKey?: unknown; value?: unknown; payload?: T }[];
  className?: string;
  /** Dòng tiêu đề của tooltip */
  title: (row: T) => React.ReactNode;
  formatValue: (value: number) => string;
  /** Dòng phụ dưới giá trị chính */
  footer?: (row: T) => React.ReactNode;
}

function ChartTooltipContent<T>({
  active,
  payload,
  className,
  title,
  formatValue,
  footer,
}: ChartTooltipContentProps<T>) {
  const config = useChartConfig();
  const row = payload?.[0]?.payload;
  if (!active || !payload?.length || !row) return null;

  return (
    <div
      className={cn(
        "grid min-w-[160px] max-w-[280px] gap-1.5 rounded-lg border border-border bg-popover px-3 py-2 text-[13px] text-popover-foreground shadow-popover",
        className,
      )}
    >
      <p className="font-medium">{title(row)}</p>
      {payload.map((item) => {
        const key = String(item.dataKey);
        return (
          <div key={key} className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
              style={{ backgroundColor: `var(--color-${key})` }}
            />
            <span className="flex-1 text-muted-foreground">{config[key]?.label ?? key}</span>
            <span className="font-semibold tabular-nums">
              {typeof item.value === "number" ? formatValue(item.value) : "—"}
            </span>
          </div>
        );
      })}
      {footer?.(row)}
    </div>
  );
}

export { ChartContainer, ChartTooltip, ChartTooltipContent };
