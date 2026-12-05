import axiosInstance from "@/api/axios";
import type {
  ContractDocument,
  ExtractDocumentType,
  ExtractResponse,
} from "@/types/contract.types";
import type { RecordSyncResult } from "@/types/sync.types";

export interface DocumentUrlDto {
  id: number;
  docType: string;
  fileName: string;
  sasUrl: string;
  sasExpiresAt: string;
  mimeType: string;
  fileSizeKb: number;
  note?: string | null;
  vehicleId?: number | null;
  uploadedAt: string;
  uploadedBy?: { id: number; fullName: string } | null;
}

export const getDocumentUrl = (documentId: number): Promise<DocumentUrlDto> =>
  axiosInstance.get(`/documents/${documentId}/url`).then((r) => r.data.data);

export interface UploadDocumentPayload {
  file: File;
  doc_type: "contract" | "addendum" | "acceptance" | "invoice" | "insurance" | "inspection" | "vehicle_image" | "vehicle_profile" | "logo" | "other";
  note?: string;
  /** true = upload ngay lúc chọn file trong dialog (chưa lưu record chính) — dọn tự động sau 3h nếu không được promote */
  is_temp?: boolean;
}

export const uploadDocument = ({ file, doc_type, note, is_temp }: UploadDocumentPayload): Promise<ContractDocument> => {
  const form = new FormData();
  form.append("files", file);
  form.append("doc_type", doc_type);
  if (note) form.append("note", note);
  if (is_temp) form.append("is_temp", "true");
  return axiosInstance
    .post("/documents", form, { headers: { "Content-Type": "multipart/form-data" } })
    .then((r) => r.data.data[0]);
};

export const extractDocument = <TFields>(
  documentId: number,
  docType: ExtractDocumentType,
): Promise<ExtractResponse<TFields>> =>
  axiosInstance
    .post(`/documents/${documentId}/extract`, { docType })
    .then((r) => r.data);

// Đồng bộ dữ liệu từ file (AI): mọi route `…/sync/extract` cùng dạng request/response. Chỉ so sánh, không sửa gì.
// Không truyền documentId = so với file đang gắn vào bản ghi. Chờ AI vài giây → vài chục giây nên nới timeout
// (BE tự trả 504 EXTRACT_TIMEOUT). Giới hạn 10 lần/phút/user, chung với mọi route …/extract
export const postSyncExtract = <T = RecordSyncResult>(url: string, documentId?: number): Promise<T> =>
  axiosInstance
    .post(url, documentId ? { documentId } : {}, { timeout: 120000 })
    .then((r) => r.data.data);

