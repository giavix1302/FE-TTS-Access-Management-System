import { useId } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { HIDDEN_VALUE_MASK } from "@/constants/hiddenFields";
import { ChartCard } from "@/pages/dashboard/components/ChartCard";
import type { MonthlyAmount } from "@/types/dashboard.types";
import { formatCompactMoney, formatCurrency, todayInVietnam } from "@/utils/format";

const formatMonthTick = (value: string) => {
  const [year, month] = value.split("-");
  return `T${Number(month)}/${year.slice(2)}`;
};

const formatMonthFull = (value: string) => {
  const [year, month] = value.split("-");
  return `Tháng ${Number(month)}/${year}`;
};

interface MonthDotProps {
  /** Recharts tự truyền cx, cy, payload */
  cx?: number;
  cy?: number;
  payload?: MonthlyAmount;
  currentMonth: string;
}

// Chỉ chấm tháng hiện tại, các tháng khác hiện chấm khi rê chuột
function CurrentMonthDot({ cx, cy, payload, currentMonth }: MonthDotProps) {
  if (cx == null || cy == null || payload?.amount == null || payload.month !== currentMonth) return null;
  return <circle cx={cx} cy={cy} r={5} fill="var(--color-amount)" stroke="white" strokeWidth={2} />;
}

interface MonthlyMoneyChartProps {
  title: string;
  /** Tên số liệu trong tooltip */
  label: string;
  /** Màu đường (CSS color) */
  color: string;
  emptyLabel: string;
  note?: string;
  data: MonthlyAmount[];
  /** Tiền bị ẩn theo vai trò → hiện "******" thay cho biểu đồ */
  hideMoney?: boolean;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}

/** Biểu đồ đường số tiền 12 tháng gần nhất — dùng chung cho doanh thu và chi phí */
export function MonthlyMoneyChart({
  title,
  label,
  color,
  emptyLabel,
  note,
  data,
  hideMoney = false,
  loading,
  error,
  onRetry,
}: MonthlyMoneyChartProps) {
  const gradientId = useId();
  const chartConfig: ChartConfig = { amount: { label, color } };
  const currentMonth = todayInVietnam().slice(0, 7);
  const total = data.reduce((sum, d) => sum + (d.amount ?? 0), 0);
  const isEmpty = !hideMoney && !data.some((d) => d.amount);

  return (
    <ChartCard
      title={title}
      loading={loading}
      error={error}
      onRetry={onRetry}
      emptyLabel={isEmpty ? emptyLabel : undefined}
      note={note}
      aside={
        <div className="shrink-0 text-right">
          <p className="text-[length:var(--fs-sm)] text-text-secondary">Tổng cộng</p>
          <p className="text-[length:var(--fs-title)] font-bold text-text-primary">
            {hideMoney ? HIDDEN_VALUE_MASK : formatCurrency(total)}
          </p>
        </div>
      }
    >
      {hideMoney ? (
        <p className="my-auto text-center text-[length:var(--fs-display)] font-bold tracking-widest text-text-secondary">
          {HIDDEN_VALUE_MASK}
        </p>
      ) : (
        <ChartContainer config={chartConfig} className="h-[260px]">
          <AreaChart data={data} margin={{ top: 8, right: 20, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-amount)" stopOpacity={0.22} />
                <stop offset="100%" stopColor="var(--color-amount)" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="month"
              tickFormatter={formatMonthTick}
              tickLine={false}
              axisLine={false}
              tickMargin={10}
              minTickGap={6}
              interval="equidistantPreserveEnd"
            />
            <YAxis
              tickFormatter={formatCompactMoney}
              tickLine={false}
              axisLine={false}
              tickMargin={6}
              tickCount={5}
              width={56}
            />
            <ChartTooltip
              cursor={{ stroke: "var(--color-border)" }}
              content={
                <ChartTooltipContent<MonthlyAmount>
                  title={(row) =>
                    row.month === currentMonth
                      ? `${formatMonthFull(row.month)} (chưa hết tháng)`
                      : formatMonthFull(row.month)
                  }
                  formatValue={formatCurrency}
                />
              }
            />
            <Area
              type="monotone"
              dataKey="amount"
              stroke="var(--color-amount)"
              strokeWidth={2}
              strokeLinecap="round"
              fill={`url(#${gradientId})`}
              dot={<CurrentMonthDot currentMonth={currentMonth} />}
              activeDot={{ r: 5, stroke: "white", strokeWidth: 2 }}
            />
          </AreaChart>
        </ChartContainer>
      )}
    </ChartCard>
  );
}
