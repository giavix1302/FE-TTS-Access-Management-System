import { Bar, BarChart, ResponsiveContainer, Tooltip as RechartsTooltip, XAxis, YAxis } from "recharts";
import { formatDate, formatNumber } from "@/utils/format";
import { formatCompactNumber } from "@/utils/aiUsage";
import type { AiUsageDaily } from "@/types/aiUsage.types";

function DailyTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload: AiUsageDaily }[];
}) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded-lg border border-border bg-bg-card px-3 py-2 text-[13px] shadow-card">
      <p className="font-medium text-text-primary">{formatDate(d.date)}</p>
      <p className="font-semibold text-primary">{formatNumber(d.totalTokens)} token</p>
      <p className="text-text-secondary">
        {formatNumber(d.requests)} lượt gọi · vào {formatNumber(d.inputTokens)} · ra{" "}
        {formatNumber(d.outputTokens)}
      </p>
      {d.failedRequests > 0 && (
        <p className="text-error">{formatNumber(d.failedRequests)} lượt lỗi</p>
      )}
    </div>
  );
}

// `daily` đã đủ mọi ngày từ → đến (ngày không dùng = 0) nên vẽ thẳng, không cần điền ngày trống
export function AiUsageDailyChart({ data }: { data: AiUsageDaily[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 4 }} barCategoryGap="20%">
        <XAxis
          dataKey="date"
          tickFormatter={(v: string) => `${v.slice(8, 10)}/${v.slice(5, 7)}`}
          tick={{ fontSize: 11, fill: "#718096" }}
          tickLine={false}
          axisLine={false}
          minTickGap={16}
        />
        <YAxis
          tickFormatter={formatCompactNumber}
          tick={{ fontSize: 11, fill: "#718096" }}
          tickLine={false}
          axisLine={false}
          width={44}
          allowDecimals={false}
        />
        <RechartsTooltip content={<DailyTooltip />} cursor={{ fill: "#F4F6F8" }} />
        <Bar dataKey="totalTokens" fill="#1A5FAB" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
