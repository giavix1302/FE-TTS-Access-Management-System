import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  MobileSheetBody,
  MobileSheetContent,
  MobileSheetDialog,
  MobileSheetFooter,
  MobileSheetHeader,
  MobileSheetTitle,
} from "@/components/shared/MobileSheet";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getDriveFolders, moveDriveItems } from "@/api/drive.api";
import { DRIVE_ROOT_LABEL } from "@/constants/drive";
import { FolderTree } from "@/pages/drive/components/FolderTree";
import { getApiError } from "@/utils/apiError";
import { getDriveErrorMessage, isDriveGoneError } from "@/utils/drive";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { DriveItem } from "@/types/drive.types";

/** Chọn thư mục đích rồi chuyển. Cha chỉ mount khi mở */
export function MoveDriveItemsDialog({
  items,
  onClose,
  onMoved,
}: {
  items: DriveItem[];
  onClose: () => void;
  onMoved: () => void;
}) {
  const queryClient = useQueryClient();
  // undefined = chưa chọn, null = gốc
  const [target, setTarget] = useState<string | null | undefined>(undefined);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: QUERY_KEYS.drive.folders,
    queryFn: getDriveFolders,
    staleTime: 0,
  });
  const folders = data?.data ?? [];
  const blockedIds = useMemo(() => new Set(items.map((i) => i.id)), [items]);

  const mutation = useMutation({
    mutationFn: (parentId: string | null) =>
      moveDriveItems(
        items.map((i) => i.id),
        parentId ?? undefined,
      ),
    onSuccess: (_, parentId) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.drive.all });
      const name = parentId ? folders.find((f) => f.id === parentId)?.name : DRIVE_ROOT_LABEL;
      toast.success(`Đã chuyển ${items.length} mục vào “${name}”`);
      onMoved();
    },
    onError: (err) => {
      if (!isDriveGoneError(err)) return; // lỗi hiện trong hộp, chọn thư mục khác được
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.drive.all });
      // Thư mục đích không còn → chọn lại; mục đang chuyển không còn → phải chọn lại từ danh sách
      if (getApiError(err).code === "DRIVE_FOLDER_NOT_FOUND") setTarget(undefined);
      else {
        toast.error(getDriveErrorMessage(err, items));
        onClose();
      }
    },
  });

  const disabledReason =
    target === undefined
      ? "Chọn thư mục đích"
      : items.every((i) => (i.parentId ?? null) === target)
        ? "Các mục đã nằm trong thư mục này"
        : undefined;
  const title = items.length === 1 ? `Di chuyển “${items[0].name}”` : `Di chuyển ${items.length} mục`;

  return (
    <MobileSheetDialog open onOpenChange={(open) => !open && !mutation.isPending && onClose()}>
      <MobileSheetContent mobileVariant="sheet" title={title} className="sm:max-w-md">
        <MobileSheetHeader>
          <MobileSheetTitle className="break-words leading-snug sm:pr-6">{title}</MobileSheetTitle>
        </MobileSheetHeader>
        <MobileSheetBody>
          <div className="max-h-[50dvh] min-h-48 overflow-y-auto rounded-md border border-border p-2">
            {isLoading ? (
              <Skeleton className="h-40 w-full" />
            ) : isError ? (
              <div className="flex flex-col items-center gap-2 py-8 text-text-secondary">
                Không tải được danh sách thư mục
                <Button size="sm" variant="outline" className="cursor-pointer" onClick={() => refetch()}>
                  Thử lại
                </Button>
              </div>
            ) : (
              <FolderTree
                folders={folders}
                selectedId={target}
                blockedIds={blockedIds}
                onSelect={(id) => {
                  setTarget(id);
                  mutation.reset();
                }}
              />
            )}
          </div>
          {mutation.isError && (
            <p className="text-[length:var(--fs-sm)] text-error">{getDriveErrorMessage(mutation.error, items)}</p>
          )}
        </MobileSheetBody>
        <MobileSheetFooter>
          <Button variant="outline" className="cursor-pointer" disabled={mutation.isPending} onClick={onClose}>
            Hủy
          </Button>
          <AppTooltip content={disabledReason}>
            <Button
              className="cursor-pointer"
              disabled={!!disabledReason || mutation.isPending}
              onClick={() => target !== undefined && mutation.mutate(target)}
            >
              {mutation.isPending ? "Đang chuyển..." : "Chuyển đến đây"}
            </Button>
          </AppTooltip>
        </MobileSheetFooter>
      </MobileSheetContent>
    </MobileSheetDialog>
  );
}
