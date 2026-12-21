import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import {
  Truck,
  FileText,
  Banknote,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { AppTooltip } from "@/components/shared/AppTooltip";
import {
  getDashboardSummary,
  getDashboardCharts,
  getDashboardAlerts,
} from "@/api/dashboard.api";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { formatDate } from "@/utils/format";
import { usePermission } from "@/hooks/usePermission";
import { HIDDEN_FIELDS, HIDDEN_VALUE_MASK } from "@/constants/hiddenFields";

// ─── Types (camelCase — khớp BE JsonNamingPolicy.CamelCase) ──────────────────

interface DashboardSummary {
  vehiclesRenting: { renting: number; total: number };
  /** count không còn tính HĐ chưa bắt đầu (status not_started) — số đó nằm ở notStartedCount */
  /** count đã BAO GỒM HĐ hết hạn — không cộng với contractsExpired.count */
  contractsActive: { count: number; notStartedCount?: number };
  /** Số HĐ active đã quá endDate (tập con của contractsActive.count) */
  contractsExpired?: { count: number };
  // amount là `null` khi tiền HĐ bị ẩn theo vai trò (contracts.totals, docs-12122026-hidden-fields-totals-null)
  revenueThisMonth: { amount?: number | null; month: string };
  uninvoicedDebt: { amount?: number | null };
}

// amount là `null` khi tiền HĐ bị ẩn theo vai trò — đừng vẽ thành 0
interface RevenueByMonth {
  month: string;
  amount?: number | null;
}
interface TopCustomer {
  customer: { id: string; displayName: string };
  amount?: number | null;
}

interface ExpiringDocument {
  vehicle: { id: string; model: string; serialNumber: string };
  documentType: "insurance" | "inspection";
  expiryDate: string;
  daysRemaining: number;
}

interface ExpiringContract {
  id: string;
  contractNumber: string | null;
  customer: { id: string; displayName: string };
  endDate: string;
  daysRemaining: number;
  status: string;
}

interface DashboardCharts {
  revenueByMonth: RevenueByMonth[];
  topCustomersByRevenue: TopCustomer[];
}

interface DashboardAlerts {
  expiringDocuments: ExpiringDocument[];
  expiringContracts: ExpiringContract[];
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatCurrency(amount?: number | null): string {
  if (amount == null) return "—";
  if (amount >= 1_000_000) {
    const m = amount / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)} triệu ₫`;
  }
  return amount.toLocaleString("vi-VN") + "₫";
}

function formatCurrencyFull(amount?: number | null): string {
  if (amount == null) return "—";
  return amount.toLocaleString("vi-VN") + "₫";
}

function formatMonth(monthStr: string): string {
  const [year, month] = monthStr.split("-");
  return `T${parseInt(month)}/${year.slice(2)}`;
}

function getDaysChipClass(days: number): string {
  if (days < 0) return "bg-error-light text-error";
  if (days <= 7) return "bg-error-light text-error";
  if (days <= 15) return "bg-warning-light text-warning";
  return "bg-success-light text-success";
}

function getDaysLabel(days: number): string {
  if (days < 0) return "Đã hết hạn";
  return `Còn ${days} ngày`;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function SummaryCardSkeleton() {
  return (
    <div className="bg-bg-card rounded-lg border border-border shadow-card p-4 flex flex-col gap-3">
      <Skeleton className="h-4 w-28 rounded" />
      <Skeleton className="h-8 w-20 rounded" />
      <Skeleton className="h-3 w-36 rounded" />
    </div>
  );
}

function EmptyAlert({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
      <CheckCircle2 className="h-8 w-8 text-success" />
      <p className="text-[14px] text-text-secondary">{label}</p>
    </div>
  );
}

// Custom tooltip cho Recharts
function RevenueTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload: RevenueByMonth }[];
}) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  const [year, month] = d.month.split("-");
  return (
    <div className="rounded-lg border border-border bg-bg-card px-3 py-2 shadow-card text-[13px]">
      <p className="font-medium text-text-primary">
        Tháng {parseInt(month)}/{year}
      </p>
      <p className="text-primary font-semibold">
        {formatCurrencyFull(d.amount)}
      </p>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const navigate = useNavigate();
  // Tiền HĐ bị ẩn theo vai trò (contracts.totals) → MỌI số tiền của dashboard (thẻ doanh thu, công nợ, top khách hàng)
  // hiện "******", 2 biểu đồ thay bằng khung "******" (BE trả `amount: null`, đừng vẽ thành 0)
  const { isFieldHidden } = usePermission();
  const hideMoney = isFieldHidden(HIDDEN_FIELDS.contracts.totals);

  const now = new Date();
  const subtitleMonth = `${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`;

  const summaryQuery = useQuery<DashboardSummary>({
    queryKey: QUERY_KEYS.dashboard.summary,
    queryFn: getDashboardSummary,
  });

  const chartsQuery = useQuery<DashboardCharts>({
    queryKey: QUERY_KEYS.dashboard.charts,
    queryFn: getDashboardCharts,
  });

  // Alerts cần fresh hơn 2 endpoint trên (theo spec)
  const alertsQuery = useQuery<DashboardAlerts>({
    queryKey: QUERY_KEYS.dashboard.alerts,
    queryFn: getDashboardAlerts,
    staleTime: 1000 * 30,
  });

  const summary = summaryQuery.data;
  const charts = chartsQuery.data;
  const alerts = alertsQuery.data;

  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  // Top customer max amount để tính % bar width
  const topCustomers = charts?.topCustomersByRevenue ?? [];
  const maxCustomerAmount =
    topCustomers.length > 0
      ? Math.max(1, ...topCustomers.map((c) => c.amount ?? 0))
      : 1;

  return (
    <div className="flex flex-col gap-[var(--sp-section)]">
      {/* Page title */}
      <div>
        <h1 className="text-[length:var(--fs-heading)] font-semibold text-text-primary leading-tight">
          Tổng quan
        </h1>
        <p className="text-[length:var(--fs-nav)] text-text-secondary mt-1">
          Tổng quan hệ thống — Tháng {subtitleMonth}
        </p>
      </div>

      {/* ── Section 1: Summary Cards ── */}
      <div className="grid grid-cols-2 gap-3 lg:gap-4 lg:grid-cols-4">
        {summaryQuery.isLoading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <SummaryCardSkeleton key={i} />
          ))
        ) : (
          <>
            {/* Card 1 — Xe đang cho thuê */}
            <div className="bg-bg-card rounded-lg border border-border shadow-card p-[var(--sp-card)] flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <p className="text-[length:var(--fs-sm)] font-medium text-text-secondary uppercase tracking-wide">
                  Xe đang cho thuê
                </p>
                <Truck className="h-4 w-4 lg:h-5 lg:w-5 text-primary shrink-0" />
              </div>
              <p className="text-[length:var(--fs-display)] font-bold text-text-primary leading-none">
                {summary?.vehiclesRenting.renting ?? 0}
                <span className="text-[length:var(--fs-title)] font-normal text-text-secondary ml-1">
                  / {summary?.vehiclesRenting.total ?? 0}
                </span>
              </p>
              <p className="text-[length:var(--fs-sm)] text-text-secondary">
                {summary && summary.vehiclesRenting.total > 0
                  ? `${Math.round((summary.vehiclesRenting.renting / summary.vehiclesRenting.total) * 100)}% đang hoạt động`
                  : "—"}
              </p>
            </div>

            {/* Card 2 — Hợp đồng hiệu lực */}
            <div className="bg-bg-card rounded-lg border border-border shadow-card p-[var(--sp-card)] flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <p className="text-[length:var(--fs-sm)] font-medium text-text-secondary uppercase tracking-wide">
                  Hợp đồng hiệu lực
                </p>
                <FileText className="h-4 w-4 lg:h-5 lg:w-5 text-success shrink-0" />
              </div>
              <p className="text-[length:var(--fs-display)] font-bold text-text-primary leading-none">
                {summary?.contractsActive.count ?? 0}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex w-fit items-center rounded-full px-2 py-0.5 text-[length:var(--fs-sm)] font-medium bg-primary-light text-primary">
                  Đang hiệu lực
                </span>
                {(summary?.contractsExpired?.count ?? 0) > 0 && (
                  <span className="inline-flex w-fit items-center rounded-full px-2 py-0.5 text-[length:var(--fs-sm)] font-medium bg-error-light text-error">
                    {summary?.contractsExpired?.count} quá hạn
                  </span>
                )}
                {(summary?.contractsActive.notStartedCount ?? 0) > 0 && (
                  <span className="inline-flex w-fit items-center rounded-full px-2 py-0.5 text-[length:var(--fs-sm)] font-medium bg-gray-100 text-gray-600">
                    {summary?.contractsActive.notStartedCount} chưa bắt đầu
                  </span>
                )}
              </div>
            </div>

            {/* Card 3 — Doanh thu tháng này */}
            <div className="bg-bg-card rounded-lg border border-border shadow-card p-[var(--sp-card)] flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <p className="text-[length:var(--fs-sm)] font-medium text-text-secondary uppercase tracking-wide">
                  Doanh thu tháng này
                </p>
                <Banknote className="h-4 w-4 lg:h-5 lg:w-5 text-success shrink-0" />
              </div>
              <p className="text-[length:var(--fs-display)] font-bold text-success leading-none">
                {hideMoney
                  ? HIDDEN_VALUE_MASK
                  : summary?.revenueThisMonth.amount != null
                    ? formatCurrency(summary.revenueThisMonth.amount)
                    : "—"}
              </p>
              <p className="text-[length:var(--fs-sm)] text-text-secondary">
                {summary?.revenueThisMonth.month
                  ? (() => {
                      const [y, m] = summary.revenueThisMonth.month.split("-");
                      return `Tháng ${parseInt(m)}/${y}`;
                    })()
                  : "—"}
              </p>
            </div>

            {/* Card 4 — Công nợ chưa xuất HĐ */}
            <div className="bg-bg-card rounded-lg border border-border shadow-card p-[var(--sp-card)] flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <p className="text-[length:var(--fs-sm)] font-medium text-text-secondary uppercase tracking-wide">
                  Công nợ chưa xuất HĐ
                </p>
                <AlertCircle className="h-4 w-4 lg:h-5 lg:w-5 text-error shrink-0" />
              </div>
              <p
                className={`text-[length:var(--fs-display)] font-bold leading-none ${
                  !hideMoney && (summary?.uninvoicedDebt.amount ?? 0) > 0
                    ? "text-error"
                    : "text-text-primary"
                }`}
              >
                {hideMoney
                  ? HIDDEN_VALUE_MASK
                  : summary?.uninvoicedDebt.amount != null
                    ? formatCurrency(summary.uninvoicedDebt.amount)
                    : "—"}
              </p>
              <p className="text-[length:var(--fs-sm)] text-text-secondary">
                Chưa xuất hoá đơn
              </p>
            </div>
          </>
        )}
      </div>

      {/* ── Section 2: Charts — cả 2 biểu đồ đều là tiền → hiện "******" khi tiền bị ẩn ── */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4">
        {/* Chart trái — Bar chart doanh thu 12 tháng */}
        <div className="bg-bg-card rounded-lg border border-border shadow-card p-[var(--sp-card)]">
          <p className="mb-3 border-b border-border pb-3 text-[length:var(--fs-nav)] font-semibold text-text-primary">
            Doanh thu 12 tháng gần nhất
          </p>
          {hideMoney ? (
            <div className="flex h-[220px] items-center justify-center text-[length:var(--fs-display)] font-bold tracking-widest text-text-secondary">
              {HIDDEN_VALUE_MASK}
            </div>
          ) : chartsQuery.isLoading ? (
            <Skeleton className="h-[220px] w-full rounded-md" />
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart
                data={charts?.revenueByMonth ?? []}
                margin={{ top: 4, right: 8, left: 0, bottom: 24 }}
                barCategoryGap="30%"
              >
                <XAxis
                  dataKey="month"
                  tickFormatter={formatMonth}
                  tick={{ fontSize: 11, fill: "#718096" }}
                  angle={-40}
                  textAnchor="end"
                  interval={0}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  tickFormatter={(v) => `${Math.round(v / 1_000_000)}M`}
                  tick={{ fontSize: 11, fill: "#718096" }}
                  tickLine={false}
                  axisLine={false}
                  width={36}
                />
                <RechartsTooltip
                  content={<RevenueTooltip />}
                  cursor={{ fill: "#F4F6F8" }}
                />
                <Bar dataKey="amount" radius={[4, 4, 0, 0]}>
                  {(charts?.revenueByMonth ?? []).map((entry) => (
                    <Cell
                      key={entry.month}
                      fill={
                        entry.month === currentMonth ? "#1A5FAB" : "#B5D4F4"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Chart phải — Top 5 khách hàng (Tailwind div bars) */}
        <div className="bg-bg-card rounded-lg border border-border shadow-card p-[var(--sp-card)]">
          <p className="mb-3 border-b border-border pb-3 text-[length:var(--fs-nav)] font-semibold text-text-primary">
            Top 5 khách hàng theo doanh thu
          </p>
          {chartsQuery.isLoading ? (
            <div className="flex flex-col gap-4 pt-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex flex-col gap-1.5">
                  <Skeleton className="h-3 w-40 rounded" />
                  <Skeleton
                    className="h-5 rounded-full"
                    style={{ width: `${80 - i * 12}%` }}
                  />
                </div>
              ))}
            </div>
          ) : topCustomers.length === 0 ? (
            <EmptyAlert label="Chưa có dữ liệu khách hàng" />
          ) : (
            <div className="flex flex-col gap-3 pt-1">
              {topCustomers.map((item, idx) => {
                const pct = hideMoney ? 0 : Math.round(((item.amount ?? 0) / maxCustomerAmount) * 100);
                return (
                  <div key={item.customer.id} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[length:var(--fs-body)] font-medium text-text-primary truncate">
                        <span className="text-text-secondary mr-1.5">
                          {idx + 1}.
                        </span>
                        {item.customer.displayName}
                      </span>
                      <span className="text-[length:var(--fs-body)] font-semibold text-success shrink-0">
                        {hideMoney ? HIDDEN_VALUE_MASK : formatCurrency(item.amount)}
                      </span>
                    </div>
                    <div className="h-[8px] w-full rounded-full bg-success-light overflow-hidden">
                      <div
                        className="h-full rounded-full bg-success transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ── Section 3: Alert Tables ── */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4">
        {/* Bảng trái — Bảo hiểm / Đăng kiểm sắp hết hạn */}
        <div className="bg-bg-card rounded-lg border border-border shadow-card p-[var(--sp-card)]">
          <p className="mb-3 border-b border-border pb-3 text-[length:var(--fs-nav)] font-semibold text-text-primary">
            Bảo hiểm / Đăng kiểm sắp hết hạn
          </p>
          {alertsQuery.isLoading ? (
            <div className="flex flex-col gap-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full rounded-md" />
              ))}
            </div>
          ) : !alerts?.expiringDocuments.length ? (
            <EmptyAlert label="Không có cảnh báo hết hạn" />
          ) : (
            <div className="overflow-hidden rounded-lg border border-border">
              <table className="w-full text-[length:var(--fs-base)]">
                <thead>
                  <tr className="bg-[#F4F6F8] border-b border-border">
                    <th className="text-left px-3 py-2 text-[length:var(--fs-sm)] font-semibold text-text-secondary uppercase tracking-wide">
                      Xe
                    </th>
                    {/* Ẩn cột Loại trên mobile */}
                    <th className="hidden sm:table-cell text-left px-3 py-2 text-[length:var(--fs-sm)] font-semibold text-text-secondary uppercase tracking-wide">
                      Loại
                    </th>
                    <th className="text-left px-3 py-2 text-[length:var(--fs-sm)] font-semibold text-text-secondary uppercase tracking-wide">
                      Ngày HH
                    </th>
                    <th className="text-left px-3 py-2 text-[length:var(--fs-sm)] font-semibold text-text-secondary uppercase tracking-wide">
                      Còn lại
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {alerts.expiringDocuments.map((doc, i) => (
                    <tr
                      key={`${doc.vehicle.id}-${doc.documentType}-${i}`}
                      className="border-b border-border last:border-0 hover:bg-[#F4F6F8] transition-colors"
                    >
                      <td className="px-3 py-2">
                        <p className="font-medium text-text-primary leading-tight">
                          {doc.vehicle.model}
                        </p>
                        <p className="text-[length:var(--fs-sm)] text-text-secondary">
                          {doc.vehicle.serialNumber}
                        </p>
                      </td>
                      {/* Ẩn cột Loại trên mobile */}
                      <td className="hidden sm:table-cell px-3 py-2">
                        <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[length:var(--fs-sm)] font-medium bg-[#EAF4FB] text-[#2980B9]">
                          {doc.documentType === "insurance"
                            ? "Bảo hiểm"
                            : "Đăng kiểm"}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-text-primary whitespace-nowrap">
                        {formatDate(doc.expiryDate)}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[length:var(--fs-sm)] font-medium whitespace-nowrap ${getDaysChipClass(doc.daysRemaining)}`}
                        >
                          {getDaysLabel(doc.daysRemaining)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Bảng phải — Hợp đồng sắp hết hạn */}
        <div className="bg-bg-card rounded-lg border border-border shadow-card p-[var(--sp-card)]">
          <p className="mb-3 border-b border-border pb-3 text-[length:var(--fs-nav)] font-semibold text-text-primary">
            Hợp đồng sắp hết hạn
          </p>
          {alertsQuery.isLoading ? (
            <div className="flex flex-col gap-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full rounded-md" />
              ))}
            </div>
          ) : !alerts?.expiringContracts.length ? (
            <EmptyAlert label="Không có cảnh báo hết hạn" />
          ) : (
            <div className="overflow-hidden rounded-lg border border-border">
              <table className="w-full text-[length:var(--fs-base)]">
                <thead>
                  <tr className="bg-[#F4F6F8] border-b border-border">
                    <th className="text-left px-3 py-2 text-[length:var(--fs-sm)] font-semibold text-text-secondary uppercase tracking-wide">
                      Số HĐ
                    </th>
                    {/* Ẩn cột Khách hàng trên mobile */}
                    <th className="hidden sm:table-cell text-left px-3 py-2 text-[length:var(--fs-sm)] font-semibold text-text-secondary uppercase tracking-wide">
                      Khách hàng
                    </th>
                    <th className="text-left px-3 py-2 text-[length:var(--fs-sm)] font-semibold text-text-secondary uppercase tracking-wide">
                      Ngày HH
                    </th>
                    <th className="text-left px-3 py-2 text-[length:var(--fs-sm)] font-semibold text-text-secondary uppercase tracking-wide">
                      Còn lại
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {alerts.expiringContracts.map((contract) => (
                    <tr
                      key={contract.id}
                      className="border-b border-border last:border-0 hover:bg-[#F4F6F8] transition-colors cursor-pointer"
                      onClick={() => navigate(`/contracts/${contract.id}`)}
                    >
                      <td className="px-3 py-2 max-w-[120px]">
                        <AppTooltip content={contract.contractNumber} onlyWhenTruncated>
                          <p className="font-medium text-primary truncate">
                            {contract.contractNumber ?? "—"}
                          </p>
                        </AppTooltip>
                        {/* Hiện tên KH inline trên mobile thay vì cột riêng */}
                        <p className="sm:hidden text-[length:var(--fs-sm)] text-text-secondary truncate mt-0.5">
                          {contract.customer.displayName}
                        </p>
                      </td>
                      {/* Ẩn cột Khách hàng trên mobile */}
                      <td className="hidden sm:table-cell px-3 py-2 text-text-primary">
                        <span className="truncate block max-w-[120px]">
                          {contract.customer.displayName}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-text-primary whitespace-nowrap">
                        {formatDate(contract.endDate)}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[length:var(--fs-sm)] font-medium whitespace-nowrap ${getDaysChipClass(contract.daysRemaining)}`}
                        >
                          {getDaysLabel(contract.daysRemaining)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
