import { useQuery } from "@tanstack/react-query";
import {
  getDashboardSummary,
  getDashboardCharts,
  getDashboardAlerts,
} from "@/api/dashboard.api";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { usePermission } from "@/hooks/usePermission";
import { HIDDEN_FIELDS } from "@/constants/hiddenFields";
import { cn } from "@/lib/utils";
import { ExpiryListCard } from "@/pages/dashboard/components/ExpiryListCard";
import { MonthlyMoneyChart } from "@/pages/dashboard/components/MonthlyMoneyChart";
import { SummaryCards } from "@/pages/dashboard/components/SummaryCards";
import type { DashboardAlerts, DashboardCharts, DashboardSummary } from "@/types/dashboard.types";

export default function DashboardPage() {
  // Tiền HĐ bị ẩn theo vai trò (contracts.totals) → thẻ doanh thu, thẻ công nợ và biểu đồ doanh thu
  // hiện "******" (BE trả `amount: null`, đừng vẽ thành 0). Biểu đồ chi phí không theo key này mà theo quyền
  const { hasPermission, isFieldHidden } = usePermission();
  const hideMoney = isFieldHidden(HIDDEN_FIELDS.contracts.totals);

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

  // BE bỏ key `expensesByMonth` khi thiếu expenses.view_all. Chưa có dữ liệu thì đoán theo quyền để khung không nhảy
  const showExpenses = charts ? !!charts.expensesByMonth : hasPermission("expenses.view_all");
  const chartState = {
    loading: chartsQuery.isLoading,
    error: chartsQuery.isError && !charts,
    onRetry: () => chartsQuery.refetch(),
  };
  const alertState = {
    loading: alertsQuery.isLoading,
    error: alertsQuery.isError && !alerts,
    onRetry: () => alertsQuery.refetch(),
  };

  return (
    <div className="flex flex-col gap-[var(--sp-section)]">
      {/* Page title */}
      <div>
        <h1 className="text-[length:var(--fs-heading)] font-semibold text-text-primary leading-tight">
          Tổng quan
        </h1>
      </div>

      {/* ── Section 1: Summary Cards ── */}
      <SummaryCards
        summary={summary}
        hideMoney={hideMoney}
        loading={summaryQuery.isLoading}
      />

      {/* ── Section 2: Charts — không xem được chi phí thì biểu đồ doanh thu chiếm cả hàng ── */}
      <div className={cn("grid grid-cols-1 gap-3 lg:gap-4", showExpenses && "lg:grid-cols-2")}>
        <MonthlyMoneyChart
          title="Doanh thu 12 tháng gần nhất (chưa gồm VAT)"
          label="Doanh thu"
          color="var(--color-primary)"
          emptyLabel="Chưa có doanh thu trong 12 tháng gần nhất"
          data={charts?.revenueByMonth ?? []}
          hideMoney={hideMoney}
          {...chartState}
        />
        {showExpenses && (
          <MonthlyMoneyChart
            title="Chi phí 12 tháng gần nhất"
            label="Chi phí"
            color="color-mix(in srgb, var(--color-accent) 75%, black)"
            emptyLabel="Chưa có chi phí trong 12 tháng gần nhất"
            note={hasPermission("expenses.view_sensitive") ? undefined : "Chưa gồm chi phí nhạy cảm"}
            data={charts?.expensesByMonth ?? []}
            {...chartState}
          />
        )}
      </div>

      {/* ── Section 3: Sắp / đã hết hạn ── */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4">
        <ExpiryListCard
          title="Bảo hiểm / Đăng kiểm sắp hết hạn"
          items={(alerts?.expiringDocuments ?? []).map((doc, i) => ({
            key: `${doc.vehicle.id}-${doc.documentType}-${i}`,
            title: doc.vehicle.model,
            subtitle: `${doc.documentType === "insurance" ? "Bảo hiểm" : "Đăng kiểm"} · ${doc.vehicle.serialNumber}`,
            date: doc.expiryDate,
            daysRemaining: doc.daysRemaining,
            to: hasPermission("vehicles.view") ? `/vehicles/${doc.vehicle.id}` : undefined,
          }))}
          {...alertState}
        />
        <ExpiryListCard
          title="Hợp đồng sắp hết hạn"
          items={(alerts?.expiringContracts ?? []).map((contract) => ({
            key: contract.id,
            title: contract.contractNumber ?? "—",
            subtitle: contract.customer.displayName,
            date: contract.endDate,
            daysRemaining: contract.daysRemaining,
            to: hasPermission("contracts.view") ? `/contracts/${contract.id}` : undefined,
          }))}
          {...alertState}
        />
      </div>
    </div>
  );
}
