import axiosInstance from "@/api/axios";
import { postSyncExtract } from "@/api/documents.api";
import { parseContentDispositionFileName, parseDocumentBundleStatus } from "@/utils/documentBundle";
import type {
  ChangeVehicleStatusBody,
  UpdateInspectionBody,
  UpdateInsuranceBody,
  CreateInspectionBody,
  CreateInsuranceBody,
  CreateVehicleBody,
  InspectionRecord,
  InsuranceRecord,
  VehicleDetail,
  VehicleDocumentBundle,
  VehicleImagesData,
  VehicleListParams,
  VehicleListResponse,
  VehicleLocation,
  VehicleDocumentRef,
  VehicleProfile,
  VehicleStatusLogsResponse,
  VehicleUpsertBody,
} from "@/types/vehicle.types";

// Spec: docs/docs-be/vehicle_fe.md — query string snake_case, body camelCase

// axios mặc định nối mảng thành `exclude_ids[]=…` → BE cần chuỗi uuid cách nhau dấu phẩy "a,b,c", tối đa 200 id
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

export const getVehicleById = (id: string): Promise<{ data: VehicleDetail }> =>
  axiosInstance.get(`/vehicles/${id}`).then((r) => r.data);

// Không phân biệt hoa thường — mã sai / đã sinh lại / xe đã xóa → 404 VEHICLE_NOT_FOUND
export const getVehicleByQr = (qrCode: string): Promise<{ data: VehicleDetail }> =>
  axiosInstance.get(`/vehicles/by-qr/${encodeURIComponent(qrCode)}`).then((r) => r.data);

export const createVehicle = (body: CreateVehicleBody): Promise<{ data: { id: string } }> =>
  axiosInstance.post("/vehicles", body).then((r) => r.data);

// PUT sửa từng phần — không gửi key = giữ nguyên; bỏ lat/lng = giữ vị trí cũ.
// serialNumber: BE trim + in hoa; "" → 400; trùng xe khác (kể cả xe đã xóa) → 400/409 SERIAL_NUMBER_ALREADY_EXISTS
export const updateVehicle = (id: string, body: Partial<VehicleUpsertBody> & { serialNumber?: string }) =>
  axiosInstance.put(`/vehicles/${id}`, body).then((r) => r.data);

// Đồng bộ từ file (AI): luôn so với file lý lịch ĐANG GẮN (không nhận documentId) → thay file trước rồi mới gọi
export const syncExtractVehicle = (id: string, signal?: AbortSignal) =>
  postSyncExtract(`/vehicles/${id}/sync/extract`, undefined, signal);

export const deleteVehicle = (id: string) =>
  axiosInstance.delete(`/vehicles/${id}`).then((r) => r.data);

// returnDate (yyyy-MM-dd): chỉ gửi được khi xe chuyển renting → at_yard. Không gửi = hôm nay.
// lat/lng: BE lưu vào lịch sử VÀ ghi đè vị trí hiện tại của xe. documentIds: id từ uploadMovementPhotos (≤5),
// ảnh phải của đúng xe này, do chính người bấm upload, chưa gắn lần nào; sai → 400 DOCUMENT_NOT_FOUND field documentIds[i]
export const changeVehicleStatus = (id: string, body: ChangeVehicleStatusBody) =>
  axiosInstance.patch(`/vehicles/${id}/status`, body).then((r) => r.data);

// Ảnh minh chứng đổi trạng thái — endpoint riêng, chỉ cần vehicles.status (staff không có documents.upload).
// Chỉ JPEG/PNG (BE xét byte thật), ≤5 file/lần. Ảnh tạm: không gắn vào lần đổi trạng thái nào thì BE tự xóa sau 3 giờ,
// nên bỏ ảnh khỏi form không cần gọi DELETE (staff cũng không có documents.delete)
export const uploadMovementPhotos = (id: string, files: File[]): Promise<VehicleDocumentRef[]> => {
  const fd = new FormData();
  files.forEach((f) => fd.append("files[]", f));
  // Ảnh điện thoại 5–20MB qua 4G ngoài công trường dễ quá 30s mặc định
  return axiosInstance.post(`/vehicles/${id}/movement-photos`, fd, { timeout: 120000 }).then((r) => r.data.data);
};

export const getVehicleStatusLogs = (
  id: string,
  params?: { page?: number; page_size?: number }
): Promise<VehicleStatusLogsResponse> =>
  axiosInstance
    .get(`/vehicles/${id}/status-logs`, { params })
    .then((r) => r.data);

// Quyền vehicles.status — staff dùng được
export const updateVehicleLocation = (
  id: string,
  body: { lat: number; lng: number }
): Promise<{ data: VehicleLocation }> =>
  axiosInstance.put(`/vehicles/${id}/location`, body).then((r) => r.data);

// Mã cũ hết hiệu lực ngay
export const regenerateVehicleQrCode = (id: string): Promise<{ data: { qrCode: string } }> =>
  axiosInstance.post(`/vehicles/${id}/qr-code/regenerate`).then((r) => r.data);

// --- Insurance ---
export const getVehicleInsurance = (id: string): Promise<{ data: InsuranceRecord[] }> =>
  axiosInstance.get(`/vehicles/${id}/insurance`).then((r) => r.data);

export const createVehicleInsurance = (id: string, body: CreateInsuranceBody) =>
  axiosInstance.post(`/vehicles/${id}/insurance`, body).then((r) => r.data);

// Sửa từng phần (200 không có data → GET lại). "" xóa insuranceNumber/provider; ngày chỉ đổi, không xóa.
// Hết hạn không sau ngày cấp (sau khi gộp dữ liệu đang lưu) → 400 VALIDATION_ERROR field expiryDate.
// documentId: file loại insurance (file tạm thì phải do chính người đó upload). Đổi expiryDate → BE tạo lại nhắc hết hạn
export const updateVehicleInsurance = (vehicleId: string, insId: string, body: UpdateInsuranceBody) =>
  axiosInstance.put(`/vehicles/${vehicleId}/insurance/${insId}`, body).then((r) => r.data);

export const deleteVehicleInsurance = (vehicleId: string, insId: string) =>
  axiosInstance.delete(`/vehicles/${vehicleId}/insurance/${insId}`).then((r) => r.data);

export const syncExtractInsurance = (vehicleId: string, insId: string, documentId?: string, signal?: AbortSignal) =>
  postSyncExtract(`/vehicles/${vehicleId}/insurance/${insId}/sync/extract`, documentId, signal);

// --- Inspection ---
export const getVehicleInspection = (id: string): Promise<{ data: InspectionRecord[] }> =>
  axiosInstance.get(`/vehicles/${id}/inspection`).then((r) => r.data);

export const createVehicleInspection = (id: string, body: CreateInspectionBody) =>
  axiosInstance.post(`/vehicles/${id}/inspection`, body).then((r) => r.data);

// Giống bảo hiểm: "" xóa inspectionNumber; ngày chỉ đổi; documentId là file loại inspection
export const updateVehicleInspection = (vehicleId: string, inspId: string, body: UpdateInspectionBody) =>
  axiosInstance.put(`/vehicles/${vehicleId}/inspection/${inspId}`, body).then((r) => r.data);

export const deleteVehicleInspection = (vehicleId: string, insId: string) =>
  axiosInstance.delete(`/vehicles/${vehicleId}/inspection/${insId}`).then((r) => r.data);

export const syncExtractInspection = (vehicleId: string, inspId: string, documentId?: string, signal?: AbortSignal) =>
  postSyncExtract(`/vehicles/${vehicleId}/inspection/${inspId}/sync/extract`, documentId, signal);

// --- Images ---
export const getVehicleImages = (id: string): Promise<{ data: VehicleImagesData }> =>
  axiosInstance.get(`/vehicles/${id}/images`).then((r) => r.data);

export const setPrimaryImage = (vehicleId: string, documentId: string) =>
  axiosInstance
    .put(`/vehicles/${vehicleId}/primary-image`, { documentId })
    .then((r) => r.data);

export const deleteDocument = (docId: string) =>
  axiosInstance.delete(`/documents/${docId}`).then((r) => r.data);

export const uploadDocuments = (formData: FormData) =>
  axiosInstance.post("/documents", formData).then((r) => r.data);

// --- Gộp giấy tờ (kiểm định → bảo hiểm → lý lịch) thành 1 PDF, quyền vehicles.view ---
// Trả thẳng file nên gọi dạng blob; body lỗi cũng là blob → đổi lại thành JSON để getApiError() đọc được
export const getVehicleDocumentBundle = async (
  id: string,
  signal?: AbortSignal
): Promise<VehicleDocumentBundle> => {
  try {
    const res = await axiosInstance.get<Blob>(`/vehicles/${id}/document-bundle`, {
      responseType: "blob",
      // BE tự dừng sau 30s ghép (503 VEHICLE_BUNDLE_TIMEOUT) nhưng có thể phải xếp hàng trước đó → chờ lâu hơn BE
      timeout: 120000,
      signal,
    });
    return {
      blob: res.data,
      fileName: parseContentDispositionFileName(res.headers["content-disposition"]),
      status: parseDocumentBundleStatus(res.headers["x-document-bundle"]),
    };
  } catch (err) {
    const response = (err as { response?: { data?: unknown } }).response;
    if (response?.data instanceof Blob) {
      try {
        response.data = JSON.parse(await response.data.text());
      } catch {
        // Lỗi không theo envelope (vd. trang lỗi của proxy) → giữ nguyên
      }
    }
    throw err;
  }
};

// --- Profile ---
// GET trả mảng 0 hoặc 1 phần tử
export const getVehicleProfile = (id: string): Promise<{ data: VehicleProfile[] }> =>
  axiosInstance.get(`/vehicles/${id}/profile`).then((r) => r.data);

export const upsertVehicleProfile = (id: string, file: File) => {
  const formData = new FormData();
  formData.append("file", file);
  return axiosInstance.put(`/vehicles/${id}/profile`, formData).then((r) => r.data);
};

export const deleteVehicleProfile = (id: string) =>
  axiosInstance.delete(`/vehicles/${id}/profile`).then((r) => r.data);
