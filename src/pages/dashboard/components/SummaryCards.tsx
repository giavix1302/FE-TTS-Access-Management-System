import type { ElementType, ReactNode } from "react";
import { Banknote, FileText, ReceiptText, TrendingDown, TrendingUp, Truck } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { HIDDEN_VALUE_MASK } from "@/constants/hiddenFields";
import { cn } from "@/lib/utils";
import type { DashboardComparison, DashboardSummary } from "@/types/dashboard.types";
import { formatMoney, formatNumber } from "@/utils/format";

interface StatCardProps {
  icon: ElementType;
  /** Màu ô icon: nền nhạt + màu nét */
  iconClass: string;
  label: string;
  value: ReactNode;
  loading: boolean;
  /** Dòng cuối thẻ */
  children: ReactNode;
}

function StatCard({ icon: Icon, iconClass, label, value, loading, children }: StatCardProps) {
  return (
    <div className="flex min-w-0 flex-col rounded-lg border border-border bg-bg-card p-3 shadow-2xs lg:px-4">
      <div className="flex items-center justify-between gap-2.5 lg:gap-3">
        <p className="min-w-0 text-[length:var(--fs-base)] font-normal leading-tight text-text-primary/80">
          {label}
        </p>
        <span
          className={cn(
            "-mb-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg lg:-mb-2 lg:h-10 lg:w-10",
            iconClass,
          )}
        >
          <Icon className="h-5 w-5 lg:h-6 lg:w-6" />
        </span>
      </div>
      {loading ? (
        <>
          <Skeleton className="mt-1.5 h-7 w-24 rounded" />
          <Skeleton className="mt-3 mb-1 h-4 w-32 max-w-full rounded" />
        </>
      ) : (
        <>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[length:var(--fs-heading)] 2xl:text-[length:var(--fs-display)] font-bold leading-none text-text-primary">
            {value}
          </div>
          <div className="mt-2 flex min-h-6 flex-wrap items-center gap-1.5 text-[length:var(--fs-sm)] text-text-secondary">
            {children}
          </div>
        </>
      )}
    </div>
  );
}

const formatMoneyValue = (amount: number | null | undefined, hideMoney: boolean) =>
  hideMoney ? HIDDEN_VALUE_MASK : formatMoney(amount);

interface ComparisonLineProps {
  comparison?: DashboardComparison;
  /** count: chênh lệch theo số lượng · percent: theo phần trăm (doanh thu) */
  mode: "count" | "percent";
}

/** "+3 so với 29/11". Không có dữ liệu so sánh (ngoài phạm vi xem, tiền bị ẩn) → không hiện gì */
function ComparisonLine({ comparison, mode }: ComparisonLineProps) {
  if (comparison?.change == null) return null;
  const { change, changePercent, comparedTo } = comparison;

  const [, month, day] = comparedTo.split("-");
  const suffix = mode === "count" ? `so với ${day}/${month}` : "so với cùng kỳ tháng trước";

  if (mode === "percent" && changePercent == null) return <span>Cùng kỳ tháng trước chưa có doanh thu</span>;
  if (change === 0) return <span>Không đổi {suffix}</span>;

  const up = change > 0;
  const Icon = up ? TrendingUp : TrendingDown;
  const amount = mode === "count" ? formatNumber(change) : `${formatNumber(changePercent ?? 0)}%`;
  return (
    <span>
      <span className={cn("font-medium", up ? "text-success" : "text-error")}>
        <Icon className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />
        {up && "+"}
        {amount}
      </span>{" "}
      {suffix}
    </span>
  );
}

interface SummaryCardsProps {
  /** undefined = đang tải hoặc tải lỗi → hiện "—", không hiện 0 */
  summary?: DashboardSummary;
  /** Tiền HĐ bị ẩn theo vai trò */
  hideMoney: boolean;
  loading: boolean;
}

export function SummaryCards({ summary, hideMoney, loading }: SummaryCardsProps) {
  const vehicles = summary?.vehiclesRenting;
  const notStartedCount = summary?.contractsActive.notStartedCount ?? 0;

  return (
    <div className="grid grid-cols-2 gap-3 lg:gap-4 xl:grid-cols-4">
      <StatCard
        icon={Truck}
        iconClass="bg-primary-light text-primary"
        label="Xe đang cho thuê"
        loading={loading}
        value={
          vehicles ? (
            <span>
              {vehicles.renting}
              <span className="ml-1.5 text-[length:var(--fs-title)] font-normal text-text-secondary">xe</span>
            </span>
          ) : (
            "—"
          )
        }
      >
        {vehicles && `Tổng số ${vehicles.total} xe`}
      </StatCard>

      <StatCard
        icon={FileText}
        iconClass="bg-info-light text-info"
        label="Hợp đồng hiệu lực"
        loading={loading}
        value={
          <>
            {summary?.contractsActive.count ?? "—"}
            {notStartedCount > 0 && (
              <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[length:var(--fs-sm)] font-medium leading-5 text-text-secondary">
                {notStartedCount} chưa bắt đầu
              </span>
            )}
          </>
        }
      >
        <ComparisonLine comparison={summary?.contractsActive.comparison} mode="count" />
      </StatCard>

      <StatCard
        icon={Banknote}
        iconClass="bg-success-light text-success"
        label="Doanh thu tháng này"
        loading={loading}
        value={formatMoneyValue(summary?.revenueThisMonth.amount, hideMoney)}
      >
        {!hideMoney && (
          <ComparisonLine comparison={summary?.revenueThisMonth.comparison} mode="percent" />
        )}
      </StatCard>

      <StatCard
        icon={ReceiptText}
        iconClass="bg-error-light text-error"
        label="Công nợ chưa xuất hóa đơn"
        loading={loading}
        value={formatMoneyValue(summary?.uninvoicedDebt.amount, hideMoney)}
      >
        {summary && "Hợp đồng đang hiệu lực, đã gồm VAT"}
      </StatCard>
    </div>
  );
}
