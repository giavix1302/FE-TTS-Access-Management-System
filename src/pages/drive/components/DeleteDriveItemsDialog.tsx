import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import { deleteDriveItems } from "@/api/drive.api";
import { getApiError, getApiErrorMessage } from "@/utils/apiError";
import { getDriveErrorMessage, isDriveGoneError } from "@/utils/drive";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { DriveItem } from "@/types/drive.types";

/** Đưa vào thùng rác. Mục đang gắn hợp đồng → BE trả 409, hỏi lại lần 2 rồi mới gửi confirmLinked */
export function DeleteDriveItemsDialog({
  items,
  onClose,
  onDeleted,
}: {
  items: DriveItem[];
  onClose: () => void;
  onDeleted: () => void;
}) {
  const queryClient = useQueryClient();
  const [linkedMessage, setLinkedMessage] = useState<string>();

  const mutation = useMutation({
    mutationFn: (confirmLinked: boolean) =>
      deleteDriveItems(
        items.map((i) => i.id),
        confirmLinked,
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.drive.all });
      toast.success(`Đã chuyển ${items.length} mục vào thùng rác`);
      onDeleted();
    },
    onError: (err) => {
      if (getApiError(err).code === "DRIVE_ITEM_LINKED") {
        setLinkedMessage(getApiErrorMessage(err));
        return;
      }
      toast.error(getDriveErrorMessage(err, items));
      if (isDriveGoneError(err)) {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.drive.all });
        onClose();
      }
    },
  });

  const hasFolder = items.some((i) => i.kind === "folder");
  return (
    <ConfirmModal
      open
      onOpenChange={(open) => !open && onClose()}
      title={
        linkedMessage
          ? "Tài liệu đang gắn vào hợp đồng"
          : items.length === 1
            ? `Xóa “${items[0].name}”?`
            : `Xóa ${items.length} mục?`
      }
      description={
        linkedMessage ??
        `${hasFolder ? "Thư mục được xóa cùng mọi thứ bên trong. " : ""}Có thể khôi phục từ thùng rác trong 30 ngày, sau đó hệ thống tự xóa hẳn.`
      }
      confirmLabel={linkedMessage ? "Vẫn xóa" : "Xóa"}
      variant="danger"
      loading={mutation.isPending}
      onConfirm={() => mutation.mutate(!!linkedMessage)}
    />
  );
}
