import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Pencil, Plus, RefreshCw, ShieldOff, Trash2 } from "lucide-react";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import { DataTable } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { FilterToolbar } from "@/components/shared/FilterToolbar";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { deleteExpenseCategory, getExpenseCategories } from "@/api/expenses.api";
import { useDebounce } from "@/hooks/useDebounce";
import { usePermission } from "@/hooks/usePermission";
import { ExpenseCategoryFormDialog } from "@/pages/expense-categories/components/ExpenseCategoryFormDialog";
import { ExpenseCategoryChips } from "@/pages/expenses/components/ExpenseCategoryChips";
import { getApiError, getApiErrorMessage } from "@/utils/apiError";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { ExpenseCategory } from "@/types/expense.types";

export default function ExpenseCategoriesPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = usePermission();
  // GET /expense-categories cần expenses.view; thêm / sửa / xóa cần expense_categories.manage
  const canAccess = hasPermission("expenses.view") && hasPermission("expense_categories.manage");

  const [search, setSearch] = useState("");
  // undefined = đóng; null = thêm mới
  const [formTarget, setFormTarget] = useState<ExpenseCategory | null | undefined>();
  const [deleting, setDeleting] = useState<ExpenseCategory | null>(null);
  const debouncedSearch = useDebounce(search.trim(), 300) || undefined;

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: QUERY_KEYS.expenseCategories.list(debouncedSearch),
    queryFn: () => getExpenseCategories(debouncedSearch),
    enabled: canAccess,
  });
  const categories = data?.data ?? [];

  const deleteMutation = useMutation({
    mutationFn: (item: ExpenseCategory) => deleteExpenseCategory(item.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.expenseCategories.all });
      // Khoản cũ giữ loại nhưng đổi cờ category.isDeleted
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.expenses.all });
      toast.success("Đã xóa loại chi phí");
      setDeleting(null);
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err));
      if (getApiError(err).code === "EXPENSE_CATEGORY_NOT_FOUND") {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.expenseCategories.all });
      }
      setDeleting(null);
    },
  });

  if (!canAccess) {
    return (
      <div className="rounded-lg border border-border bg-bg-card">
        <EmptyState
          icon={<ShieldOff className="h-7 w-7 text-text-secondary" />}
          title="Không có quyền quản lý loại chi phí"
          description="Liên hệ quản trị viên nếu bạn cần truy cập."
        />
      </div>
    );
  }

  const renderActions = (item: ExpenseCategory) => (
    <div className="flex shrink-0 items-center gap-1">
      <AppTooltip content="Chỉnh sửa">
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Chỉnh sửa loại ${item.name}`}
          className="h-8 w-8 cursor-pointer p-0 text-text-secondary hover:bg-primary-light hover:text-primary"
          onClick={() => setFormTarget(item)}
        >
          <Pencil size={14} />
        </Button>
      </AppTooltip>
      <AppTooltip content="Xóa">
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Xóa loại ${item.name}`}
          className="h-8 w-8 cursor-pointer p-0 text-text-secondary hover:bg-error hover:text-white"
          onClick={() => setDeleting(item)}
        >
          <Trash2 size={14} />
        </Button>
      </AppTooltip>
    </div>
  );

  const columns: ColumnDef<ExpenseCategory>[] = [
    {
      accessorKey: "name",
      header: "Tên loại",
      cell: ({ row }) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="break-words font-medium text-text-primary">{row.original.name}</span>
          <ExpenseCategoryChips category={row.original} />
        </div>
      ),
    },
    {
      accessorKey: "description",
      header: "Mô tả",
      cell: ({ row }) => <span className="break-words text-text-secondary">{row.original.description || "—"}</span>,
    },
    { id: "actions", header: "Thao tác", size: 100, cell: ({ row }) => renderActions(row.original) },
  ];

  const addButton = (
    <Button onClick={() => setFormTarget(null)} className="cursor-pointer gap-1.5">
      <Plus size={16} />
      Thêm loại chi phí
    </Button>
  );
  const emptyTitle = isError
    ? "Không tải được loại chi phí"
    : debouncedSearch
      ? "Không tìm thấy loại chi phí"
      : "Chưa có loại chi phí nào";
  const emptyDescription = isError
    ? "Đã có lỗi khi tải dữ liệu, vui lòng thử lại"
    : debouncedSearch
      ? "Thử đổi từ khóa"
      : "Cần tạo ít nhất một loại thì mới khai được chi phí.";
  const emptyAction = isError ? (
    <Button size="sm" variant="outline" className="cursor-pointer" disabled={isFetching} onClick={() => refetch()}>
      <RefreshCw className={`mr-1 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
      Thử lại
    </Button>
  ) : debouncedSearch ? undefined : (
    addButton
  );

  return (
    <div className="flex flex-col gap-[var(--sp-section)]">
      <PageHeader title="Loại chi phí" actions={addButton} />

      <FilterToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Tìm theo tên loại..."
        showFilters={false}
      >
        {null}
      </FilterToolbar>

      <div className="rounded-lg border border-border bg-bg-card p-3 shadow-card">
        <div className="hidden sm:block">
          <DataTable
            columns={columns}
            data={categories}
            loading={isLoading}
            emptyTitle={emptyTitle}
            emptyDescription={emptyDescription}
            emptyAction={emptyAction}
          />
        </div>
        <div className="flex flex-col gap-3 sm:hidden">
          {isLoading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-[72px] animate-pulse rounded-xl bg-border" />
            ))
          ) : categories.length === 0 ? (
            <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />
          ) : (
            categories.map((item) => (
              <div key={item.id} className="flex items-start gap-2 rounded-xl border border-border bg-bg-card p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="break-words font-medium text-text-primary">{item.name}</span>
                    <ExpenseCategoryChips category={item} />
                  </div>
                  {item.description && (
                    <p className="mt-1 break-words text-[length:var(--fs-sm)] text-text-secondary">
                      {item.description}
                    </p>
                  )}
                </div>
                {renderActions(item)}
              </div>
            ))
          )}
        </div>
      </div>

      {formTarget !== undefined && (
        <ExpenseCategoryFormDialog category={formTarget ?? undefined} onClose={() => setFormTarget(undefined)} />
      )}
      {deleting && (
        <ConfirmModal
          open
          onOpenChange={(open) => !open && setDeleting(null)}
          title="Xóa loại chi phí?"
          description={`Loại “${deleting.name}” sẽ không chọn được cho khoản chi mới và không khôi phục được. Các khoản đã khai vẫn giữ nguyên loại này.`}
          confirmLabel="Xóa loại"
          variant="danger"
          loading={deleteMutation.isPending}
          onConfirm={() => deleteMutation.mutate(deleting)}
        />
      )}
    </div>
  );
}
