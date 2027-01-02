// Spec: docs/docs-be/vehicle_fe.md — field null bị BE bỏ khỏi response → khai báo optional, đọc bằng `?.` / `??`.

export type VehicleStatus = "at_yard" | "renting" | "maintenance" | "broken" | "sold";
export type EngineType = "Fuel" | "Electric";
export type InspectionResult = "passed" | "failed";
export type VehicleType =
  | "telescopic_boom"
  | "articulating_boom"
  | "scissor"
  | "vertical_mast"
  | "spider";

export interface PageMeta {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

// Hợp đồng của lần giao chưa trả. Không có field này KHÔNG có nghĩa là xe rảnh:
// người dùng thiếu quyền contracts.view cũng không nhận được.
export interface VehicleCurrentContract {
  id: string;
  contractNumber?: string | null;
  contractType?: "rental" | "framework";
  // Dữ liệu cũ có thể là completed / cancelled
  status: "not_started" | "active" | "completed" | "cancelled";
  siteAddress?: string | null;
  customerName?: string | null;
  /** true = xe đang cho công ty đối tác thuê (HĐ loại nào cũng vậy) */
  customerIsPartner?: boolean;
}

// GET /vehicles — item danh sách
export interface VehicleListItem {
  id: string;
  serialNumber: string;
  model: string;
  manufacturer: string;
  manufactureYear?: number;
  engineType?: EngineType;
  /** Xe cũ chưa có loại → không có field */
  vehicleType?: VehicleType | null;
  status: VehicleStatus;
  workHeight?: number | null;
  primaryImageUrl?: string | null;
  createdAt: string;
  updatedAt: string;
  lat?: number | null;
  lng?: number | null;
  locationUpdatedAt?: string | null;
  currentContract?: VehicleCurrentContract | null;
}

export interface VehicleListResponse {
  success: boolean;
  data: VehicleListItem[];
  meta: PageMeta;
}

export interface VehicleListParams {
  search?: string;
  status?: VehicleStatus;
  vehicle_type?: VehicleType;
  min_work_height?: number;
  max_work_height?: number;
  /** true = chỉ xe at_yard và không còn lần giao nào chưa trả (cùng điều kiện VEHICLE_NOT_ASSIGNABLE /
   *  VEHICLE_ALREADY_IN_CONTRACT). BE lọc trước khi phân trang → meta đúng. Không dùng thì bỏ key, đừng gửi false */
  assignable?: boolean;
  /** Loại các xe đã chọn ở dòng khác trong cùng form. Tối đa 200 id; `getVehicles` tự nối thành "1,2,3" */
  exclude_ids?: string[];
  page?: number;
  page_size?: number;
}

// GET /vehicles/{id} và GET /vehicles/by-qr/{qrCode}
export interface VehicleDetail extends VehicleListItem {
  capacity?: number | null;
  occupancy?: number | null;
  platformHeight?: number | null;
  liftingSpeed?: number | null;
  travelingSpeed?: number | null;
  note?: string | null;
  qrCode: string;
  /** Text tự do, không phải id khách hàng */
  ownerName?: string | null;
  purchaseDate?: string | null; // yyyy-MM-dd
  purchasePrice?: number | null;
}

// POST /vehicles — PUT dùng cùng body trừ serialNumber
export interface VehicleUpsertBody {
  model: string;
  manufacturer: string;
  /** Bắt buộc khi tạo (CreateVehicleBody). Sửa: không gửi = giữ; bị ẩn thì không được gửi */
  manufactureYear?: number;
  engineType?: EngineType;
  // POST bắt buộc; PUT không gửi = giữ loại cũ
  vehicleType?: VehicleType;
  // PUT sửa từng phần: không gửi / null = giữ giá trị cũ. Số / ngày đã có KHÔNG xóa về trống được
  capacity?: number;
  occupancy?: number;
  platformHeight?: number;
  workHeight?: number;
  liftingSpeed?: number;
  travelingSpeed?: number;
  // Chuỗi tùy chọn: PUT "" = xóa
  note?: string;
  // Đi theo cặp. PUT không gửi → BE giữ vị trí cũ
  lat?: number;
  lng?: number;
  ownerName?: string;
  purchaseDate?: string;
  purchasePrice?: number;
}

/**
 * `fields` của `POST /documents/{id}/extract` với `docType: "vehicle"` — cùng tên/đơn vị với body `POST /vehicles`
 * (tải trọng kg, chiều cao m, tốc độ nâng m/s, tốc độ di chuyển km/h). Không đọc được thì BE bỏ key hoặc trả null.
 * Không có người sở hữu / ngày mua / giá mua / vị trí / ghi chú.
 */
export interface VehicleAutofillFields {
  serialNumber?: string | null;
  model?: string | null;
  manufacturer?: string | null;
  manufactureYear?: number | null;
  vehicleType?: VehicleType | null;
  engineType?: EngineType | null;
  capacity?: number | null;
  occupancy?: number | null;
  platformHeight?: number | null;
  workHeight?: number | null;
  liftingSpeed?: number | null;
  travelingSpeed?: number | null;
}

export interface CreateVehicleBody extends VehicleUpsertBody {
  manufactureYear: number;
  engineType: EngineType;
  serialNumber: string;
  vehicleType: VehicleType;
}

export interface VehicleLocation {
  lat: number;
  lng: number;
  locationUpdatedAt: string;
}

export interface VehicleStatusLog {
  id: string;
  fromStatus: VehicleStatus;
  toStatus: VehicleStatus;
  reason?: string | null;
  changedAt: string;
  changedBy: string;
  changedByName: string;
  // Minh chứng di chuyển — chỉ có ở lần xe đi làm (→ renting) / về bãi (renting → at_yard), BE bỏ key khi không có.
  // transportPlate đã chuẩn hóa liền + in hoa ("60C81996") → hiển thị qua formatTransportPlate
  transportPlate?: string | null;
  lat?: number | null;
  lng?: number | null;
  photos?: VehicleMovementPhoto[] | null;
}

// Ảnh minh chứng (private) — url là link tạm, hết hạn lúc expiresAt (~1 giờ) → GET status-logs lại để lấy link mới
export interface VehicleMovementPhoto {
  id: string;
  fileName: string;
  url: string;
  expiresAt: string;
}

// PATCH /vehicles/{id}/status. returnDate chỉ khi renting → at_yard. transportPlate / lat / lng / documentIds chỉ khi
// đi làm (→ renting) hoặc về bãi (renting → at_yard), lần chuyển khác gửi kèm → 400. BE không bắt buộc field nào
export interface ChangeVehicleStatusBody {
  newStatus: VehicleStatus;
  reason?: string;
  returnDate?: string;
  transportPlate?: string;
  lat?: number;
  lng?: number;
  documentIds?: string[];
}

export interface VehicleStatusLogsResponse {
  success: boolean;
  data: VehicleStatusLog[];
  meta: PageMeta;
}

// File private (bảo hiểm / kiểm định) — sasUrl hết hạn ~1 giờ
export interface VehicleDocumentRef {
  id: string;
  docType: string;
  fileName: string;
  mimeType: string;
  fileSizeKb: number;
  note?: string | null;
  uploadedAt: string;
  sasUrl: string;
  sasExpiresAt: string;
}

export interface InsuranceRecord {
  id: string;
  insuranceNumber?: string | null;
  provider?: string | null;
  issueDate?: string | null; // yyyy-MM-dd
  expiryDate: string; // yyyy-MM-dd
  document?: VehicleDocumentRef | null;
  createdAt: string;
  createdById?: string | null;
  createdByName?: string | null;
}

export interface CreateInsuranceBody {
  insuranceNumber?: string;
  provider?: string;
  issueDate?: string;
  expiryDate: string;
  documentId?: string;
}

export interface InspectionRecord {
  id: string;
  inspectionNumber?: string | null;
  inspectionDate?: string | null; // yyyy-MM-dd
  expiryDate: string; // yyyy-MM-dd
  result?: InspectionResult | null;
  document?: VehicleDocumentRef | null;
  createdAt: string;
  createdById?: string | null;
  createdByName?: string | null;
}

export interface CreateInspectionBody {
  inspectionNumber?: string;
  inspectionDate?: string;
  expiryDate: string;
  result?: InspectionResult;
  documentId?: string;
}

/** PUT sửa từng phần: không gửi / null = giữ; "" xóa số bảo hiểm / nhà cung cấp; ngày chỉ đổi, không xóa */
export type UpdateInsuranceBody = Partial<CreateInsuranceBody>;

/** PUT sửa từng phần: "" xóa số kiểm định; ngày chỉ đổi, không xóa */
export type UpdateInspectionBody = Partial<CreateInspectionBody>;

// Ảnh xe ở vùng public — sasUrl cố định, không hết hạn
export interface VehicleImage {
  id: string;
  fileName: string;
  sasUrl: string;
  sasExpiresAt: string;
  isPrimary: boolean;
  uploadedAt: string;
}

export interface VehicleImagesData {
  primaryImageId?: string | null;
  images: VehicleImage[];
  total: number;
  remainingSlots: number;
}

export interface VehicleProfile {
  id: string;
  fileName: string;
  sasUrl: string;
  sasExpiresAt: string;
  fileSizeKb: number;
  uploadedAt: string;
  uploadedById?: string | null;
  uploadedByName?: string | null;
}

// GET /vehicles/{id}/document-bundle — header X-Document-Bundle cho biết loại giấy tờ nào có trong file
export type DocumentBundleKind = "inspection" | "insurance" | "profile";
export type DocumentBundleState = "included" | "missing" | "unsupported_format" | "unreadable";

export interface VehicleDocumentBundle {
  blob: Blob;
  /** Từ Content-Disposition; không đọc được thì undefined */
  fileName?: string;
  status: Partial<Record<DocumentBundleKind, DocumentBundleState>>;
}
