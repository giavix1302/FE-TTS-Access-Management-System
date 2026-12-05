// Bảng báo giá + Mẫu báo giá — spec: docs/bao_gia_fe.md (BE: awpms/docs/docs-final/bao_gia_be.md)
// BE bỏ key khi giá trị null → field có thể vắng đều khai báo optional
import type { ContractDocument } from "@/types/contract.types";

/** DocumentDto của BE (dùng chung với file HĐ) — có `sasUrl` hết hạn theo `sasExpiresAt` */
export type QuotationDocument = ContractDocument;

export type QuotationCustomerType = "business" | "individual";

// ─── Mẫu báo giá ──────────────────────────────────────────────────────────────
export interface QuotationTemplate {
  id: number;
  name: string;
  description?: string;
  /** Biến quét được trong file (đã bỏ trùng, sắp xếp) — chỉ để hiển thị */
  placeholders: string[];
  /** File .docx gốc — chỉ có khi người xem có quyền quotation_templates.manage */
  document?: QuotationDocument;
  createdAt: string;
  updatedAt: string;
  createdBy?: { id: number; fullName: string };
}

export interface TemplateVariable {
  /** "kh.ten", "dong_xe.don_gia" */
  name: string;
  /** "Báo giá" | "Khách hàng" | "Công ty" | "Ngân hàng" | "Dòng dịch vụ" */
  group: string;
  description: string;
  example?: string;
}

export interface TemplateVariableCatalog {
  variables: TemplateVariable[];
  /** dong, dong_xe, dong_khac — tiền tố hàng khuôn (spec FE chưa ghi, BE có trả) */
  rowPrefixes?: { prefix: string; description: string }[];
  /** Trường của 1 dòng (stt, dich_vu, ghi_chu, don_vi…) — dùng chung cho MỌI tiền tố, `name` không có tiền tố */
  rowFields?: TemplateVariable[];
  /** 2so, hoa, thuong */
  filters: { name: string; description: string; example: string }[];
  /** doanh_nghiep, ca_nhan */
  blocks: { name: string; description: string }[];
}

/** Multipart — chỉ gửi field có giá trị (PUT: chỉ field đã đổi) */
export interface QuotationTemplateInput {
  name?: string;
  description?: string;
  file?: File;
}

// ─── Báo giá ──────────────────────────────────────────────────────────────────
export interface QuotationCustomerBrief {
  id: number;
  customerType: QuotationCustomerType;
  displayName: string;
}

export interface QuotationLineItem {
  id: number;
  /** Tên dịch vụ LIVE theo danh mục (như dòng HĐ) */
  service: { id: number; name: string; allowVehicle: boolean; allowDuration: boolean };
  unit: string;
  unitPrice: number;
  quantity: number;
  duration?: number;
  lineTotal: number;
  sortOrder: number;
  note?: string;
}

export interface QuotationListItem {
  id: number;
  quotationNumber: string;
  /** "yyyy-MM-dd" (DateOnly — KHÔNG có giờ) → formatDate() trực tiếp, không qua new Date() */
  quotationDate: string;
  customer: QuotationCustomerBrief;
  siteAddress: string;
  totalAmount: number;
  hasFile: boolean;
  /** Đã sửa sau lần sinh file gần nhất */
  fileOutdated: boolean;
  createdAt: string;
}

export interface QuotationShareLink {
  token: string;
  expiresAt: string;
}

export interface QuotationDetail extends Omit<QuotationListItem, "hasFile"> {
  vatRate: number;
  subtotal: number;
  taxAmount: number;
  lineItems: QuotationLineItem[];
  template?: { id: number; name: string; isDeleted: boolean };
  /** Không có = chưa sinh được file */
  document?: QuotationDocument;
  fileGeneratedAt?: string;
  /** Chỉ có khi link còn hạn */
  shareLink?: QuotationShareLink;
  updatedAt: string;
  createdBy?: { id: number; fullName: string };
}

export interface QuotationLineInput {
  /** Chỉ khi PUT, dòng đã có */
  id?: number;
  serviceId: number;
  unit?: string;
  unitPrice: number;
  quantity: number;
  duration?: number;
  sortOrder?: number;
  note?: string;
}

export interface CreateQuotationInput {
  templateId: number;
  customerId: number;
  siteAddress: string;
  /** ≥ 1 dòng */
  lineItems: QuotationLineInput[];
}

/** PUT gửi TOÀN BỘ lineItems: có id = sửa, không id = thêm, dòng bị bỏ = xóa */
export type UpdateQuotationInput = Omit<CreateQuotationInput, "templateId">;

export interface GetQuotationsParams {
  search?: string;
  customer_id?: number;
  from_date?: string;
  to_date?: string;
  page?: number;
  page_size?: number;
}

// ─── Trang công khai ──────────────────────────────────────────────────────────
export interface PublicQuotation {
  quotationNumber: string;
  quotationDate: string;
  companyName: string;
  customerName: string;
  fileName: string;
  fileSizeKb: number;
  expiresAt: string;
}
