import { createElement } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { uploadDriveFiles } from "@/api/drive.api";
import { FileNameList } from "@/pages/drive/components/FileNameList";
import { useAuthStore } from "@/stores/authStore";
import { useDriveUploadStore } from "@/stores/driveUploadStore";
import { getApiError, getApiErrorMessage, getApiErrorStatus } from "@/utils/apiError";
import { toUploadBatches } from "@/utils/drive";
import { validateUploadFile } from "@/utils/fileValidation";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { DriveItem } from "@/types/drive.types";

// Lỗi do chính file trong lượt → bỏ file đó, làm tiếp. Lỗi khác (thư mục đã xóa, 429, mất mạng…) thì dừng hẳn
const FILE_ERROR_CODES = ["INVALID_FILE_TYPE", "FILE_TOO_LARGE"];

// Đang tải mà đóng / tải lại tab → trình duyệt hỏi lại
const warnBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();

const showFailures = (title: string, names: string[]) =>
  toast.error(title, {
    description: createElement(FileNameList, { names }),
    // Người dùng cần danh sách để chọn lại đúng file còn thiếu → không tự tắt
    duration: Infinity,
    closeButton: true,
  });

/** Upload nhiều file vào một thư mục, tự chia lượt. Đổi thư mục / sang trang khác vẫn chạy tiếp (tiến độ ở store) */
export function useDriveUpload() {
  const queryClient = useQueryClient();
  const progress = useDriveUploadStore((s) => s.progress);

  const upload = async (files: File[], parentId?: string) => {
    const { progress: running, setProgress } = useDriveUploadStore.getState();
    if (running) return;

    // Một file sai là BE từ chối cả lượt → bỏ file sai ra trước
    const valid: File[] = [];
    const rejected: string[] = [];
    files.forEach((file) => {
      const error = validateUploadFile(file) ?? (file.size === 0 ? "File rỗng" : null);
      if (error) rejected.push(`${file.name}: ${error}`);
      else valid.push(file);
    });
    if (!valid.length) {
      if (rejected.length) showFailures("Không có file nào hợp lệ để tải lên", rejected);
      return;
    }

    const userId = useAuthStore.getState().user?.id;
    const created: DriveItem[] = [];
    let stopError: { title: string; names: string[] } | undefined;
    setProgress({ done: 0, total: valid.length });
    window.addEventListener("beforeunload", warnBeforeUnload);

    try {
      const queue = toUploadBatches(valid);
      while (queue.length) {
        // Đã đăng xuất / đổi tài khoản → không tải tiếp dưới tên người khác
        if (useAuthStore.getState().user?.id !== userId) return;
        const batch = queue[0];
        try {
          created.push(...(await uploadDriveFiles(batch, parentId)));
          queue.shift();
          setProgress({ done: created.length, total: valid.length });
        } catch (err) {
          const message = getApiErrorMessage(err, "Không tải lên được");
          if (FILE_ERROR_CODES.includes(getApiError(err).code ?? "")) {
            // BE không lưu gì của lượt này và ghi tên file lỗi ở cuối message → bỏ file đó, gửi lại phần còn lại
            const bad = batch.find((file) => message.endsWith(`: ${file.name}`));
            const rest = bad ? batch.filter((file) => file !== bad) : [];
            rejected.push(...(bad ? [bad] : batch).map((file) => `${file.name}: nội dung file không hợp lệ`));
            if (rest.length) queue[0] = rest;
            else queue.shift();
            continue;
          }
          // Không có phản hồi → BE có thể đã lưu xong lượt này, tải lại ngay sẽ bị trùng
          stopError = {
            title:
              getApiErrorStatus(err) === undefined
                ? "Mất kết nối khi đang tải lên. Hãy kiểm tra danh sách trong kho trước khi tải lại các file:"
                : `${message}. Các file chưa tải lên:`,
            names: queue.flat().map((file) => file.name),
          };
          break;
        }
      }

      // BE có thể đổi tên (trùng, ký tự không hợp lệ) → báo theo tên trong response
      if (created.length === 1) toast.success(`Đã tải lên “${created[0].name}”`);
      else if (created.length) toast.success(`Đã tải lên ${created.length} file`);
      if (rejected.length) showFailures(`${rejected.length} file không hợp lệ, chưa tải lên:`, rejected);
      if (stopError) showFailures(stopError.title, stopError.names);
    } finally {
      window.removeEventListener("beforeunload", warnBeforeUnload);
      setProgress(null);
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.drive.all });
    }
  };

  return { upload, progress };
}
