import type { ExtractAiMetadata, ExtractMetadata, ExtractedFileTotals } from "@/types/contract.types";

// ─── Đồng bộ dữ liệu từ file (AI) — dùng chung mọi route `…/sync/extract` ─────
// HĐ, phụ lục, BBNT, hóa đơn, bảo hiểm, kiểm định, lý lịch xe. BE chỉ so sánh, không sửa gì; FE áp dụng mục
// người dùng tick bằng các PUT/POST/DELETE có sẵn (utils/recordSync.ts). Field null bị BE bỏ key → optional.

export interface SyncField {
  /** Chính là key gửi lên PUT để áp dụng */
  field: string;
  /** Chuỗi, số, hoặc ngày dạng yyyy-MM-dd */
  current?: string | number;
  /** Không có khi status = not_found */
  fromFile?: string | number;
  status: "changed" | "unchanged" | "not_found";
  applicable: boolean;
  /** Có thể do chọn nhầm file (hiện chỉ dùng cho serial xe) → cảnh báo + mặc định bỏ tick */
  needsReview?: boolean;
  /** Cùng nhóm (vd "amounts") → tick / bỏ tick cùng nhau, gửi cùng 1 request; bị chặn thì cả nhóm bị chặn */
  group?: string;
  blockedCode?: string;
  blockedReason?: string;
}

export type SyncLineField = "unit" | "quantity" | "duration" | "unitPrice";

export interface SyncLineSnapshot {
  serviceId: string;
  serviceName: string;
  unit: string;
  quantity?: number;
  duration?: number;
  /** `null` khi bị ẩn theo vai trò (contract_line_items.*) */
  unitPrice?: number | null;
  lineTotal?: number | null;
  /** Mô tả hạng mục trong file — không đem so sánh */
  note?: string;
}

/** Dòng dịch vụ — chỉ có ở HĐ (dòng gốc) và phụ lục (dòng của phụ lục) */
export interface SyncLine {
  status: "unchanged" | "changed" | "removed" | "added";
  /** Chỉ có ở unchanged / changed — độ chắc chắn khi ghép dòng file với dòng hệ thống */
  matchedBy?: "exact" | "service" | "unit_price" | "order";
  /** Không có ở added */
  lineItemId?: string;
  /** Không có ở added */
  current?: SyncLineSnapshot;
  /** Không có ở removed */
  fromFile?: SyncLineSnapshot;
  changedFields: SyncLineField[];
  applicable: boolean;
  needsReview: boolean;
  blockedCode?: string;
  blockedReason?: string;
}

export interface SyncTotals {
  /** Tiền bị ẩn theo vai trò (contracts.totals) thì `null` */
  current: { subtotal?: number | null; taxAmount?: number | null; totalAmount?: number | null };
  fromFile?: ExtractedFileTotals;
  /** Áp dụng MỌI mục applicable — không đổi theo checkbox, FE tự tính theo lựa chọn */
  afterApply?: { subtotal: number; taxAmount: number; totalAmount: number };
  /** VAT của công ty */
  vatRate?: number;
}

// ─── Bổ sung thông tin xe từ file kiểm định (đăng kiểm) ───────────────────────
// Có ở `POST /documents/{id}/extract` (docType inspection + vehicleId) và `…/inspection/{id}/sync/extract`.
// BE chỉ đề xuất trường xe ĐANG TRỐNG mà file có giá trị, không tự lưu. Tên + đơn vị trùng body `PUT /vehicles/{id}`.

export type VehicleFillField =
  | "capacity"
  | "occupancy"
  | "platformHeight"
  | "workHeight"
  | "liftingSpeed"
  | "travelingSpeed";

export interface VehicleFillItem {
  field: VehicleFillField;
  fromFile: number;
  /** Luôn "changed" (xe đang trống) — `current` không bao giờ có */
  status: "changed";
  applicable: boolean;
  needsReview?: boolean;
}

export interface VehicleFill {
  /** Số chế tạo đọc được trong file */
  fileSerialNumber?: string;
  /** false → `fields` rỗng, xem `blockedCode` / `blockedReason` */
  canApply: boolean;
  fields: VehicleFillItem[];
  /** Cảnh báo riêng phần thông tin xe (quy đổi đơn vị, bỏ giá trị…) — tách khỏi `extraction.warnings` */
  warnings?: string[];
  blockedCode?: "VEHICLE_SERIAL_MISMATCH" | "VEHICLE_SERIAL_NOT_IN_FILE" | (string & {});
  blockedReason?: string;
}

export interface RecordSyncResult {
  documentId: string;
  /** false = file chưa gắn vào bản ghi → khi áp dụng phải gửi documentId trong PUT, kể cả không tick field nào */
  isCurrentDocument: boolean;
  /** false: HĐ / phụ lục của HĐ đã đóng → chỉ xem */
  canApply: boolean;
  blockedReason?: string;
  fields: SyncField[];
  lineItems?: SyncLine[];
  totals?: SyncTotals;
  extraction?: ExtractMetadata;
  ai?: ExtractAiMetadata;
  /** Chỉ route đồng bộ kiểm định */
  vehicleFill?: VehicleFill;
}
