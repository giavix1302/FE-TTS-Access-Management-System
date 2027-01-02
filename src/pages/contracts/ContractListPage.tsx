import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { usePermission } from "@/hooks/usePermission";
import { DataScopeNotice } from "@/components/shared/DataScopeNotice";
import { useQuery } from "@tanstack/react-query";
import { CreateContractDialog } from "@/pages/contracts/components/CreateContractDialog";
import { FrameworkChip } from "@/pages/contracts/components/FrameworkChip";
import { CONTRACT_TYPE_OPTIONS, isFrameworkContract } from "@/constants/contractType";
import { ContractExpiredChip } from "@/pages/contracts/components/ContractExpiredChip";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { type ColumnDef, type PaginationState } from "@tanstack/react-table";
import { Plus, CalendarIcon, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DateRange } from "@/components/shared/DateRange";
import { DatePicker } from "@/components/shared/DatePicker";
import { DataTable } from "@/components/shared/DataTable";
import { Pagination } from "@/components/shared/Pagination";
import { PageHeader } from "@/components/shared/PageHeader";
import { FilterToolbar } from "@/components/shared/FilterToolbar";
import { getContracts } from "@/api/contracts.api";
import { CustomerFilterPicker, type CustomerFilterValue } from "@/components/shared/CustomerFilterPicker";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { daysUntil, formatMoney, formatDate } from "@/utils/format";
import { useDebounce } from "@/hooks/useDebounce";
import {
  getContractStatusBadge,
  CONTRACT_STATUS_OPTIONS,
} from "@/constants/contractStatus";
import type { ContractListItem } from "@/types/contract.types";
import { HIDDEN_FIELDS, HIDDEN_VALUE_MASK } from "@/constants/hiddenFields";

const CUSTOMER_TYPE_LABELS: Record<string, string> = {
  individual: "Cá nhân",
  business: "Doanh nghiệp",
};

const PAGE_SIZE = 10;

// Ô "Thời gian" đỏ khi HĐ đang thực hiện mà còn ≤ 7 ngày là đến ngày kết thúc (hoặc đã quá).
// `reason` = nội dung tooltip giải thích vì sao đỏ. HĐ đã hết hạn thì không cần (đã có chip "Hết hạn" bên cạnh)
function getNearEnd(c: { status: string; endDate?: string; isExpired?: boolean }): { isNearEnd: boolean; reason?: string } {
  if (c.status !== "active" || !c.endDate) return { isNearEnd: false };
  const days = daysUntil(c.endDate);
  if (days > 7) return { isNearEnd: false };
  if (c.isExpired) return { isNearEnd: true };
  const endText = formatDate(c.endDate);
  return {
    isNearEnd: true,
    reason:
      days <= 0
        ? `Hôm nay là ngày kết thúc hợp đồng (${endText})`
        : `Sắp hết hạn: còn ${days} ngày là đến ngày kết thúc (${endText})`,
  };
}

// ─── ContractListPage ─────────────────────────────────────────────────────────
export default function ContractListPage() {
  const navigate = useNavigate();
  const { hasPermission, isFieldHidden } = usePermission();
  // Tổng tiền HĐ bị ẩn theo vai trò → cột "Giá trị" hiện ****** (BE trả null, đừng hiện 0 ₫)
  const hideTotal = isFieldHidden(HIDDEN_FIELDS.contracts.totals);
  const canCreate = hasPermission("contracts.create");
  const [createOpen, setCreateOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  // "" = tất cả, "true" = chỉ HĐ hết hạn, "false" = loại HĐ hết hạn (gửi nguyên chuỗi lên BE)
  const [expiredFilter, setExpiredFilter] = useState("");
  const [customerFilter, setCustomerFilter] = useState<CustomerFilterValue | null>(null);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  });

  const debouncedSearch = useDebounce(search, 400);
  const page = pagination.pageIndex + 1;

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: [
      ...QUERY_KEYS.contracts.all,
      {
        search: debouncedSearch,
        status: statusFilter,
        contractType: typeFilter,
        isExpired: expiredFilter,
        customerId: customerFilter?.id,
        fromDate,
        toDate,
        page,
        pageSize: pagination.pageSize,
      },
    ],
    queryFn: () =>
      getContracts({
        search: debouncedSearch || undefined,
        status: statusFilter || undefined,
        contract_type: typeFilter || undefined,
        is_expired: expiredFilter || undefined,
        customer_id: customerFilter?.id || undefined,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
        page,
        page_size: pagination.pageSize,
      }),
  });

  const contracts: ContractListItem[] = data?.data ?? [];
  const meta = data?.meta;

  // Lỗi tải (toast đã báo ở QueryCache) — không hiện nhầm thành "không có hợp đồng"
  const retryButton = (
    <Button
      size="sm"
      variant="outline"
      className="cursor-pointer"
      disabled={isFetching}
      onClick={() => refetch()}
    >
      <RefreshCw
        className={`h-4 w-4 mr-1 ${isFetching ? "animate-spin" : ""}`}
      />
      Thử lại
    </Button>
  );

  const resetPage = () => setPagination((p) => ({ ...p, pageIndex: 0 }));

  // ─── Columns (desktop) ───────────────────────────────────────────────────────
  const columns: ColumnDef<ContractListItem>[] = [
    {
      id: "contract_number",
      header: "Số hợp đồng",
      // size = độ rộng cố định (DataTable gán width + maxWidth cho cột)
      size: 220,
      cell: ({ row }) => (
        <div>
          <AppTooltip content={row.original.contractNumber} onlyWhenTruncated>
            <p className="truncate font-semibold text-text-primary">
              {row.original.contractNumber || "Chưa có số HĐ"}
            </p>
          </AppTooltip>
          <p className="mt-0.5 flex items-center gap-2 text-[length:var(--fs-sm)] text-text-secondary">
            {formatDate(row.original.createdAt)}
            <FrameworkChip contractType={row.original.contractType} className="px-2 text-[10px]" />
          </p>
        </div>
      ),
    },
    {
      id: "customer",
      header: "Khách hàng",
      size: 320,
      cell: ({ row }) => (
        <div>
          <AppTooltip content={row.original.customer.displayName} onlyWhenTruncated>
            <p className="truncate text-text-primary">
              {row.original.customer.displayName}
            </p>
          </AppTooltip>
          <span className="inline-block rounded-full bg-gray-100 text-gray-600 text-[10px] px-2 py-0.5 mt-0.5">
            {CUSTOMER_TYPE_LABELS[row.original.customer.customerType] ??
              row.original.customer.customerType}
          </span>
        </div>
      ),
    },
    {
      id: "period",
      header: "Thời gian",
      size: 200,
      cell: ({ row }) => {
        const c = row.original;
        // HĐ chưa gán xe → không có endDate
        const { isNearEnd, reason: nearEndReason } = getNearEnd(c);
        const chip = (
          <span
            className={`inline-flex items-center gap-1 rounded-full text-xs px-2.5 py-1 ${
              isNearEnd
                ? "bg-error-light text-error border border-error"
                : "bg-primary-light text-primary"
            }`}
          >
            <CalendarIcon size={10} />
            {/* HĐ nguyên tắc không có ngày kết thúc */}
            {isFrameworkContract(c) ? (
              <>Từ {formatDate(c.startDate)}</>
            ) : (
              <DateRange from={c.startDate} to={c.endDate} iconSize={12} />
            )}
          </span>
        );
        return (
          <div className="space-y-1">
            {nearEndReason ? <AppTooltip content={nearEndReason}>{chip}</AppTooltip> : chip}
          </div>
        );
      },
    },
    {
      id: "vehicle_count",
      header: "Số xe",
      size: 90,
      cell: ({ row }) => (
        <span
          className={
            row.original.vehicleCount > 0
              ? "font-normal text-text-primary"
              : "text-error"
          }
        >
          {row.original.vehicleCount} xe
        </span>
      ),
    },
    {
            id: "total_amount",
            header: "Giá trị",
            size: 140,
            cell: ({ row }) => (
              <span className="font-medium text-text-primary">
                {hideTotal ? HIDDEN_VALUE_MASK : formatMoney(row.original.totalAmount)}
              </span>
            ),
          } satisfies ColumnDef<ContractListItem>,
    {
      id: "status",
      header: "Trạng thái",
      size: 240,
      cell: ({ row }) => {
        const { label, className } = getContractStatusBadge(
          row.original.status,
        );
        return (
          <div className="flex items-center gap-1.5">
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[length:var(--fs-sm)] font-medium ${className}`}
            >
              {label}
            </span>
            <ContractExpiredChip isExpired={row.original.isExpired} />
          </div>
        );
      },
    },
  ];

  return (
    <div className="flex flex-col gap-3 lg:gap-4">
      <PageHeader
        title="Hợp đồng"
        actions={
          canCreate ? (
            <Button
              onClick={() => setCreateOpen(true)}
              className="h-auto cursor-pointer rounded-lg border-0 bg-primary px-3 py-1.5 text-[length:var(--fs-sm)] text-white shadow-sm hover:bg-primary-dark sm:px-4 sm:py-2 sm:text-[length:var(--fs-base)]"
            >
              <Plus size={16} />
              Tạo hợp đồng
            </Button>
          ) : undefined
        }
      />

      <DataScopeNotice kind="contracts" />

      <FilterToolbar
        search={search}
        onSearchChange={(value) => {
          setSearch(value);
          resetPage();
        }}
        searchPlaceholder="Tìm số HĐ, tên khách hàng, tên viết tắt..."
        activeFilterCount={
          Number(!!statusFilter) +
          Number(!!typeFilter) +
          Number(!!expiredFilter) +
          Number(!!customerFilter) +
          Number(!!fromDate) +
          Number(!!toDate)
        }
        onClearFilters={() => {
          setStatusFilter("");
          setTypeFilter("");
          setExpiredFilter("");
          setCustomerFilter(null);
          setFromDate("");
          setToDate("");
          resetPage();
        }}
      >
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="text-[length:var(--fs-sm)] font-medium text-text-primary">
            Loại hợp đồng
          </span>
          <Select
            value={typeFilter || "_all"}
            onValueChange={(v) => {
              setTypeFilter(v === "_all" ? "" : v);
              resetPage();
            }}
          >
            <SelectTrigger className="w-full cursor-pointer border-border">
              <SelectValue placeholder="Tất cả loại" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="_all">Tất cả loại</SelectItem>
              {CONTRACT_TYPE_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="text-[length:var(--fs-sm)] font-medium text-text-primary">
            Trạng thái
          </span>
          <Select
            value={statusFilter || "_all"}
            onValueChange={(v) => {
              setStatusFilter(v === "_all" ? "" : v);
              resetPage();
            }}
          >
            <SelectTrigger className="w-full cursor-pointer border-border">
              <SelectValue placeholder="Tất cả trạng thái" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="_all">Tất cả trạng thái</SelectItem>
              {CONTRACT_STATUS_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="text-[length:var(--fs-sm)] font-medium text-text-primary">
            Hết hạn
          </span>
          <Select
            value={expiredFilter || "_all"}
            onValueChange={(v) => {
              setExpiredFilter(v === "_all" ? "" : v);
              resetPage();
            }}
          >
            <SelectTrigger className="w-full cursor-pointer border-border">
              <SelectValue placeholder="Tất cả" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="_all">Tất cả</SelectItem>
              <SelectItem value="true">Đã hết hạn</SelectItem>
              <SelectItem value="false">Chưa hết hạn</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="text-[length:var(--fs-sm)] font-medium text-text-primary">
            Khách hàng
          </span>
          <CustomerFilterPicker
            value={customerFilter}
            onChange={(value) => {
              setCustomerFilter(value);
              resetPage();
            }}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[length:var(--fs-sm)] font-medium text-text-primary">
            Từ ngày
          </span>
          <DatePicker
            value={fromDate}
            onChange={(v) => {
              setFromDate(v);
              resetPage();
            }}
            placeholder="Chọn ngày bắt đầu"
            maxDate={toDate}
            className="w-full"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[length:var(--fs-sm)] font-medium text-text-primary">
            Đến ngày
          </span>
          <DatePicker
            value={toDate}
            onChange={(v) => {
              setToDate(v);
              resetPage();
            }}
            placeholder="Chọn ngày kết thúc"
            minDate={fromDate}
            className="w-full"
          />
        </div>
      </FilterToolbar>

      <div className="rounded-lg border border-border bg-bg-card p-3 shadow-card">
        {/* Table — desktop */}
        <div className="hidden sm:block">
          <DataTable
            columns={columns}
            data={contracts}
            loading={isLoading}
            pagination={pagination}
            pageCount={meta?.totalPages ?? 1}
            onPaginationChange={setPagination}
            onRowClick={(row) => navigate(`/contracts/${row.id}`)}
            noWrap
            // Mọi cột đều có size: 220+320+200+90+140+240 = 1210. Hẹp hơn thì cuộn ngang; rộng hơn thì cột giãn đều
            minTableWidth={1210}
            emptyTitle={
              isError
                ? "Không tải được danh sách hợp đồng"
                : "Không tìm thấy hợp đồng nào"
            }
            emptyDescription={
              isError
                ? "Đã có lỗi khi tải dữ liệu, vui lòng thử lại"
                : "Thử thay đổi bộ lọc hoặc tạo hợp đồng mới"
            }
            emptyAction={
              isError ? (
                retryButton
              ) : canCreate ? (
                <Button
                  size="sm"
                  className="bg-primary hover:bg-primary-dark text-white cursor-pointer"
                  onClick={() => setCreateOpen(true)}
                >
                  <Plus className="h-4 w-4 mr-1" />
                  Tạo hợp đồng
                </Button>
              ) : undefined
            }
          />
        </div>

        {/* Card list — mobile */}
        <div className="flex flex-col gap-3 sm:hidden">
          {isLoading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="bg-bg-card rounded-xl border border-border p-4 space-y-2"
              >
                <div className="h-4 w-2/3 bg-bg-page rounded animate-pulse" />
                <div className="h-3 w-1/2 bg-bg-page rounded animate-pulse" />
                <div className="h-3 w-1/3 bg-bg-page rounded animate-pulse" />
              </div>
            ))
          ) : contracts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 gap-2 bg-bg-card rounded-xl border border-border">
              <p className="text-[length:var(--fs-base)] text-text-secondary">
                {isError
                  ? "Không tải được danh sách hợp đồng"
                  : "Không tìm thấy hợp đồng nào"}
              </p>
              {isError
                ? retryButton
                : canCreate && (
                    <Button
                      size="sm"
                      className="bg-primary hover:bg-primary-dark text-white mt-1 cursor-pointer"
                      onClick={() => setCreateOpen(true)}
                    >
                      <Plus className="h-4 w-4 mr-1" /> Tạo hợp đồng
                    </Button>
                  )}
            </div>
          ) : (
            contracts.map((c) => {
              const { label: statusLabel, className: statusClass } =
                getContractStatusBadge(c.status);
              const { isNearEnd, reason: nearEndReason } = getNearEnd(c);
              return (
                <div
                  key={c.id}
                  onClick={() => navigate(`/contracts/${c.id}`)}
                  className="bg-bg-card rounded-xl border border-border p-4 flex flex-col gap-3 cursor-pointer hover:border-primary hover:shadow-sm transition-all active:bg-bg-page"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-text-primary text-[length:var(--fs-base)] truncate">
                        {c.contractNumber || "Chưa có số HĐ"}
                      </p>
                      <p className="text-[length:var(--fs-sm)] text-text-secondary mt-0.5 truncate">
                        {c.customer.displayName}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusClass}`}
                      >
                        {statusLabel}
                      </span>
                      <ContractExpiredChip
                        isExpired={c.isExpired}
                        className="px-2 text-[10px] font-semibold"
                      />
                    </div>
                  </div>
                  <Separator />
                  <div className="flex flex-wrap gap-2">
                    <FrameworkChip contractType={c.contractType} className="px-2 text-[10px]" />
                    <span className="rounded-full bg-gray-100 text-gray-600 text-[10px] px-2 py-0.5">
                      {CUSTOMER_TYPE_LABELS[c.customer.customerType] ??
                        c.customer.customerType}
                    </span>
                    <AppTooltip content={nearEndReason}>
                      <span
                        className={`rounded-full text-[10px] px-2 py-0.5 flex items-center gap-1 ${
                          isNearEnd
                            ? "bg-error-light text-error border border-error"
                            : "bg-primary-light text-primary"
                        }`}
                      >
                        <CalendarIcon size={9} />
                        {isFrameworkContract(c) ? (
                          <>Từ {formatDate(c.startDate)}</>
                        ) : (
                          <DateRange from={c.startDate} to={c.endDate} iconSize={10} />
                        )}
                      </span>
                    </AppTooltip>
                    <span className="rounded-full bg-gray-100 text-gray-600 text-[10px] px-2 py-0.5">
                      {c.vehicleCount} xe
                    </span>
                    {(hideTotal || c.totalAmount != null) && (
                      <span className="rounded-full bg-primary-light text-primary text-[10px] px-2 py-0.5 font-semibold">
                        {hideTotal ? HIDDEN_VALUE_MASK : formatMoney(c.totalAmount)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {/* Pagination mobile */}
          {!isLoading && meta && (
            <Pagination
              pageIndex={pagination.pageIndex}
              totalPages={meta.totalPages}
              onPageChange={(pageIndex) =>
                setPagination((p) => ({ ...p, pageIndex }))
              }
              pageSize={pagination.pageSize}
              onPageSizeChange={(pageSize) =>
                setPagination({ pageIndex: 0, pageSize })
              }
            />
          )}
        </div>
      </div>

      <CreateContractDialog open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}
