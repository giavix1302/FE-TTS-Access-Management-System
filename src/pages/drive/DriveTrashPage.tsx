import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, RotateCcw, ShieldOff, Trash2 } from "lucide-react";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { Pagination } from "@/components/shared/Pagination";
import { Button } from "@/components/ui/button";
import { getDriveTrash, purgeDriveItem, restoreDriveItem } from "@/api/drive.api";
import { usePermission } from "@/hooks/usePermission";
import { DriveItemList, type DriveColumn } from "@/pages/drive/components/DriveItemList";
import { DriveLocation } from "@/pages/drive/components/DriveLocation";
import { getApiErrorMessage } from "@/utils/apiError";
import { formatDrivePath, formatDriveSize, isDriveGoneError } from "@/utils/drive";
import { formatDate, formatDateTime } from "@/utils/format";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { DriveTrashItem } from "@/types/drive.types";

const COLUMNS: DriveColumn<DriveTrashItem>[] = [
  {
    header: "Vị trí cũ",
    width: 200,
    mobile: true,
    render: (i) => (i.path ? <DriveLocation path={i.path} /> : "Thư mục cũ không còn, sẽ về gốc"),
  },
  { header: "Dung lượng", width: 120, render: (i) => formatDriveSize(i) },
  { header: "Xóa lúc", width: 156, mobile: true, render: (i) => formatDateTime(i.deletedAt) },
  { header: "Người xóa", width: 140, mobile: true, render: (i) => i.deletedBy?.fullName },
  { header: "Tự xóa hẳn", width: 120, mobile: true, render: (i) => formatDate(i.purgeAt) },
];

export default function DriveTrashPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = usePermission();
  const canAccess = hasPermission("drive.delete");

  const [pageIndex, setPageIndex] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [purging, setPurging] = useState<DriveTrashItem | null>(null);

  const params = { page: pageIndex + 1, page_size: pageSize };
  const query = useQuery({
    queryKey: QUERY_KEYS.drive.trash(params),
    queryFn: () => getDriveTrash(params),
    enabled: canAccess,
    staleTime: 0,
    meta: { silentError: true },
  });
  const items = query.data?.data ?? [];
  const totalPages = query.data?.meta.totalPages ?? 0;

  // Khôi phục / xóa hết mục của trang cuối → lùi về trang còn dữ liệu
  if (query.data && !query.isFetching && items.length === 0 && pageIndex > 0) {
    setPageIndex(Math.min(pageIndex - 1, Math.max(0, totalPages - 1)));
  }

  const refresh = () => queryClient.invalidateQueries({ queryKey: QUERY_KEYS.drive.all });
  const handleError = (err: unknown) => {
    toast.error(getApiErrorMessage(err));
    if (isDriveGoneError(err)) refresh();
  };

  const restoreMutation = useMutation({
    mutationFn: (item: DriveTrashItem) => restoreDriveItem(item.id),
    onSuccess: (res) => {
      refresh();
      // Tên có thể thêm " (1)", vị trí có thể về gốc → báo theo response
      toast.success(`Đã khôi phục “${res.data.name}”`, { description: `Vị trí: ${formatDrivePath(res.data.path)}` });
    },
    onError: handleError,
  });

  const purgeMutation = useMutation({
    mutationFn: (item: DriveTrashItem) => purgeDriveItem(item.id),
    onSuccess: () => {
      refresh();
      toast.success("Đã xóa hẳn");
      setPurging(null);
    },
    onError: (err) => {
      handleError(err);
      setPurging(null);
    },
  });

  if (!canAccess) {
    return (
      <div className="rounded-lg border border-border bg-bg-card">
        <EmptyState
          icon={<ShieldOff className="h-7 w-7 text-text-secondary" />}
          title="Không có quyền xem thùng rác"
          description="Liên hệ quản trị viên nếu bạn cần truy cập."
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-[var(--sp-section)]">
      <button
        type="button"
        onClick={() => navigate("/drive")}
        className="flex w-fit cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-[length:var(--fs-base)] text-text-secondary transition-colors hover:bg-primary-light hover:text-primary"
      >
        <ArrowLeft className="h-4 w-4" /> Kho tài liệu
      </button>
      <PageHeader title="Thùng rác" subtitle="Tài liệu được giữ 30 ngày kể từ lúc xóa, sau đó hệ thống tự xóa hẳn." />

      <div className="flex flex-col gap-3 rounded-lg border border-border bg-bg-card p-3 shadow-card">
        <DriveItemList
          items={items}
          columns={COLUMNS}
          query={query}
          busyId={restoreMutation.isPending ? restoreMutation.variables.id : null}
          empty={{ title: "Thùng rác trống" }}
          renderActions={(item) => (
            <div className="flex shrink-0 items-center gap-1">
              <AppTooltip content="Khôi phục">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Khôi phục ${item.name}`}
                  disabled={restoreMutation.isPending}
                  className="h-8 w-8 cursor-pointer p-0 text-text-secondary hover:bg-primary-light hover:text-primary"
                  onClick={() => restoreMutation.mutate(item)}
                >
                  <RotateCcw size={14} />
                </Button>
              </AppTooltip>
              <AppTooltip content="Xóa hẳn">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Xóa hẳn ${item.name}`}
                  className="h-8 w-8 cursor-pointer p-0 text-text-secondary hover:bg-error hover:text-white"
                  onClick={() => setPurging(item)}
                >
                  <Trash2 size={14} />
                </Button>
              </AppTooltip>
            </div>
          )}
        />
        {items.length > 0 && (
          <Pagination
            pageIndex={pageIndex}
            totalPages={totalPages}
            onPageChange={setPageIndex}
            pageSize={pageSize}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPageIndex(0);
            }}
          />
        )}
      </div>

      {purging && (
        <ConfirmModal
          open
          onOpenChange={(open) => !open && setPurging(null)}
          title={`Xóa hẳn “${purging.name}”?`}
          description={`${purging.kind === "folder" ? "Mọi thứ bên trong thư mục cũng bị xóa hẳn. " : ""}Thao tác này không hoàn tác được.`}
          confirmLabel="Xóa hẳn"
          variant="danger"
          loading={purgeMutation.isPending}
          onConfirm={() => purgeMutation.mutate(purging)}
        />
      )}
    </div>
  );
}
