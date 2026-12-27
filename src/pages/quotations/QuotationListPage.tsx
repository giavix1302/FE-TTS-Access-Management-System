import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type ColumnDef, type PaginationState } from "@tanstack/react-table";
import { toast } from "sonner";
import { Download, Loader2, MapPin, Plus, RefreshCw, ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DatePicker } from "@/components/shared/DatePicker";
import { DataTable } from "@/components/shared/DataTable";
import { Pagination } from "@/components/shared/Pagination";
import { PageHeader } from "@/components/shared/PageHeader";
import { FilterToolbar } from "@/components/shared/FilterToolbar";
import { EmptyState } from "@/components/shared/EmptyState";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { getCustomers } from "@/api/customers.api";
import { getQuotationById, getQuotations } from "@/api/quotations.api";
import { getCustomerTypeBadge } from "@/constants/customerType";
import { getServiceErrorMessage } from "@/constants/serviceErrors";
import { usePermission } from "@/hooks/usePermission";
import { HIDDEN_FIELDS, HIDDEN_VALUE_MASK } from "@/constants/hiddenFields";
import { DataScopeNotice } from "@/components/shared/DataScopeNotice";
import { useDebounce } from "@/hooks/useDebounce";
import { downloadFile, getFreshDocumentUrl } from "@/utils/documentFile";
import { formatMoney, formatDate } from "@/utils/format";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { QuotationListItem } from "@/types/quotation.types";
import { QuotationFileChip } from "@/pages/quotations/components/QuotationFileChip";
import { QuotationFormDialog } from "@/pages/quotations/components/QuotationFormDialog";

const PAGE_SIZE = 10;

export default function QuotationListPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission, isFieldHidden } = usePermission();
  // Tổng tiền báo giá bị ẩn theo vai trò → hiện ****** (BE trả null, đừng hiện 0 ₫)
  const hideTotal = isFieldHidden(HIDDEN_FIELDS.quotations.totals);
  const canView = hasPermission("quotations.view");
  const canCreate = hasPermission("quotations.create");

  const [createOpen, setCreateOpen] = useState(false);
  const [createKey, setCreateKey] = useState(0);
  const [search, setSearch] = useState("");
  const [customerFilter, setCustomerFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: PAGE_SIZE });

  const debouncedSearch = useDebounce(search, 400);
  const page = pagination.pageIndex + 1;

  const { data: customersRes } = useQuery({
    queryKey: [...QUERY_KEYS.customers.all, { forContractFilter: true }],
    queryFn: () => getCustomers({ page: 1, page_size: 100 }),
    enabled: canView,
    staleTime: 60 * 1000,
  });

  const params = {
    search: debouncedSearch || undefined,
    customer_id: customerFilter || undefined,
    from_date: fromDate || undefined,
    to_date: toDate || undefined,
    page,
    page_size: pagination.pageSize,
  };

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: QUERY_KEYS.quotations.list(params),
    queryFn: () => getQuotations(params),
    enabled: canView,
  });
  const quotations = data?.data ?? [];
  const meta = data?.meta;

  const resetPage = () => setPagination((p) => ({ ...p, pageIndex: 0 }));

  const openCreate = () => {
    setCreateKey((k) => k + 1);
    setCreateOpen(true);
  };

  // List không có document → lấy chi tiết (dùng chung cache với trang chi tiết) rồi tải bằng SAS
  async function handleDownload(item: QuotationListItem) {
    setDownloadingId(item.id);
    try {
      const res = await queryClient.fetchQuery({
        queryKey: QUERY_KEYS.quotations.detail(item.id),
        queryFn: () => getQuotationById(item.id),
        // Lỗi tự toast ở catch (không để QueryCache báo thêm 1 lần); 404 không cần gọi lại
        meta: { silentError: true },
        retry: false,
      });
      const doc = res.data.document;
      if (!doc) {
        toast.error("Báo giá chưa có file");
        return;
      }
      await downloadFile(await getFreshDocumentUrl(doc), doc.fileName);
    } catch (err) {
      toast.error(getServiceErrorMessage(err));
    } finally {
      setDownloadingId(null);
    }
  }

  if (!canView) {
    return (
      <div className="rounded-lg border border-border bg-bg-card">
        <EmptyState
          icon={<ShieldOff className="h-7 w-7 text-text-secondary" />}
          title="Không có quyền xem bảng báo giá"
          description="Liên hệ quản trị viên nếu bạn cần truy cập."
        />
      </div>
    );
  }

  function renderDownload(item: QuotationListItem) {
    if (!item.hasFile) return null;
    return (
      <AppTooltip content="Tải file">
        <button
          type="button"
          aria-label="Tải file báo giá"
          disabled={downloadingId === item.id}
          onClick={(e) => {
            e.stopPropagation();
            handleDownload(item);
          }}
          className="cursor-pointer rounded-md p-1.5 text-text-secondary transition-colors hover:bg-primary-light hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          {downloadingId === item.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
        </button>
      </AppTooltip>
    );
  }

  const columns: ColumnDef<QuotationListItem>[] = [
    {
      id: "quotationNumber",
      header: "Số báo giá",
      size: 220,
      cell: ({ row }) => (
        <AppTooltip content={row.original.quotationNumber} onlyWhenTruncated>
          <p className="truncate font-semibold text-text-primary">{row.original.quotationNumber}</p>
        </AppTooltip>
      ),
    },
    {
      id: "customer",
      header: "Khách hàng",
      size: 280,
      cell: ({ row }) => {
        const badge = getCustomerTypeBadge(row.original.customer.customerType);
        return (
          <div className="min-w-0">
            <AppTooltip content={row.original.customer.displayName} onlyWhenTruncated>
              <p className="truncate text-text-primary">{row.original.customer.displayName}</p>
            </AppTooltip>
            <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] ${badge.className}`}>
              {badge.label}
            </span>
          </div>
        );
      },
    },
    {
      id: "siteAddress",
      header: "Địa điểm công trường",
      size: 260,
      cell: ({ row }) => (
        <AppTooltip content={row.original.siteAddress} onlyWhenTruncated>
          <p className="truncate text-text-secondary">{row.original.siteAddress}</p>
        </AppTooltip>
      ),
    },
    {
            id: "totalAmount",
            header: "Tổng cộng",
            size: 150,
            cell: ({ row }) => (
              <span className="font-medium text-text-primary">
                {hideTotal ? HIDDEN_VALUE_MASK : formatMoney(row.original.totalAmount)}
              </span>
            ),
          } satisfies ColumnDef<QuotationListItem>,
    {
      id: "quotationDate",
      header: "Ngày báo giá",
      size: 130,
      cell: ({ row }) => <span className="text-text-secondary">{formatDate(row.original.quotationDate)}</span>,
    },
    {
      id: "file",
      header: "File",
      size: 190,
      // Trạng thái + nút tải chung 1 cột (trước tách cột "actions" không tiêu đề → cột File trống khi file OK)
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <QuotationFileChip hasFile={row.original.hasFile} fileOutdated={row.original.fileOutdated} />
          {renderDownload(row.original)}
        </div>
      ),
    },
  ];

  const createButton = canCreate ? (
    <Button
      onClick={openCreate}
      className="h-auto cursor-pointer rounded-lg border-0 bg-primary px-3 py-1.5 text-[length:var(--fs-sm)] text-white shadow-sm hover:bg-primary-dark sm:px-4 sm:py-2 sm:text-[length:var(--fs-base)]"
    >
      <Plus size={16} />
      Soạn báo giá
    </Button>
  ) : undefined;

  const retryButton = (
    <Button size="sm" variant="outline" className="cursor-pointer" disabled={isFetching} onClick={() => refetch()}>
      <RefreshCw className={`mr-1 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
      Thử lại
    </Button>
  );

  const emptyTitle = isError ? "Không tải được danh sách báo giá" : "Không tìm thấy báo giá nào";

  return (
    <div className="flex flex-col gap-3 lg:gap-4">
      <PageHeader title="Bảng báo giá" actions={createButton} />

      <DataScopeNotice kind="quotations" />

      <FilterToolbar
        search={search}
        onSearchChange={(value) => {
          setSearch(value);
          resetPage();
        }}
        searchPlaceholder="Tìm số báo giá, tên khách hàng, tên viết tắt..."
        activeFilterCount={Number(!!customerFilter) + Number(!!fromDate) + Number(!!toDate)}
        onClearFilters={() => {
          setCustomerFilter("");
          setFromDate("");
          setToDate("");
          resetPage();
        }}
      >
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="text-[length:var(--fs-sm)] font-medium text-text-primary">Khách hàng</span>
          <Select
            value={customerFilter || "_all"}
            onValueChange={(value) => {
              setCustomerFilter(value === "_all" ? "" : value);
              resetPage();
            }}
          >
            <SelectTrigger className="w-full cursor-pointer border-border">
              <SelectValue placeholder="Tất cả khách hàng" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="_all">Tất cả khách hàng</SelectItem>
              {(customersRes?.data ?? []).map((customer: { id: string; displayName: string }) => (
                <SelectItem key={customer.id} value={String(customer.id)}>
                  {customer.displayName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[length:var(--fs-sm)] font-medium text-text-primary">Từ ngày</span>
          <DatePicker
            value={fromDate}
            onChange={(v) => {
              setFromDate(v);
              resetPage();
            }}
            placeholder="Từ ngày báo giá"
            maxDate={toDate}
            className="w-full"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[length:var(--fs-sm)] font-medium text-text-primary">Đến ngày</span>
          <DatePicker
            value={toDate}
            onChange={(v) => {
              setToDate(v);
              resetPage();
            }}
            placeholder="Đến ngày báo giá"
            minDate={fromDate}
            className="w-full"
          />
        </div>
      </FilterToolbar>

      <div className="rounded-lg border border-border bg-bg-card p-3 shadow-card">
        <div className="hidden sm:block">
          <DataTable
            columns={columns}
            data={quotations}
            loading={isLoading}
            pagination={pagination}
            pageCount={meta?.totalPages ?? 1}
            onPaginationChange={setPagination}
            onRowClick={(row) => navigate(`/quotations/${row.id}`)}
            noWrap
            // 220+280+260+150+130+190 = 1230
            minTableWidth={1230}
            emptyTitle={emptyTitle}
            emptyDescription={
              isError ? "Đã có lỗi khi tải dữ liệu, vui lòng thử lại" : "Thử thay đổi bộ lọc hoặc soạn báo giá mới"
            }
            emptyAction={isError ? retryButton : createButton}
          />
        </div>

        {/* Thẻ — mobile */}
        <div className="flex flex-col gap-3 sm:hidden">
          {isLoading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="space-y-2 rounded-xl border border-border bg-bg-card p-4">
                <div className="h-4 w-2/3 animate-pulse rounded bg-bg-page" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-bg-page" />
                <div className="h-3 w-1/3 animate-pulse rounded bg-bg-page" />
              </div>
            ))
          ) : quotations.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-bg-card py-16">
              <p className="text-[length:var(--fs-base)] text-text-secondary">{emptyTitle}</p>
              {isError ? retryButton : createButton}
            </div>
          ) : (
            quotations.map((q) => {
              const badge = getCustomerTypeBadge(q.customer.customerType);
              return (
                <div
                  key={q.id}
                  onClick={() => navigate(`/quotations/${q.id}`)}
                  className="flex cursor-pointer flex-col gap-3 rounded-xl border border-border bg-bg-card p-4 transition-all hover:border-primary hover:shadow-sm active:bg-bg-page"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[length:var(--fs-base)] font-semibold text-text-primary">
                        {q.quotationNumber}
                      </p>
                      <p className="mt-0.5 truncate text-[length:var(--fs-sm)] text-text-secondary">
                        {q.customer.displayName}
                      </p>
                    </div>
                    {renderDownload(q)}
                  </div>
                  <p className="flex items-center gap-1 text-[length:var(--fs-sm)] text-text-secondary">
                    <MapPin size={12} className="shrink-0" />
                    <span className="truncate">{q.siteAddress}</span>
                  </p>
                  <Separator />
                  <div className="flex flex-wrap gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] ${badge.className}`}>{badge.label}</span>
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] text-gray-600">
                      {formatDate(q.quotationDate)}
                    </span>
                    {(hideTotal || q.totalAmount != null) && (
                      <span className="rounded-full bg-primary-light px-2 py-0.5 text-[10px] font-semibold text-primary">
                        {hideTotal ? HIDDEN_VALUE_MASK : formatMoney(q.totalAmount)}
                      </span>
                    )}
                    <QuotationFileChip
                      hasFile={q.hasFile}
                      fileOutdated={q.fileOutdated}
                      className="px-2 text-[10px]"
                    />
                  </div>
                </div>
              );
            })
          )}

          {!isLoading && meta && (
            <Pagination
              pageIndex={pagination.pageIndex}
              totalPages={meta.totalPages}
              onPageChange={(pageIndex) => setPagination((p) => ({ ...p, pageIndex }))}
              pageSize={pagination.pageSize}
              onPageSizeChange={(pageSize) => setPagination({ pageIndex: 0, pageSize })}
            />
          )}
        </div>
      </div>

      {canCreate && <QuotationFormDialog key={createKey} open={createOpen} onOpenChange={setCreateOpen} />}
    </div>
  );
}
