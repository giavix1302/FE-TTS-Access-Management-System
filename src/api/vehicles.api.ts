import axiosInstance from "@/api/axios";
import { postSyncExtract } from "@/api/documents.api";
import type {
  UpdateInspectionBody,
  UpdateInsuranceBody,
  CreateInspectionBody,
  CreateInsuranceBody,
  CreateVehicleBody,
  InspectionRecord,
  InsuranceRecord,
  VehicleDetail,
  VehicleImagesData,
  VehicleListParams,
  VehicleListResponse,
  VehicleLocation,
  VehicleProfile,
  VehicleStatus,
  VehicleStatusLogsResponse,
  VehicleUpsertBody,
} from "@/types/vehicle.types";

// Spec: docs/docs-be/vehicle_fe.md — query string snake_case, body camelCase

// axios mặc định nối mảng thành `exclude_ids[]=1` → BE cần chuỗi "1,2,3", tối đa 200 id
const MAX_EXCLUDE_IDS = 200;

export const getVehicles = (params?: VehicleListParams): Promise<VehicleListResponse> => {
  const { exclude_ids, ...rest } = params ?? {};
  return axiosInstance
    .get("/vehicles", {
      params: {
        ...rest,
        ...(exclude_ids?.length ? { exclude_ids: exclude_ids.slice(0, MAX_EXCLUDE_IDS).join(",") } : {}),
      },
    })
    .then((r) => r.data);
};

export const getVehicleById = (id: number): Promise<{ data: VehicleDetail }> =>
  axiosInstance.get(`/vehicles/${id}`).then((r) => r.data);

// Không phân biệt hoa thường — mã sai / đã sinh lại / xe đã xóa → 404 VEHICLE_NOT_FOUND
export const getVehicleByQr = (qrCode: string): Promise<{ data: VehicleDetail }> =>
  axiosInstance.get(`/vehicles/by-qr/${encodeURIComponent(qrCode)}`).then((r) => r.data);

export const createVehicle = (body: CreateVehicleBody): Promise<{ data: { id: number } }> =>
  axiosInstance.post("/vehicles", body).then((r) => r.data);

// PUT sửa từng phần — không gửi key = giữ nguyên; bỏ lat/lng = giữ vị trí cũ.
// serialNumber: BE trim + in hoa; "" → 400; trùng xe khác (kể cả xe đã xóa) → 400/409 SERIAL_NUMBER_ALREADY_EXISTS
export const updateVehicle = (id: number, body: Partial<VehicleUpsertBody> & { serialNumber?: string }) =>
  axiosInstance.put(`/vehicles/${id}`, body).then((r) => r.data);

// Đồng bộ từ file (AI): luôn so với file lý lịch ĐANG GẮN (không nhận documentId) → thay file trước rồi mới gọi
export const syncExtractVehicle = (id: number) => postSyncExtract(`/vehicles/${id}/sync/extract`);

export const deleteVehicle = (id: number) =>
  axiosInstance.delete(`/vehicles/${id}`).then((r) => r.data);

export const changeVehicleStatus = (
  id: number,
  // returnDate (yyyy-MM-dd): chỉ gửi được khi xe chuyển renting → at_yard. Không gửi = hôm nay
  body: { newStatus: VehicleStatus; reason?: string; returnDate?: string }
) => axiosInstance.patch(`/vehicles/${id}/status`, body).then((r) => r.data);

export const getVehicleStatusLogs = (
  id: number,
  params?: { page?: number; page_size?: number }
): Promise<VehicleStatusLogsResponse> =>
  axiosInstance
    .get(`/vehicles/${id}/status-logs`, { params })
    .then((r) => r.data);

// Quyền vehicles.status — staff dùng được
export const updateVehicleLocation = (
  id: number,
  body: { lat: number; lng: number }
): Promise<{ data: VehicleLocation }> =>
  axiosInstance.put(`/vehicles/${id}/location`, body).then((r) => r.data);

// Mã cũ hết hiệu lực ngay
export const regenerateVehicleQrCode = (id: number): Promise<{ data: { qrCode: string } }> =>
  axiosInstance.post(`/vehicles/${id}/qr-code/regenerate`).then((r) => r.data);

// --- Insurance ---
export const getVehicleInsurance = (id: number): Promise<{ data: InsuranceRecord[] }> =>
  axiosInstance.get(`/vehicles/${id}/insurance`).then((r) => r.data);

export const createVehicleInsurance = (id: number, body: CreateInsuranceBody) =>
  axiosInstance.post(`/vehicles/${id}/insurance`, body).then((r) => r.data);

// Sửa từng phần (200 không có data → GET lại). "" xóa insuranceNumber/provider; ngày chỉ đổi, không xóa.
// Hết hạn không sau ngày cấp (sau khi gộp dữ liệu đang lưu) → 400 VALIDATION_ERROR field expiryDate.
// documentId: file loại insurance (file tạm thì phải do chính người đó upload). Đổi expiryDate → BE tạo lại nhắc hết hạn
export const updateVehicleInsurance = (vehicleId: number, insId: number, body: UpdateInsuranceBody) =>
  axiosInstance.put(`/vehicles/${vehicleId}/insurance/${insId}`, body).then((r) => r.data);

export const deleteVehicleInsurance = (vehicleId: number, insId: number) =>
  axiosInstance.delete(`/vehicles/${vehicleId}/insurance/${insId}`).then((r) => r.data);

export const syncExtractInsurance = (vehicleId: number, insId: number, documentId?: number) =>
  postSyncExtract(`/vehicles/${vehicleId}/insurance/${insId}/sync/extract`, documentId);

// --- Inspection ---
export const getVehicleInspection = (id: number): Promise<{ data: InspectionRecord[] }> =>
  axiosInstance.get(`/vehicles/${id}/inspection`).then((r) => r.data);

export const createVehicleInspection = (id: number, body: CreateInspectionBody) =>
  axiosInstance.post(`/vehicles/${id}/inspection`, body).then((r) => r.data);

// Giống bảo hiểm: "" xóa inspectionNumber; ngày chỉ đổi; documentId là file loại inspection
export const updateVehicleInspection = (vehicleId: number, inspId: number, body: UpdateInspectionBody) =>
  axiosInstance.put(`/vehicles/${vehicleId}/inspection/${inspId}`, body).then((r) => r.data);

export const deleteVehicleInspection = (vehicleId: number, insId: number) =>
  axiosInstance.delete(`/vehicles/${vehicleId}/inspection/${insId}`).then((r) => r.data);

export const syncExtractInspection = (vehicleId: number, inspId: number, documentId?: number) =>
  postSyncExtract(`/vehicles/${vehicleId}/inspection/${inspId}/sync/extract`, documentId);

// --- Images ---
export const getVehicleImages = (id: number): Promise<{ data: VehicleImagesData }> =>
  axiosInstance.get(`/vehicles/${id}/images`).then((r) => r.data);

export const setPrimaryImage = (vehicleId: number, documentId: number) =>
  axiosInstance
    .put(`/vehicles/${vehicleId}/primary-image`, { documentId })
    .then((r) => r.data);

export const deleteDocument = (docId: number) =>
  axiosInstance.delete(`/documents/${docId}`).then((r) => r.data);

export const uploadDocuments = (formData: FormData) =>
  axiosInstance.post("/documents", formData).then((r) => r.data);

// --- Profile ---
// GET trả mảng 0 hoặc 1 phần tử
export const getVehicleProfile = (id: number): Promise<{ data: VehicleProfile[] }> =>
  axiosInstance.get(`/vehicles/${id}/profile`).then((r) => r.data);

export const upsertVehicleProfile = (id: number, file: File) => {
  const formData = new FormData();
  formData.append("file", file);
  return axiosInstance.put(`/vehicles/${id}/profile`, formData).then((r) => r.data);
};

export const deleteVehicleProfile = (id: number) =>
  axiosInstance.delete(`/vehicles/${id}/profile`).then((r) => r.data);
