import axiosInstance from "@/api/axios";
import { getUploadTimeout } from "@/utils/drive";
import { withMimeType } from "@/utils/fileValidation";
import type { ApiResponse } from "@/types/common.types";
import type {
  DriveFileUrl,
  DriveFolder,
  DriveItem,
  DriveItemListResponse,
  DriveLink,
  DriveTrashResponse,
  GetDriveItemsParams,
} from "@/types/drive.types";

// Spec awpms/docs/docs-fe/docs-27122026-drive.md

// ─── Kho ──────────────────────────────────────────────────────────────────────

export const getDriveItems = (params?: GetDriveItemsParams): Promise<DriveItemListResponse> =>
  axiosInstance.get("/drive/items", { params }).then((r) => r.data);

export const getDriveFolders = (): Promise<ApiResponse<DriveFolder[]>> =>
  axiosInstance.get("/drive/folders").then((r) => r.data);

// Một mục kèm `path` (các thư mục chứa nó)
export const getDriveItem = (id: string): Promise<ApiResponse<DriveItem>> =>
  axiosInstance.get(`/drive/items/${id}`).then((r) => r.data);

// Link tạm — lấy mới mỗi lần xem / tải, không cache
export const getDriveFileUrl = (id: string): Promise<DriveFileUrl> =>
  axiosInstance.get(`/drive/items/${id}/url`).then((r) => r.data.data);

export const createDriveFolder = (body: { name: string; parentId?: string }): Promise<ApiResponse<DriveItem>> =>
  axiosInstance.post("/drive/folders", body).then((r) => r.data);

// 1–10 file mỗi lần (chia lượt ở useDriveUpload). Tên trong response có thể khác tên file gốc
export const uploadDriveFiles = (files: File[], parentId?: string): Promise<DriveItem[]> => {
  const form = new FormData();
  files.forEach((f) => form.append("files", withMimeType(f)));
  if (parentId) form.append("parent_id", parentId);
  return axiosInstance.post("/drive/files", form, { timeout: getUploadTimeout(files) }).then((r) => r.data.data);
};

export const renameDriveItem = (id: string, name: string): Promise<ApiResponse<DriveItem>> =>
  axiosInstance.put(`/drive/items/${id}`, { name }).then((r) => r.data);

// Không gửi parentId = chuyển ra gốc. Một mục lỗi thì không mục nào được chuyển
export const moveDriveItems = (ids: string[], parentId?: string): Promise<ApiResponse<DriveItem[]>> =>
  axiosInstance.post("/drive/items/move", { ids, parentId }).then((r) => r.data);

// Giữ tên, vị trí, link hợp đồng. Phải cùng định dạng; bản cũ không được giữ lại
export const replaceDriveFileContent = (id: string, file: File): Promise<ApiResponse<DriveItem>> => {
  const form = new FormData();
  form.append("file", withMimeType(file));
  return axiosInstance.put(`/drive/files/${id}/content`, form, { timeout: getUploadTimeout([file]) }).then((r) => r.data);
};

// Vào thùng rác. 409 DRIVE_ITEM_LINKED khi đang gắn hợp đồng mà chưa có confirmLinked
export const deleteDriveItems = (ids: string[], confirmLinked?: boolean): Promise<void> =>
  axiosInstance
    .post("/drive/items/delete", { ids, ...(confirmLinked ? { confirmLinked: true } : {}) })
    .then(() => undefined);

// ─── Thùng rác ────────────────────────────────────────────────────────────────

export const getDriveTrash = (params: { page: number; page_size: number }): Promise<DriveTrashResponse> =>
  axiosInstance.get("/drive/trash", { params }).then((r) => r.data);

export const restoreDriveItem = (id: string): Promise<ApiResponse<DriveItem>> =>
  axiosInstance.post(`/drive/trash/${id}/restore`).then((r) => r.data);

export const purgeDriveItem = (id: string): Promise<void> =>
  axiosInstance.delete(`/drive/trash/${id}`).then(() => undefined);

// ─── Tài liệu khác của hợp đồng ───────────────────────────────────────────────

export const getContractDriveLinks = (contractId: string): Promise<ApiResponse<DriveLink[]>> =>
  axiosInstance.get(`/contracts/${contractId}/drive-links`).then((r) => r.data);

// Mục đã gắn thì BE bỏ qua
export const linkDriveItems = (contractId: string, nodeIds: string[]): Promise<ApiResponse<DriveLink[]>> =>
  axiosInstance.post(`/contracts/${contractId}/drive-links`, { nodeIds }).then((r) => r.data);

export const unlinkDriveItem = (contractId: string, linkId: string): Promise<void> =>
  axiosInstance.delete(`/contracts/${contractId}/drive-links/${linkId}`).then(() => undefined);
