import axiosInstance from "@/api/axios";
import type { ApiResponse } from "@/types/common.types";
import type {
  QuotationCustomerType,
  QuotationDocument,
  QuotationTemplate,
  QuotationTemplateInput,
  TemplateVariableCatalog,
} from "@/types/quotation.types";

// Mẫu báo giá — spec docs/bao_gia_fe.md §4.1
// Multipart key là `name` / `description` / `file` (KHÔNG phải `files[]` như /documents)

function toFormData(input: QuotationTemplateInput): FormData {
  const form = new FormData();
  if (input.name !== undefined) form.append("name", input.name);
  if (input.description !== undefined) form.append("description", input.description);
  if (input.file) form.append("file", input.file);
  return form;
}

export const getTemplateVariables = (): Promise<ApiResponse<TemplateVariableCatalog>> =>
  axiosInstance.get("/quotation-templates/variables").then((r) => r.data);

// Mảng mẫu chưa xóa, không phân trang. Cần manage / quotations.create / quotations.update
export const getQuotationTemplates = (): Promise<ApiResponse<QuotationTemplate[]>> =>
  axiosInstance.get("/quotation-templates").then((r) => r.data);

export const getQuotationTemplate = (id: number): Promise<ApiResponse<QuotationTemplate>> =>
  axiosInstance.get(`/quotation-templates/${id}`).then((r) => r.data);

// 201. File sai → 400 TEMPLATE_INVALID với nhiều details[] cùng field "file"
export const createQuotationTemplate = (
  input: QuotationTemplateInput,
): Promise<ApiResponse<QuotationTemplate>> =>
  axiosInstance.post("/quotation-templates", toFormData(input)).then((r) => r.data);

// Chỉ gửi field đã đổi. Thay file không đổi các file báo giá đã sinh
export const updateQuotationTemplate = (
  id: number,
  input: QuotationTemplateInput,
): Promise<ApiResponse<QuotationTemplate>> =>
  axiosInstance.put(`/quotation-templates/${id}`, toFormData(input)).then((r) => r.data);

// Xóa mềm, 204
export const deleteQuotationTemplate = (id: number): Promise<void> =>
  axiosInstance.delete(`/quotation-templates/${id}`).then(() => undefined);

// File xem thử với dữ liệu mẫu (file tạm, BE tự dọn) — sinh file mất vài giây
export const previewQuotationTemplate = (
  id: number,
  customerType: QuotationCustomerType,
): Promise<QuotationDocument> =>
  axiosInstance
    .post(`/quotation-templates/${id}/preview`, { customerType }, { timeout: 60000 })
    .then((r) => r.data.data);
