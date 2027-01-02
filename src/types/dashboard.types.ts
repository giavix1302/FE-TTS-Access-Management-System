export interface MonthlyAmount {
  /** yyyy-MM */
  month: string;
  /** Doanh thu: `null` khi tiền HĐ bị ẩn theo vai trò (contracts.totals) — đừng vẽ thành 0 */
  amount?: number | null;
}

export interface DashboardCharts {
  /** Đủ 12 tháng gần nhất, tháng cũ trước, chưa gồm VAT */
  revenueByMonth: MonthlyAmount[];
  /** Theo ngày chi. Không có key = người xem thiếu `expenses.view_all` → ẩn biểu đồ (docs-29122026-dashboard-expenses) */
  expensesByMonth?: MonthlyAmount[];
}

/** So với cùng ngày tháng trước (docs-29122026-dashboard-expenses §3) */
export interface DashboardComparison {
  /** yyyy-MM-dd */
  comparedTo: string;
  /** previous / change / changePercent của doanh thu là `null` khi tiền HĐ bị ẩn theo vai trò */
  previous?: number | null;
  /** Dương = tăng, âm = giảm */
  change?: number | null;
  /** Không có key khi tháng trước = 0 */
  changePercent?: number | null;
}

export interface DashboardSummary {
  /** total không tính xe đã bán */
  vehiclesRenting: { renting: number; total: number };
  /** count không còn tính HĐ chưa bắt đầu (status not_started) — số đó nằm ở notStartedCount */
  /** count đã BAO GỒM HĐ hết hạn — không cộng với contractsExpired.count */
  /** Không có `comparison` (cả doanh thu) = vai trò chỉ xem được HĐ trong N ngày gần nhất → ẩn dòng so sánh */
  contractsActive: { count: number; notStartedCount?: number; comparison?: DashboardComparison };
  /** Số HĐ active đã quá endDate (tập con của contractsActive.count) */
  contractsExpired?: { count: number };
  // amount là `null` khi tiền HĐ bị ẩn theo vai trò (contracts.totals, docs-12122026-hidden-fields-totals-null)
  /** Chưa gồm VAT */
  revenueThisMonth: { amount?: number | null; month: string; comparison?: DashboardComparison };
  /** Đã gồm VAT */
  uninvoicedDebt: { amount?: number | null };
}

export interface ExpiringDocument {
  vehicle: { id: string; model: string; serialNumber: string };
  documentType: "insurance" | "inspection";
  expiryDate: string;
  daysRemaining: number;
}

export interface ExpiringContract {
  id: string;
  contractNumber: string | null;
  customer: { id: string; displayName: string };
  endDate: string;
  daysRemaining: number;
  status: string;
}

export interface DashboardAlerts {
  expiringDocuments: ExpiringDocument[];
  expiringContracts: ExpiringContract[];
}
