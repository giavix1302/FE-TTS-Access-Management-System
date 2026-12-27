import { DRIVE_ROOT_LABEL, DRIVE_UPLOAD_MAX_BYTES, DRIVE_UPLOAD_MAX_FILES } from "@/constants/drive";
import { getApiError, getApiErrorMessage } from "@/utils/apiError";
import type { DriveFolder, DriveFolderRef, DriveItemKind } from "@/types/drive.types";

/** Khóa của thư mục gốc trong map cha → con */
export const DRIVE_ROOT_KEY = "";

/** Cha → các thư mục con, xếp theo tên */
export function groupFoldersByParent(folders: DriveFolder[]): Map<string, DriveFolder[]> {
  const map = new Map<string, DriveFolder[]>();
  [...folders]
    .sort((a, b) => a.name.localeCompare(b.name, "vi", { numeric: true }))
    .forEach((folder) => {
      const key = folder.parentId ?? DRIVE_ROOT_KEY;
      const siblings = map.get(key);
      if (siblings) siblings.push(folder);
      else map.set(key, [folder]);
    });
  return map;
}

/** Các thư mục từ ngoài vào tới chính `id`. Không tìm thấy (hoặc gốc) → [] */
export function getFolderPath(folders: DriveFolder[], id?: string | null): DriveFolderRef[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const path: DriveFolderRef[] = [];
  let current = id ? byId.get(id) : undefined;
  while (current && path.length <= folders.length) {
    path.unshift({ id: current.id, name: current.name });
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return path;
}

/** Vị trí dạng chữ: "Kho tài liệu / Hồ sơ / 2026" */
export const formatDrivePath = (path: DriveFolderRef[]): string =>
  [DRIVE_ROOT_LABEL, ...path.map((f) => f.name)].join(" / ");

/** Tách phần trước đuôi — BE luôn giữ đuôi file nên ô đổi tên chỉ sửa `stem` */
export function splitFileName(name: string): { stem: string; extension: string } {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? { stem: name.slice(0, dot), extension: name.slice(dot) } : { stem: name, extension: "" };
}

const formatSizeKb = (kb: number): string => {
  if (kb < 1024) return `${kb} KB`;
  return `${(kb / 1024).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} MB`;
};

/** Cột Dung lượng: file = dung lượng, thư mục = số mục nằm trực tiếp bên trong. null = không có (vd. thư mục trong thùng rác) */
export function formatDriveSize(item: { kind: DriveItemKind; fileSizeKb?: number; itemCount?: number }): string | null {
  if (item.kind === "file") return item.fileSizeKb == null ? null : formatSizeKb(item.fileSizeKb);
  if (item.itemCount == null) return null;
  return item.itemCount === 0 ? "Trống" : `${item.itemCount} mục`;
}

/** Thời gian chờ upload theo dung lượng: tính cho mạng chậm ~50 KB/giây, tối thiểu 2 phút */
export const getUploadTimeout = (files: File[]): number =>
  Math.max(120_000, Math.ceil(files.reduce((sum, f) => sum + f.size, 0) / 50));

/** Chia file thành các lượt upload vừa giới hạn số file và dung lượng một request của BE */
export function toUploadBatches(files: File[]): File[][] {
  const batches: File[][] = [];
  let bytes = 0;
  files.forEach((file) => {
    const batch = batches.at(-1);
    if (!batch || batch.length >= DRIVE_UPLOAD_MAX_FILES || bytes + file.size > DRIVE_UPLOAD_MAX_BYTES) {
      batches.push([file]);
      bytes = file.size;
    } else {
      batch.push(file);
      bytes += file.size;
    }
  });
  return batches;
}

const GONE_CODES = ["DRIVE_ITEM_NOT_FOUND", "DRIVE_FOLDER_NOT_FOUND", "DRIVE_LINK_NOT_FOUND"];

/** Mục / thư mục / link không còn → dữ liệu trên màn đã cũ, cần tải lại */
export const isDriveGoneError = (err: unknown): boolean => GONE_CODES.includes(getApiError(err).code ?? "");

/** Lỗi khi gửi danh sách: BE báo vị trí (`ids[2]`), message "không tìm thấy" không có tên → ghép tên mục đã gửi */
export function getDriveErrorMessage(err: unknown, sent: { name: string }[] = []): string {
  const { code, details } = getApiError(err);
  if (code === "DRIVE_ITEM_NOT_FOUND") {
    const index = /^(?:ids|nodeIds)\[(\d+)\]$/i.exec(details?.[0]?.field ?? "")?.[1];
    const name = index === undefined ? undefined : sent[Number(index)]?.name;
    if (name) return `“${name}” không còn trong kho hoặc đã vào thùng rác`;
  }
  return getApiErrorMessage(err);
}
