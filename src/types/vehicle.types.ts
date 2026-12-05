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
  id: number;
  contractNumber?: string | null;
  // Dữ liệu cũ có thể là completed / cancelled
  status: "not_started" | "active" | "completed" | "cancelled";
  siteAddress?: string | null;
  customerName?: string | null;
}

// GET /vehicles — item danh sách
export interface VehicleListItem {
  id: number;
  serialNumber: string;
  model: string;
  manufacturer: string;
  manufactureYear: number;
  engineType: EngineType;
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
  exclude_ids?: number[];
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
  manufactureYear: number;
  engineType: EngineType;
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
  serialNumber: string;
  vehicleType: VehicleType;
}

export interface VehicleLocation {
  lat: number;
  lng: number;
  locationUpdatedAt: string;
}

export interface VehicleStatusLog {
  id: number;
  fromStatus: VehicleStatus;
  toStatus: VehicleStatus;
  reason?: string | null;
  changedAt: string;
  changedBy: number;
  changedByName: string;
}

export interface VehicleStatusLogsResponse {
  success: boolean;
  data: VehicleStatusLog[];
  meta: PageMeta;
}

// File private (bảo hiểm / kiểm định) — sasUrl hết hạn ~1 giờ
export interface VehicleDocumentRef {
  id: number;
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
  id: number;
  insuranceNumber?: string | null;
  provider?: string | null;
  issueDate?: string | null; // yyyy-MM-dd
  expiryDate: string; // yyyy-MM-dd
  document?: VehicleDocumentRef | null;
  createdAt: string;
  createdById?: number | null;
  createdByName?: string | null;
}

export interface CreateInsuranceBody {
  insuranceNumber?: string;
  provider?: string;
  issueDate?: string;
  expiryDate: string;
  documentId?: number;
}

export interface InspectionRecord {
  id: number;
  inspectionNumber?: string | null;
  inspectionDate?: string | null; // yyyy-MM-dd
  expiryDate: string; // yyyy-MM-dd
  result?: InspectionResult | null;
  document?: VehicleDocumentRef | null;
  createdAt: string;
  createdById?: number | null;
  createdByName?: string | null;
}

export interface CreateInspectionBody {
  inspectionNumber?: string;
  inspectionDate?: string;
  expiryDate: string;
  result?: InspectionResult;
  documentId?: number;
}

/** PUT sửa từng phần: không gửi / null = giữ; "" xóa số bảo hiểm / nhà cung cấp; ngày chỉ đổi, không xóa */
export type UpdateInsuranceBody = Partial<CreateInsuranceBody>;

/** PUT sửa từng phần: "" xóa số kiểm định; ngày chỉ đổi, không xóa */
export type UpdateInspectionBody = Partial<CreateInspectionBody>;

// Ảnh xe ở vùng public — sasUrl cố định, không hết hạn
export interface VehicleImage {
  id: number;
  fileName: string;
  sasUrl: string;
  sasExpiresAt: string;
  isPrimary: boolean;
  uploadedAt: string;
}

export interface VehicleImagesData {
  primaryImageId?: number | null;
  images: VehicleImage[];
  total: number;
  remainingSlots: number;
}

export interface VehicleProfile {
  id: number;
  fileName: string;
  sasUrl: string;
  sasExpiresAt: string;
  fileSizeKb: number;
  uploadedAt: string;
  uploadedById?: number | null;
  uploadedByName?: string | null;
}
