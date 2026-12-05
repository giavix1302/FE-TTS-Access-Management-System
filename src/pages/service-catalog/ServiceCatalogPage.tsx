import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { type ColumnDef, type PaginationState } from "@tanstack/react-table";
import { toast } from "sonner";
import { BookOpen, Clock, Pencil, Plus, RefreshCw, ShieldOff, Trash2, Truck } from "lucide-react";
import { cn } from "@/lib/utils";
import { getServiceCatalog, deleteServiceCatalog } from "@/api/service-catalog.api";
import { getServiceErrorMessage } from "@/constants/serviceErrors";
import { getApiError } from "@/utils/apiError";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { usePermission } from "@/hooks/usePermission";
import { useDebounce } from "@/hooks/useDebounce";
import { DataTable } from "@/components/shared/DataTable";
import { PageHeader } from "@/components/shared/PageHeader";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import { EmptyState } from "@/components/shared/EmptyState";
import { FilterToolbar } from "@/components/shared/FilterToolbar";
import { Pagination } from "@/components/shared/Pagination";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AppTooltip } from "@/components/shared/AppTooltip";
import type { ServiceCatalogItem } from "@/types/serviceCatalog.types";
import { ServiceFormDialog } from "@/pages/service-catalog/components/ServiceFormDialog";

type VehicleFilter = "all" | "yes" | "no";

const VEHICLE_FILTER_LABELS: Record<VehicleFilter, string> = {
  all: "Tất cả",
  yes: "Gán xe được",
  no: "Không gán xe",
};

// Cờ của dịch vụ (allowVehicle / allowDuration). Bảng: tiêu đề cột đã nói ý nghĩa → chỉ "Có" (chip màu) / "Không" (chữ xám).
// Thẻ mobile không có tiêu đề cột → truyền `label` đầy đủ ("Gán xe" / "Không gán xe"…)
const FLAG_STYLES = {
  vehicle: { icon: Truck, className: "bg-primary-light text-primary" },
  duration: { icon: Clock, className: "bg-success-light text-success" },
} as const;

function FlagChip({
  kind,
  on,
  label,
}: {
  kind: keyof typeof FLAG_STYLES;
  on: boolean;
  label?: { on: string; off: string };
}) {
  if (!on) {
    return <span className="text-[length:var(--fs-sm)] text-text-secondary">{label?.off ?? "Không"}</span>;
  }
  const { icon: Icon, className } = FLAG_STYLES[kind];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[length:var(--fs-sm)] font-medium",
        className,
      )}
    >
      <Icon size={12} />
      {label?.on ?? "Có"}
    </span>
  );
}

export default function ServiceCatalogPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = usePermission();
  const canView = hasPermission("service_catalog.view");
  const canCreate = hasPermission("service_catalog.create");
  const canUpdate = hasPermission("service_catalog.update");
  // `service_catalog.delete` = "Xóa dịch vụ" (xóa mềm, không khôi phục)
  const canDelete = hasPermission("service_catalog.delete");

  const [vehicleFilter, setVehicleFilter] = useState<VehicleFilter>("all");
  const [search, setSearch] = useState("");
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 });
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<ServiceCatalogItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ServiceCatalogItem | null>(null);

  const debouncedSearch = useDebounce(search, 300);
  const resetPage = () => setPagination((p) => ({ ...p, pageIndex: 0 }));

  // Tìm (không phân biệt hoa/thường + dấu), lọc gán xe, phân trang đều do BE xử lý
  const listParams = {
    search: debouncedSearch.trim() || undefined,
    allow_vehicle: vehicleFilter === "all" ? undefined : vehicleFilter === "yes",
    page: pagination.pageIndex + 1,
    page_size: pagination.pageSize,
  };

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: QUERY_KEYS.serviceCatalog.list(listParams),
    queryFn: () => getServiceCatalog(listParams),
    enabled: canView,
  });

  const services = data?.data ?? [];
  const meta = data?.meta;

  const deleteMutation = useMutation({
    mutationFn: (item: ServiceCatalogItem) => deleteServiceCatalog(item.id),
    onSuccess: () => {
      // Prefix `serviceCatalog.all` gồm cả list lẫn ô chọn dịch vụ. Dòng HĐ / báo giá cũ giữ nguyên dịch vụ
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.serviceCatalog.all });
      toast.success("Đã xóa dịch vụ");
      setConfirmDelete(null);
      // Xóa hết dịch vụ của trang cuối → lùi 1 trang, tránh hiện trang trống
      if (services.length === 1 && pagination.pageIndex > 0) {
        setPagination((p) => ({ ...p, pageIndex: p.pageIndex - 1 }));
      }
    },
    onError: (err) => {
      toast.error(getServiceErrorMessage(err));
      // Đã bị người khác xóa → danh sách trên màn hình đã cũ
      if (getApiError(err).code === "SERVICE_NOT_FOUND") {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.serviceCatalog.all });
      }
      setConfirmDelete(null);
    },
  });

  const openCreate = () => {
    setEditTarget(null);
    setDialogOpen(true);
  };

  const openEdit = (item: ServiceCatalogItem) => {
    setEditTarget(item);
    setDialogOpen(true);
  };

  if (!canView) {
    return (
      <div className="rounded-lg border border-border bg-bg-card">
        <EmptyState
          icon={<ShieldOff className="h-7 w-7 text-text-secondary" />}
          title="Không có quyền xem danh mục dịch vụ"
          description="Liên hệ quản trị viên nếu bạn cần truy cập."
        />
      </div>
    );
  }

  const showActions = canUpdate || canDelete;
  const hasFilter = vehicleFilter !== "all" || search.trim() !== "";

  const columns: ColumnDef<ServiceCatalogItem>[] = [
    {
      accessorKey: "name",
      header: "Tên dịch vụ",
      size: 280,
      cell: ({ row }) => (
        <AppTooltip content={row.original.name} onlyWhenTruncated>
          <span className="block truncate font-medium text-text-primary">{row.original.name}</span>
        </AppTooltip>
      ),
    },
    {
      accessorKey: "description",
      header: "Mô tả",
      cell: ({ row }) =>
        row.original.description ? (
          <AppTooltip content={row.original.description} onlyWhenTruncated>
            <span className="block truncate text-text-secondary">{row.original.description}</span>
          </AppTooltip>
        ) : (
          <span className="text-text-secondary">—</span>
        ),
    },
    {
      accessorKey: "units",
      header: "Đơn vị",
      cell: ({ row }) => (
        <span className="rounded-md bg-bg-page px-2 py-0.5 text-[length:var(--fs-sm)] text-text-secondary">
          {row.original.units.join(", ")}
        </span>
      ),
    },
    {
      accessorKey: "allowVehicle",
      header: "Gán xe",
      cell: ({ row }) => <FlagChip kind="vehicle" on={row.original.allowVehicle} />,
    },
    {
      accessorKey: "allowDuration",
      header: "Thời gian",
      cell: ({ row }) => <FlagChip kind="duration" on={row.original.allowDuration} />,
    },
    ...(showActions
      ? [
          {
            id: "actions",
            header: "Thao tác",
            cell: ({ row }: { row: { original: ServiceCatalogItem } }) => (
              <div className="flex items-center gap-1">
                {canUpdate && (
                  <AppTooltip content="Chỉnh sửa">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label="Chỉnh sửa dịch vụ"
                      className="h-8 w-8 cursor-pointer p-0 text-text-secondary hover:bg-primary-light hover:text-primary"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEdit(row.original);
                      }}
                    >
                      <Pencil size={14} />
                    </Button>
                  </AppTooltip>
                )}
                {canDelete && (
                  <AppTooltip content="Xóa dịch vụ">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label="Xóa dịch vụ"
                      className="h-8 w-8 cursor-pointer p-0 text-text-secondary hover:bg-error hover:text-white"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDelete(row.original);
                      }}
                    >
                      <Trash2 size={14} />
                    </Button>
                  </AppTooltip>
                )}
              </div>
            ),
          } satisfies ColumnDef<ServiceCatalogItem>,
        ]
      : []),
  ];

  const addButton = canCreate ? (
    <Button onClick={openCreate} className="cursor-pointer gap-1.5">
      <Plus size={16} />
      Thêm dịch vụ
    </Button>
  ) : undefined;

  const retryButton = (
    <Button
      size="sm"
      variant="outline"
      className="cursor-pointer"
      disabled={isFetching}
      onClick={() => refetch()}
    >
      <RefreshCw className={`mr-1 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
      Thử lại
    </Button>
  );

  // Danh mục rỗng hẳn (mới triển khai) khác với "bộ lọc không có kết quả"; lỗi tải khác cả hai
  const catalogEmpty = !isError && !hasFilter && meta?.total === 0;
  const emptyTitle = isError
    ? "Không tải được danh mục dịch vụ"
    : catalogEmpty
      ? "Chưa có dịch vụ nào"
      : "Không tìm thấy dịch vụ";
  const emptyDescription = isError
    ? "Đã có lỗi khi tải dữ liệu, vui lòng thử lại"
    : catalogEmpty
      ? canCreate
        ? "Cần thêm dịch vụ vào danh mục trước khi lập hợp đồng đầu tiên."
        : "Liên hệ quản lý để thêm dịch vụ vào danh mục."
      : hasFilter
        ? "Thử đổi từ khóa hoặc bộ lọc gán xe"
        : undefined;
  const emptyAction = isError ? retryButton : catalogEmpty ? addButton : undefined;

  return (
    <div className="flex flex-col gap-[var(--sp-section)]">
      <PageHeader title="Danh mục dịch vụ" actions={addButton} />

      {/* Tìm kiếm + bộ lọc gán xe — BE xử lý, đổi điều kiện thì về trang 1 */}
      <FilterToolbar
        search={search}
        onSearchChange={(value) => {
          setSearch(value);
          resetPage();
        }}
        searchPlaceholder="Tìm theo tên dịch vụ..."
        activeFilterCount={vehicleFilter !== "all" ? 1 : 0}
        onClearFilters={() => {
          setVehicleFilter("all");
          resetPage();
        }}
      >
        <div className="space-y-1">
          <Label>Gán xe</Label>
          <Select
            value={vehicleFilter}
            onValueChange={(v) => {
              setVehicleFilter(v as VehicleFilter);
              resetPage();
            }}
          >
            <SelectTrigger className="cursor-pointer">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(VEHICLE_FILTER_LABELS) as VehicleFilter[]).map((v) => (
                <SelectItem key={v} value={v}>
                  {VEHICLE_FILTER_LABELS[v]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </FilterToolbar>

      {/* Cùng kiểu card bao ngoài với danh sách hợp đồng / xe */}
      <div className="rounded-lg border border-border bg-bg-card p-3 shadow-card">
      {/* Desktop table */}
      <div className="hidden sm:block">
        <DataTable
          columns={columns}
          data={services}
          loading={isLoading}
          pagination={pagination}
          pageCount={meta?.totalPages ?? 1}
          onPaginationChange={setPagination}
          emptyTitle={emptyTitle}
          emptyDescription={emptyDescription}
          emptyAction={emptyAction}
        />
      </div>

      {/* Mobile card list */}
      <div className="flex flex-col gap-3 sm:hidden">
        {isLoading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-[88px] animate-pulse rounded-xl bg-border" />
          ))
        ) : services.length === 0 ? (
          <div className="rounded-xl border border-border bg-bg-card p-8 text-center">
            <BookOpen size={28} className="mx-auto mb-2 text-text-disabled" />
            <p className="text-[length:var(--fs-base)] font-medium text-text-primary">
              {emptyTitle}
            </p>
            {emptyDescription && (
              <p className="mt-1 text-[length:var(--fs-sm)] text-text-secondary">
                {emptyDescription}
              </p>
            )}
            {emptyAction && <div className="mt-3">{emptyAction}</div>}
          </div>
        ) : (
          <>
            {services.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-2 rounded-xl border border-border bg-bg-card p-4"
              >
                <span className="text-[length:var(--fs-base)] font-medium leading-snug text-text-primary">
                  {item.name}
                </span>
                {item.description && (
                  <p className="line-clamp-2 text-[length:var(--fs-sm)] text-text-secondary">
                    {item.description}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 text-[length:var(--fs-sm)]">
                  <span className="rounded-md bg-bg-page px-2 py-0.5 text-text-secondary">
                    {item.units.join(", ")}
                  </span>
                  <FlagChip kind="vehicle" on={item.allowVehicle} label={{ on: "Gán xe", off: "Không gán xe" }} />
                  <FlagChip
                    kind="duration"
                    on={item.allowDuration}
                    label={{ on: "Theo thời gian", off: "Không theo thời gian" }}
                  />
                </div>

                {showActions && (
                  <div className="flex items-center gap-2 border-t border-border pt-2">
                    {canUpdate && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="flex-1 cursor-pointer gap-1.5 text-[length:var(--fs-sm)] text-text-secondary hover:bg-primary-light hover:text-primary"
                        onClick={() => openEdit(item)}
                      >
                        <Pencil size={14} />
                        Sửa
                      </Button>
                    )}
                    {canDelete && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="flex-1 cursor-pointer gap-1.5 text-[length:var(--fs-sm)] text-text-secondary hover:bg-error hover:text-white"
                        onClick={() => setConfirmDelete(item)}
                      >
                        <Trash2 size={14} />
                        Xóa
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ))}

            {meta && (
              <Pagination
                pageIndex={pagination.pageIndex}
                totalPages={meta.totalPages}
                onPageChange={(i) => setPagination((p) => ({ ...p, pageIndex: i }))}
                pageSize={pagination.pageSize}
                onPageSizeChange={(pageSize) => setPagination({ pageIndex: 0, pageSize })}
              />
            )}
          </>
        )}
      </div>
      </div>

      <ServiceFormDialog
        open={dialogOpen}
        onOpenChange={(v) => {
          setDialogOpen(v);
          if (!v) setEditTarget(null);
        }}
        editTarget={editTarget}
        services={services}
      />

      {confirmDelete && (
        <ConfirmModal
          open={!!confirmDelete}
          onOpenChange={(open) => {
            if (!open) setConfirmDelete(null);
          }}
          title="Xóa dịch vụ?"
          description={`Dịch vụ “${confirmDelete.name}” sẽ bị xóa khỏi danh mục và không khôi phục được. Dòng đã có trong hợp đồng / báo giá vẫn giữ dịch vụ này; chỉ không chọn được cho dòng mới.`}
          confirmLabel="Xóa dịch vụ"
          variant="danger"
          loading={deleteMutation.isPending}
          onConfirm={() => deleteMutation.mutate(confirmDelete)}
        />
      )}
    </div>
  );
}
