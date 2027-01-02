import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { formatDate, formatNumber } from "@/utils/format";
import { formatCompactNumber } from "@/utils/aiUsage";
import type { AiUsageDaily } from "@/types/aiUsage.types";

const chartConfig: ChartConfig = {
  totalTokens: { label: "Token", color: "var(--color-primary)" },
};

function UsageDetail({ row }: { row: AiUsageDaily }) {
  return (
    <div className="border-t border-border pt-1.5 text-text-secondary">
      <p>
        {formatNumber(row.requests)} lượt gọi · vào {formatNumber(row.inputTokens)} · ra{" "}
        {formatNumber(row.outputTokens)}
      </p>
      {row.failedRequests > 0 && (
        <p className="text-error">{formatNumber(row.failedRequests)} lượt lỗi</p>
      )}
    </div>
  );
}

// `daily` đã đủ mọi ngày từ → đến (ngày không dùng = 0) nên vẽ thẳng, không cần điền ngày trống
export function AiUsageDailyChart({ data }: { data: AiUsageDaily[] }) {
  return (
    <ChartContainer config={chartConfig} className="h-[240px]">
      <BarChart data={data} margin={{ top: 8, right: 0, left: 0, bottom: 0 }} barCategoryGap="20%">
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="date"
          tickFormatter={(v: string) => `${v.slice(8, 10)}/${v.slice(5, 7)}`}
          tickLine={false}
          axisLine={false}
          tickMargin={10}
          minTickGap={16}
        />
        <YAxis
          tickFormatter={formatCompactNumber}
          tickLine={false}
          axisLine={false}
          tickMargin={6}
          width={48}
          allowDecimals={false}
        />
        <ChartTooltip
          content={
            <ChartTooltipContent<AiUsageDaily>
              title={(row) => formatDate(row.date)}
              formatValue={formatNumber}
              footer={(row) => <UsageDetail row={row} />}
            />
          }
        />
        <Bar dataKey="totalTokens" fill="var(--color-totalTokens)" radius={[4, 4, 0, 0]} maxBarSize={24} />
      </BarChart>
    </ChartContainer>
  );
}
