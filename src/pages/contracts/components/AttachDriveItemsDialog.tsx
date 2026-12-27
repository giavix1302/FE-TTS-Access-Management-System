import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Search } from "lucide-react";
import {
  MobileSheetBody,
  MobileSheetContent,
  MobileSheetDialog,
  MobileSheetFooter,
  MobileSheetFullscreenHeader,
  MobileSheetHeader,
  MobileSheetTitle,
} from "@/components/shared/MobileSheet";
import { PreviewModal } from "@/components/shared/FileCard";
import { Pagination } from "@/components/shared/Pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { linkDriveItems } from "@/api/drive.api";
import { DRIVE_MAX_IDS, DRIVE_ROOT_LABEL } from "@/constants/drive";
import { useDriveFile } from "@/hooks/useDriveFile";
import { useDriveListing } from "@/hooks/useDriveListing";
import { DriveBreadcrumb } from "@/pages/drive/components/DriveBreadcrumb";
import { DriveItemList, type DriveColumn } from "@/pages/drive/components/DriveItemList";
import { DriveLocation } from "@/pages/drive/components/DriveLocation";
import { getApiError, isDataScopeExceededError } from "@/utils/apiError";
import { formatDriveSize, getDriveErrorMessage, isDriveGoneError } from "@/utils/drive";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { DriveFolderRef, DriveItem } from "@/types/drive.types";

interface PickerFolderProps {
  path: DriveFolderRef[];
  onNavigate: (path: DriveFolderRef[]) => void;
  linkedIds: Set<string>;
  selected: Map<string, DriveItem>;
  onToggle: (items: DriveItem[], checked: boolean) => void;
  onPreview: (id: string) => void;
  busyId: string | null;
}

// Một thư mục trong hộp chọn — mount lại theo `key` khi đổi thư mục
function PickerFolder({ path, onNavigate, linkedIds, selected, onToggle, onPreview, busyId }: PickerFolderProps) {
  const listing = useDriveListing(path.at(-1)?.id);
  const columns: DriveColumn<DriveItem>[] = [
    ...(listing.keyword
      ? [{ header: "Vị trí", width: 200, mobile: true, render: (i: DriveItem) => <DriveLocation path={i.path} /> }]
      : []),
    { header: "Dung lượng", width: 120, mobile: true, render: (i) => formatDriveSize(i) },
  ];

  return (
    <>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
        <Input
          value={listing.search}
          onChange={(e) => listing.setSearch(e.target.value)}
          placeholder={path.length ? "Tìm trong thư mục này..." : "Tìm trong toàn bộ kho..."}
          aria-label="Tìm tài liệu"
          className="border-border pl-9"
        />
      </div>
      <DriveBreadcrumb
        rootLabel={DRIVE_ROOT_LABEL}
        path={path}
        onSelect={(index) => onNavigate(path.slice(0, index + 1))}
      />
      <DriveItemList
        items={listing.items}
        columns={columns}
        query={listing.query}
        busyId={busyId}
        onOpen={(item) =>
          item.kind === "folder"
            ? onNavigate([...item.path, { id: item.id, name: item.name }])
            : onPreview(item.id)
        }
        selection={{
          isSelected: (item) => linkedIds.has(item.id) || selected.has(item.id),
          isLocked: (item) => linkedIds.has(item.id),
          onToggle,
        }}
        renderBadge={(item) =>
          linkedIds.has(item.id) && (
            <span className="shrink-0 rounded-full bg-success-light px-2 py-0.5 text-[length:var(--fs-sm)] font-medium text-success">
              Đã gắn
            </span>
          )
        }
        empty={{
          title: listing.keyword ? "Không tìm thấy tài liệu" : path.length ? "Thư mục trống" : "Kho chưa có tài liệu",
          description: listing.keyword ? "Thử đổi từ khóa." : "Tải file lên ở màn Kho tài liệu trước khi gắn.",
        }}
        errorAction={
          path.length > 0 && (
            <Button size="sm" className="cursor-pointer" onClick={() => onNavigate([])}>
              Về thư mục gốc
            </Button>
          )
        }
      />
      {listing.totalPages > 1 && (
        <Pagination
          pageIndex={listing.pageIndex}
          totalPages={listing.totalPages}
          onPageChange={listing.setPageIndex}
        />
      )}
    </>
  );
}

/** Chọn file / thư mục có sẵn trong kho để gắn vào hợp đồng (giữ lựa chọn khi đổi thư mục). Cha chỉ mount khi mở */
export function AttachDriveItemsDialog({
  contractId,
  linkedIds,
  onClose,
}: {
  contractId: string;
  linkedIds: Set<string>;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const file = useDriveFile();
  const [path, setPath] = useState<DriveFolderRef[]>([]);
  const [selected, setSelected] = useState<Map<string, DriveItem>>(new Map());
  const tooMany = selected.size > DRIVE_MAX_IDS;

  const mutation = useMutation({
    mutationFn: (items: DriveItem[]) =>
      linkDriveItems(
        contractId,
        items.map((i) => i.id),
      ),
    onSuccess: (_, items) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.drive.contractLinks(contractId) });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.history(contractId) });
      toast.success(`Đã gắn ${items.length} tài liệu vào hợp đồng`);
      onClose();
    },
    onError: (err, items) => {
      toast.error(getDriveErrorMessage(err, items));
      const alreadyLinked = getApiError(err).code === "DRIVE_ITEM_ALREADY_LINKED";
      if (isDriveGoneError(err) || alreadyLinked) {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.drive.all });
      }
      // Bỏ mục không còn trong kho khỏi lựa chọn để gắn được phần còn lại
      const index = /^nodeIds\[(\d+)\]$/i.exec(getApiError(err).details?.[0]?.field ?? "")?.[1];
      const gone = index === undefined ? undefined : items[Number(index)];
      if (isDriveGoneError(err) && gone) {
        setSelected((prev) => {
          const next = new Map(prev);
          next.delete(gone.id);
          return next;
        });
      }
      if (alreadyLinked || isDataScopeExceededError(err)) onClose();
    },
  });

  const title = "Gắn tài liệu từ kho";
  return (
    <MobileSheetDialog open onOpenChange={(open) => !open && !mutation.isPending && onClose()}>
      <MobileSheetContent
        mobileVariant="fullscreen"
        title={title}
        className="sm:!flex sm:h-[85dvh] sm:max-w-3xl sm:flex-col sm:!overflow-hidden"
      >
        <MobileSheetFullscreenHeader title={title} />
        <MobileSheetHeader className="hidden sm:flex" showMobileClose={false}>
          <MobileSheetTitle>{title}</MobileSheetTitle>
          <p className="mt-1.5 text-[length:var(--fs-base)] text-text-secondary">
            Gắn cả thư mục thì hợp đồng luôn thấy nội dung mới nhất của thư mục đó.
          </p>
        </MobileSheetHeader>
        <MobileSheetBody className="min-h-0 flex-1 overflow-y-auto">
          <PickerFolder
            key={path.at(-1)?.id ?? "root"}
            path={path}
            onNavigate={setPath}
            linkedIds={linkedIds}
            selected={selected}
            onToggle={(items, checked) =>
              setSelected((prev) => {
                const next = new Map(prev);
                items.forEach((i) => (checked ? next.set(i.id, i) : next.delete(i.id)));
                return next;
              })
            }
            onPreview={(id) => void file.openFile(id)}
            busyId={file.busyId}
          />
        </MobileSheetBody>
        <MobileSheetFooter className="flex-wrap">
          <div className="mr-auto flex items-center gap-2 text-[length:var(--fs-base)]">
            <span className={tooMany ? "text-error" : "text-text-secondary"}>
              Đã chọn {selected.size} mục{tooMany && ` (tối đa ${DRIVE_MAX_IDS} mục mỗi lần)`}
            </span>
            {selected.size > 0 && (
              <button
                type="button"
                className="cursor-pointer text-primary hover:underline"
                onClick={() => setSelected(new Map())}
              >
                Bỏ chọn
              </button>
            )}
          </div>
          <Button variant="outline" className="cursor-pointer" disabled={mutation.isPending} onClick={onClose}>
            Hủy
          </Button>
          <Button
            className="cursor-pointer"
            disabled={selected.size === 0 || tooMany || mutation.isPending}
            onClick={() => mutation.mutate([...selected.values()])}
          >
            {mutation.isPending ? "Đang gắn..." : "Gắn vào hợp đồng"}
          </Button>
        </MobileSheetFooter>
        {/* Nằm trong Content để Dialog cha không coi thao tác ở hộp xem trước là bấm ra ngoài */}
        {file.preview && (
          <PreviewModal open onClose={file.closePreview} url={file.preview.url} fileName={file.preview.name} />
        )}
      </MobileSheetContent>
    </MobileSheetDialog>
  );
}
