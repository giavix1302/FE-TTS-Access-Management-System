import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getDriveFileUrl } from "@/api/drive.api";
import { downloadFile } from "@/utils/documentFile";
import { getDriveErrorMessage, isDriveGoneError } from "@/utils/drive";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { DriveFileUrl } from "@/types/drive.types";

/** Xem trước / tải file trong kho. Link tạm nên lấy mới mỗi lần bấm. Nơi dùng render `PreviewModal` theo `preview` */
export function useDriveFile() {
  const queryClient = useQueryClient();
  const [preview, setPreview] = useState<DriveFileUrl | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Bấm liên tiếp nhiều file → chỉ mở file bấm sau cùng
  const openSeq = useRef(0);

  const handleError = (err: unknown) => {
    toast.error(getDriveErrorMessage(err));
    if (isDriveGoneError(err)) queryClient.invalidateQueries({ queryKey: QUERY_KEYS.drive.all });
  };
  const release = (id: string) => setBusyId((current) => (current === id ? null : current));

  const openFile = async (id: string) => {
    const seq = ++openSeq.current;
    setBusyId(id);
    try {
      const link = await getDriveFileUrl(id);
      if (seq === openSeq.current) setPreview(link);
    } catch (err) {
      if (seq === openSeq.current) handleError(err);
    } finally {
      release(id);
    }
  };

  const download = async (id: string) => {
    setBusyId(id);
    try {
      const link = await getDriveFileUrl(id);
      await downloadFile(link.downloadUrl, link.name);
    } catch (err) {
      handleError(err);
    } finally {
      release(id);
    }
  };

  return { preview, closePreview: () => setPreview(null), busyId, openFile, download };
}
