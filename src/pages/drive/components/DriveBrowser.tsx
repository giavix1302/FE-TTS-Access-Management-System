import { useRef, useState, type DragEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Download,
  Eye,
  FolderInput,
  FolderOpen,
  ListChecks,
  MoreVertical,
  PanelLeftOpen,
  Pencil,
  RefreshCw,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import { PreviewModal } from "@/components/shared/FileCard";
import { FilterToolbar } from "@/components/shared/FilterToolbar";
import { Pagination } from "@/components/shared/Pagination";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { replaceDriveFileContent } from "@/api/drive.api";
import { DRIVE_ROOT_LABEL } from "@/constants/drive";
import { useDriveFile } from "@/hooks/useDriveFile";
import { useDriveListing } from "@/hooks/useDriveListing";
import { usePermission } from "@/hooks/usePermission";
import { cn } from "@/lib/utils";
import { DeleteDriveItemsDialog } from "@/pages/drive/components/DeleteDriveItemsDialog";
import { DriveBreadcrumb } from "@/pages/drive/components/DriveBreadcrumb";
import {
  DriveItemList,
  type DriveColumn,
} from "@/pages/drive/components/DriveItemList";
import { DriveLocation } from "@/pages/drive/components/DriveLocation";
import { DriveNameDialog } from "@/pages/drive/components/DriveNameDialog";
import { MoveDriveItemsDialog } from "@/pages/drive/components/MoveDriveItemsDialog";
import {
  formatDriveSize,
  getDriveErrorMessage,
  isDriveGoneError,
  splitFileName,
} from "@/utils/drive";
import {
  DEFAULT_ACCEPTED_FILE_TYPES,
  validateUploadFile,
} from "@/utils/fileValidation";
import { formatDateTime } from "@/utils/format";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { DriveFolderRef, DriveItem } from "@/types/drive.types";

interface DriveBrowserProps {
  /** Không có = gốc */
  folderId?: string;
  path: DriveFolderRef[];
  uploading: boolean;
  /** Có khi cây thư mục đang ẩn */
  onShowTree?: () => void;
  onOpenFolder: (id?: string) => void;
  onUpload: (files: File[]) => void;
}

/** Nội dung một thư mục. Cha đặt `key` theo thư mục nên tìm kiếm / trang / lựa chọn tự về đầu khi đổi thư mục */
export function DriveBrowser({
  folderId,
  path,
  uploading,
  onShowTree,
  onOpenFolder,
  onUpload,
}: DriveBrowserProps) {
  const queryClient = useQueryClient();
  const { hasPermission } = usePermission();
  const canCreate = hasPermission("drive.create");
  const canUpdate = hasPermission("drive.update");
  const canDelete = hasPermission("drive.delete");

  const listing = useDriveListing(folderId);
  const file = useDriveFile();

  // Ô tích chỉ hiện sau khi bấm "Chọn nhiều"
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  // Chỉ tính mục đang hiện → mục đã bị xóa / chuyển đi không còn trong lựa chọn (và luôn ≤ 1 trang)
  const selected = listing.items.filter((i) => selectedIds.has(i.id));
  const clearSelection = () => setSelectedIds(new Set());
  const exitSelecting = () => {
    setSelecting(false);
    clearSelection();
  };
  const toggleSelected = (items: DriveItem[], checked: boolean) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      items.forEach((i) => (checked ? next.add(i.id) : next.delete(i.id)));
      return next;
    });
  const emptyReason =
    selected.length === 0 ? "Chọn ít nhất một mục" : undefined;

  const [renaming, setRenaming] = useState<DriveItem | null>(null);
  const [moving, setMoving] = useState<DriveItem[] | null>(null);
  const [deleting, setDeleting] = useState<DriveItem[] | null>(null);

  // ─── Thay nội dung ───
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const replaceItemRef = useRef<DriveItem | null>(null);
  const [replacing, setReplacing] = useState<{
    item: DriveItem;
    file: File;
  } | null>(null);

  const pickReplacement = (item: DriveItem) => {
    const input = replaceInputRef.current;
    if (!input) return;
    replaceItemRef.current = item;
    input.accept = [splitFileName(item.name).extension, item.mimeType]
      .filter(Boolean)
      .join(",");
    input.click();
  };

  const handleReplacementPicked = (picked: File | undefined) => {
    const item = replaceItemRef.current;
    if (!picked || !item) return;
    // Phải cùng định dạng với file hiện tại
    const label = item.mimeType && DEFAULT_ACCEPTED_FILE_TYPES[item.mimeType];
    const error = validateUploadFile(
      picked,
      item.mimeType && label ? { [item.mimeType]: label } : undefined,
    );
    if (error) toast.error(error);
    else setReplacing({ item, file: picked });
  };

  const replaceMutation = useMutation({
    mutationFn: (target: { item: DriveItem; file: File }) =>
      replaceDriveFileContent(target.item.id, target.file),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.drive.all });
      toast.success(`Đã thay nội dung “${res.data.name}”`);
      setReplacing(null);
    },
    onError: (err) => {
      toast.error(getDriveErrorMessage(err));
      if (isDriveGoneError(err))
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.drive.all });
      setReplacing(null);
    },
  });

  // ─── Kéo thả file từ máy vào danh sách ───
  const [dragOver, setDragOver] = useState(false);
  const canDrop = canCreate && !uploading;
  const isFileDrag = (e: DragEvent) =>
    canDrop && e.dataTransfer.types.includes("Files");

  const openItem = (item: DriveItem) => {
    if (item.kind === "folder") onOpenFolder(item.id);
    else void file.openFile(item.id);
  };

  const columns: DriveColumn<DriveItem>[] = [
    // Kết quả tìm kiếm nằm ở nhiều cấp → cần biết mục ở đâu
    ...(listing.keyword
      ? [
          {
            header: "Vị trí",
            width: 180,
            mobile: true,
            render: (i: DriveItem) => <DriveLocation path={i.path} />,
          },
        ]
      : []),
    {
      header: "Dung lượng",
      width: 120,
      mobile: true,
      render: (i) => formatDriveSize(i),
    },
    {
      header: "Cập nhật",
      width: 156,
      mobile: true,
      render: (i) => formatDateTime(i.updatedAt),
    },
    // Đang tìm thì nhường chỗ cho cột Vị trí
    ...(listing.keyword
      ? []
      : [
          {
            header: "Người tạo",
            width: 140,
            render: (i: DriveItem) => i.createdBy?.fullName,
          },
        ]),
  ];

  const renderActions = (item: DriveItem) => (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Thao tác với ${item.name}`}
          className="h-8 w-8 shrink-0 cursor-pointer p-0 text-text-secondary hover:bg-primary-light hover:text-primary"
        >
          <MoreVertical size={16} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem onClick={() => openItem(item)}>
          {item.kind === "folder" ? <FolderOpen /> : <Eye />}
          {item.kind === "folder" ? "Mở thư mục" : "Xem trước"}
        </DropdownMenuItem>
        {item.kind === "file" && (
          <DropdownMenuItem onClick={() => void file.download(item.id)}>
            <Download />
            Tải về
          </DropdownMenuItem>
        )}
        {canUpdate && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setRenaming(item)}>
              <Pencil />
              Đổi tên
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setMoving([item])}>
              <FolderInput />
              Di chuyển
            </DropdownMenuItem>
            {item.kind === "file" && (
              <DropdownMenuItem onClick={() => pickReplacement(item)}>
                <RefreshCw />
                Thay nội dung
              </DropdownMenuItem>
            )}
          </>
        )}
        {canDelete && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-error focus:bg-error focus:text-white"
              onClick={() => setDeleting([item])}
            >
              <Trash2 />
              Xóa
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="flex min-w-0 flex-col gap-[var(--sp-section)]">
      <FilterToolbar
        search={listing.search}
        onSearchChange={(value) => {
          listing.setSearch(value);
          clearSelection();
        }}
        searchPlaceholder={
          folderId ? "Tìm trong thư mục này..." : "Tìm trong toàn bộ kho..."
        }
        showFilters={false}
      >
        {null}
      </FilterToolbar>

      <div
        className={cn(
          "relative flex flex-col gap-3 rounded-lg border border-border bg-bg-card p-3 shadow-card",
          dragOver && "border-primary",
        )}
        onDragOver={(e) => {
          if (!isFileDrag(e)) return;
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null))
            setDragOver(false);
        }}
        onDrop={(e) => {
          setDragOver(false);
          if (!isFileDrag(e)) return;
          e.preventDefault();
          onUpload(Array.from(e.dataTransfer.files));
        }}
      >
        {/* Đang chọn nhiều → thanh thao tác thay chỗ đường dẫn, danh sách không bị đẩy xuống */}
        <div className="flex min-h-9 flex-wrap items-center gap-2 sm:flex-nowrap">
          {onShowTree && (
            <AppTooltip content="Hiện cây thư mục">
              <Button
                variant="ghost"
                size="sm"
                aria-label="Hiện cây thư mục"
                className="hidden h-8 w-8 cursor-pointer p-0 text-text-secondary hover:bg-primary-light hover:text-primary lg:inline-flex"
                onClick={onShowTree}
              >
                <PanelLeftOpen size={16} />
              </Button>
            </AppTooltip>
          )}
          {selecting ? (
            <>
              <AppTooltip content="Thoát chọn nhiều">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Thoát chọn nhiều"
                  className="h-8 w-8 cursor-pointer p-0 text-text-secondary hover:bg-primary-light hover:text-primary"
                  onClick={exitSelecting}
                >
                  <X size={16} />
                </Button>
              </AppTooltip>
              <span className="mr-auto text-[length:var(--fs-base)] font-medium text-text-primary">
                Đã chọn {selected.length} mục
              </span>
              {canUpdate && (
                <AppTooltip content={emptyReason}>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!!emptyReason}
                    className="cursor-pointer gap-1.5 border-border"
                    onClick={() => setMoving(selected)}
                  >
                    <FolderInput size={14} />
                    Di chuyển
                  </Button>
                </AppTooltip>
              )}
              {canDelete && (
                <AppTooltip content={emptyReason}>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!!emptyReason}
                    className="cursor-pointer gap-1.5 border-border text-error hover:bg-error hover:text-white"
                    onClick={() => setDeleting(selected)}
                  >
                    <Trash2 size={14} />
                    Xóa
                  </Button>
                </AppTooltip>
              )}
            </>
          ) : (
            <>
              <DriveBreadcrumb
                rootLabel={DRIVE_ROOT_LABEL}
                path={path}
                onSelect={(index) => onOpenFolder(path[index]?.id)}
                className="basis-full sm:flex-1 sm:basis-0"
              />
              {listing.query.data && (
                <span className="mr-auto shrink-0 rounded-full bg-primary-light px-2.5 py-0.5 text-[length:var(--fs-sm)] font-medium text-primary sm:mr-2">
                  {listing.keyword
                    ? `${listing.total} kết quả`
                    : `${listing.total} mục`}
                </span>
              )}
              {(canUpdate || canDelete) && listing.items.length > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  className="shrink-0 cursor-pointer gap-1.5 border-border"
                  onClick={() => setSelecting(true)}
                >
                  <ListChecks size={14} />
                  Chọn nhiều
                </Button>
              )}
            </>
          )}
        </div>

        <DriveItemList
          items={listing.items}
          columns={columns}
          query={listing.query}
          // Đang chọn nhiều thì bấm dòng là tích, không mở
          onOpen={
            selecting
              ? (item) => toggleSelected([item], !selectedIds.has(item.id))
              : openItem
          }
          busyId={file.busyId}
          selection={
            selecting
              ? {
                  isSelected: (i) => selectedIds.has(i.id),
                  onToggle: toggleSelected,
                }
              : undefined
          }
          renderActions={renderActions}
          empty={
            listing.keyword
              ? {
                  title: "Không tìm thấy tài liệu",
                  description: "Thử đổi từ khóa hoặc tìm từ thư mục gốc.",
                }
              : {
                  title: folderId ? "Thư mục trống" : "Kho chưa có tài liệu",
                  description: canCreate
                    ? "Kéo thả file vào đây hoặc bấm Tải lên."
                    : undefined,
                }
          }
          errorAction={
            folderId && (
              <Button
                size="sm"
                className="cursor-pointer"
                onClick={() => onOpenFolder()}
              >
                Về thư mục gốc
              </Button>
            )
          }
        />

        {listing.items.length > 0 && (
          <Pagination
            pageIndex={listing.pageIndex}
            totalPages={listing.totalPages}
            onPageChange={(page) => {
              listing.setPageIndex(page);
              clearSelection();
            }}
            pageSize={listing.pageSize}
            onPageSizeChange={(size) => {
              listing.setPageSize(size);
              clearSelection();
            }}
          />
        )}

        {dragOver && (
          <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-primary bg-primary-light/90 text-primary">
            <UploadCloud size={32} />
            <span className="font-medium">Thả file để tải lên thư mục này</span>
          </div>
        )}
      </div>

      <input
        ref={replaceInputRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = "";
          handleReplacementPicked(picked);
        }}
      />

      {file.preview && (
        <PreviewModal
          open
          onClose={file.closePreview}
          url={file.preview.url}
          fileName={file.preview.name}
        />
      )}
      {renaming && (
        <DriveNameDialog item={renaming} onClose={() => setRenaming(null)} />
      )}
      {moving && (
        <MoveDriveItemsDialog
          items={moving}
          onClose={() => setMoving(null)}
          onMoved={() => {
            setMoving(null);
            exitSelecting();
          }}
        />
      )}
      {deleting && (
        <DeleteDriveItemsDialog
          items={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            exitSelecting();
          }}
        />
      )}
      {replacing && (
        <ConfirmModal
          open
          onOpenChange={(open) => !open && setReplacing(null)}
          title="Thay nội dung file?"
          description={`Nội dung của “${replacing.item.name}” được thay bằng “${replacing.file.name}”. Tên, vị trí và hợp đồng đang gắn giữ nguyên. Bản cũ không được giữ lại.`}
          confirmLabel="Thay nội dung"
          loading={replaceMutation.isPending}
          onConfirm={() => replaceMutation.mutate(replacing)}
        />
      )}
    </div>
  );
}
