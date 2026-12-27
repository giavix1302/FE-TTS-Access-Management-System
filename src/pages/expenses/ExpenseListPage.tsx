import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { type ColumnDef, type PaginationState } from "@tanstack/react-table";
import { Paperclip, Plus, RefreshCw, ShieldOff } from "lucide-react";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { DataTable } from "@/components/shared/DataTable";
import { DatePicker } from "@/components/shared/DatePicker";
import { EmptyState } from "@/components/shared/EmptyState";
import { FilterToolbar } from "@/components/shared/FilterToolbar";
import { PageHeader } from "@/components/shared/PageHeader";
import { Pagination } from "@/components/shared/Pagination";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getExpenseCategories, getExpenses } from "@/api/expenses.api";
import { getUsers } from "@/api/users.api";
import { useDebounce } from "@/hooks/useDebounce";
import { usePermission } from "@/hooks/usePermission";
import { ExpenseCategoryChips } from "@/pages/expenses/components/ExpenseCategoryChips";
import { ExpenseFormDialog } from "@/pages/expenses/components/ExpenseFormDialog";
import { formatCurrency, formatDate } from "@/utils/format";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { ExpenseListItem } from "@/types/expense.types";

const ALL = "_all";

function FileCount({ item }: { item: ExpenseListItem }) {
  const parts = [
    item.imageCount ? `${item.imageCount} ảnh` : "",
    item.invoiceFileCount ? `${item.invoiceFileCount} hóa đơn` : "",
    item.contractFileCount ? `${item.contractFileCount} hợp đồng` : "",
  ].filter(Boolean);
  if (parts.length === 0) return <span className="text-text-secondary">—</span>;
  return (
    <AppTooltip content={parts.join(", ")}>
      <span className="inline-flex items-center gap-1 text-text-secondary">
        <Paperclip size={14} />
        {item.imageCount + item.invoiceFileCount + item.contractFileCount}
      </span>
    </AppTooltip>
  );
}

export default function ExpenseListPage() {
  const navigate = useNavigate();
  const { hasPermission } = usePermission();
  const canView = hasPermission("expenses.view");
  const canCreate = hasPermission("expenses.create");
  const canViewAll = hasPermission("expenses.view_all");
  // Lọc theo người khai: chỉ có ý nghĩa khi thấy khoản của người khác, và cần quyền đọc danh sách người dùng
  const canFilterCreator = canViewAll && hasPermission("users.view");

  const [createOpen, setCreateOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [createdBy, setCreatedBy] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 });
  const debouncedSearch = useDebounce(search, 300);
  const resetPage = () => setPagination((p) => ({ ...p, pageIndex: 0 }));

  const { data: categoriesRes } = useQuery({
    queryKey: QUERY_KEYS.expenseCategories.list(),
    queryFn: () => getExpenseCategories(),
    enabled: canView,
  });
  const { data: usersRes } = useQuery({
    queryKey: [...QUERY_KEYS.users.all, { page: 1, pageSize: 100 }],
    queryFn: () => getUsers({ page: 1, page_size: 100 }),
    enabled: canView && canFilterCreator,
  });
  const users: { id: string; fullName: string }[] = usersRes?.data ?? [];

  const params = {
    search: debouncedSearch.trim() || undefined,
    category_id: categoryId || undefined,
    created_by: createdBy || undefined,
    from_date: fromDate || undefined,
    to_date: toDate || undefined,
    page: pagination.pageIndex + 1,
    page_size: pagination.pageSize,
  };
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: QUERY_KEYS.expenses.list(params),
    queryFn: () => getExpenses(params),
    enabled: canView,
  });
  const expenses = data?.data ?? [];
  const meta = data?.meta;

  if (!canView) {
    return (
      <div className="rounded-lg border border-border bg-bg-card">
        <EmptyState
          icon={<ShieldOff className="h-7 w-7 text-text-secondary" />}
          title="Không có quyền xem chi phí"
          description="Liên hệ quản trị viên nếu bạn cần truy cập."
        />
      </div>
    );
  }

  const columns: ColumnDef<ExpenseListItem>[] = [
    {
      id: "expenseDate",
      header: "Ngày chi",
      size: 120,
      cell: ({ row }) => <span className="text-text-secondary">{formatDate(row.original.expenseDate)}</span>,
    },
    {
      id: "name",
      header: "Tên chi phí",
      size: 280,
      cell: ({ row }) => (
        <div className="min-w-0">
          <AppTooltip content={row.original.name} onlyWhenTruncated>
            <p className="truncate font-medium text-text-primary">{row.original.name}</p>
          </AppTooltip>
          {row.original.note && (
            <AppTooltip content={row.original.note} onlyWhenTruncated>
              <p className="truncate text-[length:var(--fs-sm)] text-text-secondary">{row.original.note}</p>
            </AppTooltip>
          )}
        </div>
      ),
    },
    {
      id: "category",
      header: "Loại chi phí",
      size: 240,
      cell: ({ row }) => (
        <div className="flex min-w-0 items-center gap-1.5">
          <AppTooltip content={row.original.category.name} onlyWhenTruncated>
            <span className="truncate text-text-primary">{row.original.category.name}</span>
          </AppTooltip>
          <ExpenseCategoryChips category={row.original.category} />
        </div>
      ),
    },
    {
      id: "amount",
      header: "Số tiền",
      size: 160,
      cell: ({ row }) => (
        <span className="font-medium text-text-primary">{formatCurrency(row.original.amount)}</span>
      ),
    },
    {
      id: "files",
      header: "File",
      size: 80,
      cell: ({ row }) => <FileCount item={row.original} />,
    },
    {
      id: "createdBy",
      header: "Người khai",
      size: 180,
      cell: ({ row }) => (
        <AppTooltip content={row.original.createdBy?.fullName} onlyWhenTruncated>
          <p className="truncate text-text-secondary">{row.original.createdBy?.fullName || "—"}</p>
        </AppTooltip>
      ),
    },
  ];

  const addButton = canCreate ? (
    <Button onClick={() => setCreateOpen(true)} className="cursor-pointer gap-1.5">
      <Plus size={16} />
      Thêm khoản chi
    </Button>
  ) : undefined;

  const retryButton = (
    <Button size="sm" variant="outline" className="cursor-pointer" disabled={isFetching} onClick={() => refetch()}>
      <RefreshCw className={`mr-1 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
      Thử lại
    </Button>
  );

  const filterCount = [categoryId, createdBy, fromDate, toDate].filter(Boolean).length;
  const hasFilter = filterCount > 0 || search.trim() !== "";
  const emptyTitle = isError
    ? "Không tải được danh sách chi phí"
    : hasFilter
      ? "Không tìm thấy khoản chi nào"
      : "Chưa có khoản chi nào";
  const emptyDescription = isError
    ? "Đã có lỗi khi tải dữ liệu, vui lòng thử lại"
    : hasFilter
      ? "Thử đổi từ khóa hoặc bộ lọc"
      : undefined;
  const emptyAction = isError ? retryButton : hasFilter ? undefined : addButton;

  return (
    <div className="flex flex-col gap-[var(--sp-section)]">
      <PageHeader
        title="Chi phí"
        subtitle={canViewAll ? undefined : "Danh sách chỉ gồm các khoản bạn khai"}
        actions={addButton}
      />

      <FilterToolbar
        search={search}
        onSearchChange={(value) => {
          setSearch(value);
          resetPage();
        }}
        searchPlaceholder="Tìm theo tên chi phí, ghi chú..."
        activeFilterCount={filterCount}
        onClearFilters={() => {
          setCategoryId("");
          setCreatedBy("");
          setFromDate("");
          setToDate("");
          resetPage();
        }}
      >
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="text-[length:var(--fs-sm)] font-medium text-text-primary">Loại chi phí</span>
          <Select
            value={categoryId || ALL}
            onValueChange={(v) => {
              setCategoryId(v === ALL ? "" : v);
              resetPage();
            }}
          >
            <SelectTrigger className="w-full cursor-pointer border-border">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Tất cả loại</SelectItem>
              {(categoriesRes?.data ?? []).map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {canFilterCreator && (
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <span className="text-[length:var(--fs-sm)] font-medium text-text-primary">Người khai</span>
            <Select
              value={createdBy || ALL}
              onValueChange={(v) => {
                setCreatedBy(v === ALL ? "" : v);
                resetPage();
              }}
            >
              <SelectTrigger className="w-full cursor-pointer border-border">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Tất cả người khai</SelectItem>
                {users.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.fullName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <span className="text-[length:var(--fs-sm)] font-medium text-text-primary">Từ ngày</span>
          <DatePicker
            value={fromDate}
            onChange={(v) => {
              setFromDate(v);
              resetPage();
            }}
            placeholder="Từ ngày chi"
            maxDate={toDate}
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
            placeholder="Đến ngày chi"
            minDate={fromDate}
          />
        </div>
      </FilterToolbar>

      <div className="rounded-lg border border-border bg-bg-card p-3 shadow-card">
        <div className="hidden sm:block">
          <DataTable
            columns={columns}
            data={expenses}
            loading={isLoading}
            pagination={pagination}
            pageCount={meta?.totalPages ?? 1}
            onPaginationChange={setPagination}
            onRowClick={(row) => navigate(`/expenses/${row.id}`)}
            noWrap
            // 120+280+240+160+80+180
            minTableWidth={1060}
            emptyTitle={emptyTitle}
            emptyDescription={emptyDescription}
            emptyAction={emptyAction}
          />
        </div>

        {/* Thẻ — mobile */}
        <div className="flex flex-col gap-3 sm:hidden">
          {isLoading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-[104px] animate-pulse rounded-xl bg-border" />
            ))
          ) : expenses.length === 0 ? (
            <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />
          ) : (
            expenses.map((item) => (
              <div
                key={item.id}
                onClick={() => navigate(`/expenses/${item.id}`)}
                className="flex cursor-pointer flex-col gap-2 rounded-xl border border-border bg-bg-card p-4 transition-all hover:border-primary active:bg-bg-page"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 break-words text-[length:var(--fs-base)] font-medium text-text-primary">
                    {item.name}
                  </p>
                  <span className="shrink-0 font-semibold text-primary">{formatCurrency(item.amount)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[length:var(--fs-sm)] text-text-secondary">
                  <span>{item.category.name}</span>
                  <ExpenseCategoryChips category={item.category} />
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-border pt-2 text-[length:var(--fs-sm)] text-text-secondary">
                  <span className="min-w-0 truncate">
                    {formatDate(item.expenseDate)}
                    {item.createdBy && ` · ${item.createdBy.fullName}`}
                  </span>
                  <FileCount item={item} />
                </div>
              </div>
            ))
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

      {createOpen && <ExpenseFormDialog onClose={() => setCreateOpen(false)} />}
    </div>
  );
}
