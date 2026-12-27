import { create } from "zustand";

interface DriveUploadState {
  /** null = không có lượt tải lên nào đang chạy */
  progress: { done: number; total: number } | null;
  setProgress: (progress: DriveUploadState["progress"]) => void;
}

/** Tiến độ tải lên kho tài liệu — nằm ngoài trang vì việc tải vẫn chạy tiếp khi người dùng sang trang khác */
export const useDriveUploadStore = create<DriveUploadState>((set) => ({
  progress: null,
  setProgress: (progress) => set({ progress }),
}));
