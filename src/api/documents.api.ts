import axiosInstance from "@/api/axios";
import { withMimeType } from "@/utils/fileValidation";
import type {
  ContractDocument,
  ExtractDocumentType,
  ExtractResponse,
} from "@/types/contract.types";
import type { RecordSyncResult } from "@/types/sync.types";

export interface DocumentUrlDto {
  id: string;
  docType: string;
  fileName: string;
  sasUrl: string;
  sasExpiresAt: string;
  mimeType: string;
  fileSizeKb: number;
  note?: string | null;
  vehicleId?: string | null;
  uploadedAt: string;
  uploadedBy?: { id: string; fullName: string } | null;
}

export const getDocumentUrl = (documentId: string): Promise<DocumentUrlDto> =>
  axiosInstance.get(`/documents/${documentId}/url`).then((r) => r.data.data);

export interface UploadDocumentPayload {
  file: File;
  doc_type: "contract" | "addendum" | "acceptance" | "invoice" | "payment_request" | "partner_invoice" | "partner_vehicle_profile" | "insurance" | "inspection" | "vehicle_image" | "vehicle_profile" | "logo" | "other";
  note?: string;
  /** true = upload ngay lúc chọn file trong dialog (chưa lưu record chính) — dọn tự động sau 3h nếu không được promote */
  is_temp?: boolean;
}

export const uploadDocument = ({ file, doc_type, note, is_temp }: UploadDocumentPayload): Promise<ContractDocument> => {
  const form = new FormData();
  form.append("files", withMimeType(file));
  form.append("doc_type", doc_type);
  if (note) form.append("note", note);
  if (is_temp) form.append("is_temp", "true");
  return axiosInstance
    .post("/documents", form, { headers: { "Content-Type": "multipart/form-data" } })
    .then((r) => r.data.data[0]);
};

// Lâu hơn BE (chờ tới lượt tối đa 30 giây + đọc tối đa 10 phút) để luôn nhận được mã lỗi của BE (EXTRACT_BUSY,
// EXTRACT_TIMEOUT). Người dùng đóng form thì hủy qua `signal`, BE dừng đọc
const EXTRACT_TIMEOUT_MS = 11 * 60 * 1000;

// `vehicleId` chỉ gửi với docType "inspection" (loại khác → 400) và cần `vehicles.update`: response có thêm
// `vehicleFill` = đề xuất bổ sung thông số xe đang trống, đọc từ file kiểm định
export const extractDocument = <TFields>(
  documentId: string,
  docType: ExtractDocumentType,
  options?: { vehicleId?: string; signal?: AbortSignal },
): Promise<ExtractResponse<TFields>> =>
  axiosInstance
    .post(
      `/documents/${documentId}/extract`,
      {
        docType,
        ...(docType === "inspection" && options?.vehicleId ? { vehicleId: options.vehicleId } : {}),
      },
      { timeout: EXTRACT_TIMEOUT_MS, signal: options?.signal },
    )
    .then((r) => r.data);

// Đồng bộ dữ liệu từ file (AI): mọi route `…/sync/extract` cùng dạng request/response. Chỉ so sánh, không sửa gì.
// Không truyền documentId = so với file đang gắn vào bản ghi. Giới hạn 10 lần/phút/user, chung với mọi route …/extract
export const postSyncExtract = <T = RecordSyncResult>(
  url: string,
  documentId?: string,
  signal?: AbortSignal,
): Promise<T> =>
  axiosInstance
    .post(url, documentId ? { documentId } : {}, { timeout: EXTRACT_TIMEOUT_MS, signal })
    .then((r) => r.data.data);

