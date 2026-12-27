import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { FolderPlus, Loader2, PanelLeftClose, ShieldOff, Trash2, Upload } from "lucide-react";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getDriveFolders, getDriveItem } from "@/api/drive.api";
import { useDriveUpload } from "@/hooks/useDriveUpload";
import { usePermission } from "@/hooks/usePermission";
import { cn } from "@/lib/utils";
import { DriveBrowser } from "@/pages/drive/components/DriveBrowser";
import { DriveNameDialog } from "@/pages/drive/components/DriveNameDialog";
import { FolderTree } from "@/pages/drive/components/FolderTree";
import { getFolderPath } from "@/utils/drive";
import { QUERY_KEYS } from "@/utils/queryKeys";

/** Kho tài liệu. Thư mục đang mở nằm trên URL (`?folder=`) → nút Back và gửi link hoạt động */
export default function DrivePage() {
  const { hasPermission } = usePermission();
  const canView = hasPermission("drive.view");
  const canCreate = hasPermission("drive.create");
  const canDelete = hasPermission("drive.delete");

  const [searchParams, setSearchParams] = useSearchParams();
  const folderId = searchParams.get("folder") || undefined;
  const openFolder = (id?: string | null) => {
    if ((id || undefined) !== folderId) setSearchParams(id ? { folder: id } : {});
  };

  const { data, isLoading, refetch: refetchFolders } = useQuery({
    queryKey: QUERY_KEYS.drive.folders,
    queryFn: getDriveFolders,
    enabled: canView,
    staleTime: 0,
  });
  const folders = useMemo(() => data?.data ?? [], [data]);

  // Đường dẫn lấy theo chính thư mục đang mở: danh sách `folders` có thể cũ (thư mục người khác vừa tạo) hoặc tải lỗi,
  // mà hiện nhầm thành thư mục gốc thì người dùng sẽ tải file sai chỗ
  const folderQuery = useQuery({
    queryKey: QUERY_KEYS.drive.detail(folderId ?? ""),
    queryFn: () => getDriveItem(folderId!),
    enabled: canView && !!folderId,
    staleTime: 0,
    meta: { silentError: true }, // danh sách bên dưới tự hiện lỗi thư mục không còn
  });
  const path = useMemo(() => {
    if (!folderId) return [];
    const folder = folderQuery.data?.data;
    if (folder) return [...folder.path, { id: folder.id, name: folder.name }];
    const cached = getFolderPath(folders, folderId);
    if (cached.length) return cached;
    return [{ id: folderId, name: folderQuery.isError ? "Không xác định" : "Đang tải..." }];
  }, [folderId, folders, folderQuery.data, folderQuery.isError]);

  // Thư mục có thật mà cây chưa có → cây đã cũ
  const treeOutdated = !!data && !!folderQuery.data && !folders.some((f) => f.id === folderId);
  useEffect(() => {
    if (treeOutdated) void refetchFolders();
  }, [treeOutdated, folderId, refetchFolders]);

  // Thả file ra ngoài vùng nhận (hoặc khi không được / đang tải lên) → mặc định trình duyệt mở file đó thay cho app.
  // Vùng nhận file tự gọi preventDefault trước nên không bị ảnh hưởng
  useEffect(() => {
    const blockFileDrop = (e: DragEvent) => {
      if (e.defaultPrevented || !e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "none";
    };
    window.addEventListener("dragover", blockFileDrop);
    window.addEventListener("drop", blockFileDrop);
    return () => {
      window.removeEventListener("dragover", blockFileDrop);
      window.removeEventListener("drop", blockFileDrop);
    };
  }, []);

  const { upload, progress } = useDriveUpload();
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const [treeOpen, setTreeOpen] = useState(true);
  const [creatingFolder, setCreatingFolder] = useState(false);

  if (!canView) {
    return (
      <div className="rounded-lg border border-border bg-bg-card">
        <EmptyState
          icon={<ShieldOff className="h-7 w-7 text-text-secondary" />}
          title="Không có quyền xem kho tài liệu"
          description="Liên hệ quản trị viên nếu bạn cần truy cập."
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-[var(--sp-section)]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <PageHeader title="Kho tài liệu" />
        <div className="flex flex-wrap items-center gap-2">
          {canDelete && (
            <Button asChild variant="outline" className="cursor-pointer gap-1.5 border-border">
              <Link to="/drive/trash">
                <Trash2 size={16} />
                Thùng rác
              </Link>
            </Button>
          )}
          {canCreate && (
            <>
              <Button
                variant="outline"
                className="cursor-pointer gap-1.5 border-border"
                onClick={() => setCreatingFolder(true)}
              >
                <FolderPlus size={16} />
                Tạo thư mục
              </Button>
              <Button
                className="cursor-pointer gap-1.5"
                disabled={!!progress}
                onClick={() => uploadInputRef.current?.click()}
              >
                {progress ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
                {progress ? `Đang tải ${progress.done}/${progress.total}` : "Tải lên"}
              </Button>
              <input
                ref={uploadInputRef}
                type="file"
                multiple
                accept=".pdf,.docx,.xlsx,.jpg,.jpeg,.png"
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = "";
                  void upload(files, folderId);
                }}
              />
            </>
          )}
        </div>
      </div>

      <div
        className={cn(
          "grid grid-cols-1 items-start gap-[var(--sp-section)]",
          treeOpen && "lg:grid-cols-[320px_minmax(0,1fr)]",
        )}
      >
        {/* Màn nhỏ đi lại bằng đường dẫn + danh sách, không cần cây */}
        <aside
          className={cn(
            "sticky top-0 hidden max-h-[calc(100dvh-9rem)] min-w-0 flex-col rounded-lg border border-border bg-bg-card p-3 shadow-card",
            treeOpen && "lg:flex",
          )}
        >
          <div className="mb-2 flex shrink-0 items-center justify-between pl-2">
            <span className="text-[length:var(--fs-base)] font-semibold text-text-primary">Thư mục</span>
            <AppTooltip content="Ẩn cây thư mục">
              <Button
                variant="ghost"
                size="sm"
                aria-label="Ẩn cây thư mục"
                className="h-8 w-8 cursor-pointer p-0 text-text-secondary hover:bg-primary-light hover:text-primary"
                onClick={() => setTreeOpen(false)}
              >
                <PanelLeftClose size={16} />
              </Button>
            </AppTooltip>
          </div>
          {isLoading ? (
            <div className="flex flex-col gap-2">
              {Array.from({ length: 5 }, (_, i) => (
                <Skeleton key={i} className="h-7 w-full" />
              ))}
            </div>
          ) : (
            <div className="min-h-0 overflow-y-auto">
              <FolderTree folders={folders} selectedId={folderId ?? null} onSelect={openFolder} />
            </div>
          )}
        </aside>

        <DriveBrowser
          key={folderId ?? "root"}
          folderId={folderId}
          path={path}
          uploading={!!progress}
          onShowTree={treeOpen ? undefined : () => setTreeOpen(true)}
          onOpenFolder={openFolder}
          onUpload={(files) => void upload(files, folderId)}
        />
      </div>

      {creatingFolder && <DriveNameDialog parentId={folderId} onClose={() => setCreatingFolder(false)} />}
    </div>
  );
}
