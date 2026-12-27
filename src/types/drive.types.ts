import type { PageMeta } from "@/types/vehicle.types";

export type DriveItemKind = "folder" | "file";

export interface DriveFolderRef {
  id: string;
  name: string;
}

/** GET /drive/folders — mọi thư mục, dạng phẳng. Không có parentId = ở gốc */
export interface DriveFolder extends DriveFolderRef {
  parentId?: string;
}

interface DriveUser {
  id: string;
  fullName: string;
}

export interface DriveItem {
  id: string;
  kind: DriveItemKind;
  name: string;
  /** Không có = ở gốc */
  parentId?: string;
  /** Các thư mục chứa mục này, từ ngoài vào trong. [] = ở gốc */
  path: DriveFolderRef[];
  /** Chỉ file mới có */
  mimeType?: string;
  fileSizeKb?: number;
  /** Chỉ thư mục: số file + thư mục con nằm trực tiếp bên trong (0 = trống). Thùng rác không có */
  itemCount?: number;
  createdAt: string;
  createdBy?: DriveUser;
  updatedAt: string;
}

export interface DriveItemListResponse {
  success: boolean;
  data: DriveItem[];
  meta: PageMeta;
}

export interface GetDriveItemsParams {
  /** Không gửi = gốc */
  parent_id?: string;
  /** Có search: tìm ở mọi cấp bên dưới parent_id */
  search?: string;
  page?: number;
  page_size?: number;
}

/** Link tạm: `url` để xem, `downloadUrl` để tải về đúng tên hiển thị */
export interface DriveFileUrl {
  id: string;
  name: string;
  mimeType: string;
  fileSizeKb: number;
  url: string;
  downloadUrl: string;
  expiresAt: string;
}

export interface DriveTrashItem {
  id: string;
  kind: DriveItemKind;
  name: string;
  /** Không có = thư mục cũ không còn, khôi phục sẽ về gốc */
  path?: DriveFolderRef[];
  fileSizeKb?: number;
  deletedAt: string;
  deletedBy?: DriveUser;
  /** Thời điểm hệ thống tự xóa hẳn */
  purgeAt: string;
}

export interface DriveTrashResponse {
  success: boolean;
  data: DriveTrashItem[];
  meta: PageMeta;
}

/** Tài liệu gắn vào hợp đồng. Gỡ dùng `id` của link, không phải `item.id` */
export interface DriveLink {
  id: string;
  item: DriveItem;
  linkedAt: string;
  linkedBy?: DriveUser;
}
