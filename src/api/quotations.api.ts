import axios from "axios";
import axiosInstance, { API_BASE_URL } from "@/api/axios";
import type { ApiResponse } from "@/types/common.types";
import type {
  CreateQuotationInput,
  GetQuotationsParams,
  PublicQuotation,
  QuotationDetail,
  QuotationListItem,
  QuotationShareLink,
  UpdateQuotationInput,
} from "@/types/quotation.types";

// Bảng báo giá — spec docs/bao_gia_fe.md §4.2. Query string snake_case, body/response camelCase

export interface QuotationListResponse {
  success: boolean;
  data: QuotationListItem[];
  meta: { total: number; page: number; pageSize: number; totalPages: number };
}

// Tạo / sinh lại file đều render Word ở BE → cho thêm thời gian
const GENERATE_TIMEOUT = 60000;

export const getQuotations = (params?: GetQuotationsParams): Promise<QuotationListResponse> =>
  axiosInstance.get("/quotations", { params }).then((r) => r.data);

export const getQuotationById = (id: number): Promise<ApiResponse<QuotationDetail>> =>
  axiosInstance.get(`/quotations/${id}`).then((r) => r.data);

// 201 — tạo + sinh file trong 1 lượt; sinh file lỗi → BE rollback, báo giá KHÔNG được tạo
export const createQuotation = (body: CreateQuotationInput): Promise<ApiResponse<QuotationDetail>> =>
  axiosInstance.post("/quotations", body, { timeout: GENERATE_TIMEOUT }).then((r) => r.data);

// Không sinh lại file → sau khi sửa fileOutdated = true
export const updateQuotation = (
  id: number,
  body: UpdateQuotationInput,
): Promise<ApiResponse<QuotationDetail>> =>
  axiosInstance.put(`/quotations/${id}`, body).then((r) => r.data);

// Sinh lại file với dữ liệu mới nhất của KH / công ty / ngân hàng
export const generateQuotationFile = (
  id: number,
  templateId?: number,
): Promise<ApiResponse<QuotationDetail>> =>
  axiosInstance
    .post(`/quotations/${id}/generate`, templateId ? { templateId } : {}, { timeout: GENERATE_TIMEOUT })
    .then((r) => r.data);

// Xóa mềm, 204 — link công khai chết theo
export const deleteQuotation = (id: number): Promise<void> =>
  axiosInstance.delete(`/quotations/${id}`).then(() => undefined);

// Tạo link mới (link cũ ngừng hoạt động). Chưa có file → 400 QUOTATION_FILE_NOT_GENERATED
export const createQuotationShareLink = (
  id: number,
  expiresInDays: number,
): Promise<QuotationShareLink> =>
  axiosInstance.post(`/quotations/${id}/share-link`, { expiresInDays }).then((r) => r.data.data);

// 204
export const revokeQuotationShareLink = (id: number): Promise<void> =>
  axiosInstance.delete(`/quotations/${id}/share-link`).then(() => undefined);

/** URL trang công khai gửi cho khách — FE tự ghép */
export const buildQuotationShareUrl = (token: string): string =>
  `${window.location.origin}/share/quotations/${token}`;

// ─── Công khai — KHÔNG dùng axiosInstance ─────────────────────────────────────
// Interceptor 401 của axiosInstance sẽ refresh rồi đá khách về /login; khách không có cookie / token
const publicAxios = axios.create({ baseURL: API_BASE_URL, timeout: 30000 });

// Token sai / hết hạn / đã thu hồi / báo giá đã xóa → 404 SHARE_LINK_INVALID
export const getPublicQuotation = (token: string): Promise<PublicQuotation> =>
  publicAxios.get(`/public/quotations/${encodeURIComponent(token)}`).then((r) => r.data.data);

/** Link tải file trực tiếp (BE trả Content-Disposition: attachment) */
export const getPublicQuotationFileUrl = (token: string): string =>
  `${API_BASE_URL}/public/quotations/${encodeURIComponent(token)}/file`;
