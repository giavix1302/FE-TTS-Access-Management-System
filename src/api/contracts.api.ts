import axiosInstance from "@/api/axios";
import { postSyncExtract } from "@/api/documents.api";
import type { ApiResponse } from "@/types/common.types";
import type {
  AcceptanceRecord,
  AddContractVehicleInput,
  Addendum,
  ChangeContractStatusInput,
  ContractDetail,
  ContractListItem,
  ContractSummary,
  ContractSyncResult,
  ContractVehicle,
  CreateAcceptanceRecordInput,
  CreateAddendumInput,
  CreateContractInput,
  CreateIncidentInput,
  CreateInvoiceInput,
  CreateLineItemInput,
  CreatePartnerInvoiceInput,
  CreatePaymentRequestInput,
  Incident,
  Invoice,
  LineItem,
  PartnerInvoice,
  PaymentRequest,
  UpdateAddendumInput,
  UpdateContractInput,
  UpdateContractVehicleInput,
  UpdateIncidentInput,
  UpdateLineItemInput,
  UpdatePartnerInvoiceInput,
} from "@/types/contract.types";

interface ContractListResponse {
  success: boolean;
  data: ContractListItem[];
  meta: { total: number; page: number; pageSize: number; totalPages: number };
}

// List & detail
export const getContracts = (params?: Record<string, unknown>): Promise<ContractListResponse> =>
  axiosInstance.get("/contracts", { params }).then((r) => r.data);

export const getContractById = (id: string): Promise<ApiResponse<ContractDetail>> =>
  axiosInstance.get(`/contracts/${id}`).then((r) => r.data);

export const getContractSummary = (id: string): Promise<ApiResponse<ContractSummary>> =>
  axiosInstance.get(`/contracts/${id}/summary`).then((r) => r.data);

// CRUD contract
export const createContract = (body: CreateContractInput): Promise<ApiResponse<ContractDetail>> =>
  axiosInstance.post("/contracts", body).then((r) => r.data);

export const updateContract = (id: string, body: UpdateContractInput) =>
  axiosInstance.put(`/contracts/${id}`, body).then((r) => r.data);

// Đồng bộ từ file (AI) — chỉ so sánh, xem postSyncExtract. Quyền: HĐ / phụ lục contracts.update,
// BBNT / hóa đơn contracts.finance; cùng extract.use
export const syncExtractContract = (id: string, documentId?: string, signal?: AbortSignal) =>
  postSyncExtract<ContractSyncResult>(`/contracts/${id}/sync/extract`, documentId, signal);

export const syncExtractAddendum = (id: string, addId: string, documentId?: string, signal?: AbortSignal) =>
  postSyncExtract(`/contracts/${id}/addendums/${addId}/sync/extract`, documentId, signal);

export const syncExtractAcceptanceRecord = (id: string, recId: string, documentId?: string, signal?: AbortSignal) =>
  postSyncExtract(`/contracts/${id}/acceptance-records/${recId}/sync/extract`, documentId, signal);

export const syncExtractInvoice = (id: string, invId: string, documentId?: string, signal?: AbortSignal) =>
  postSyncExtract(`/contracts/${id}/invoices/${invId}/sync/extract`, documentId, signal);

// 204; còn xe đã xuất mà chưa trả → 409 VEHICLES_STILL_RENTING, HĐ giữ nguyên
export const changeContractStatus = (id: string, body: ChangeContractStatusInput): Promise<void> =>
  axiosInstance.patch(`/contracts/${id}/status`, body).then(() => undefined);

// Line items
export const getLineItems = (contractId: string): Promise<ApiResponse<LineItem[]>> =>
  axiosInstance.get(`/contracts/${contractId}/line-items`).then((r) => r.data);

export const createLineItem = (contractId: string, body: CreateLineItemInput): Promise<ApiResponse<LineItem>> =>
  axiosInstance.post(`/contracts/${contractId}/line-items`, body).then((r) => r.data);

export const updateLineItem = (contractId: string, itemId: string, body: UpdateLineItemInput) =>
  axiosInstance.put(`/contracts/${contractId}/line-items/${itemId}`, body).then((r) => r.data);

export const deleteLineItem = (contractId: string, itemId: string) =>
  axiosInstance.delete(`/contracts/${contractId}/line-items/${itemId}`).then((r) => r.data);

// Contract vehicles
export const getContractVehicles = (contractId: string): Promise<ApiResponse<ContractVehicle[]>> =>
  axiosInstance.get(`/contracts/${contractId}/vehicles`).then((r) => r.data);

export const addContractVehicle = (contractId: string, body: AddContractVehicleInput) =>
  axiosInstance.post(`/contracts/${contractId}/vehicles`, body).then((r) => r.data);

export const updateContractVehicle = (contractId: string, cvId: string, body: UpdateContractVehicleInput) =>
  axiosInstance.put(`/contracts/${contractId}/vehicles/${cvId}`, body).then((r) => r.data);

export const removeContractVehicle = (contractId: string, cvId: string) =>
  axiosInstance.delete(`/contracts/${contractId}/vehicles/${cvId}`).then((r) => r.data);

// Addendums
export const getAddendums = (contractId: string): Promise<ApiResponse<Addendum[]>> =>
  axiosInstance.get(`/contracts/${contractId}/addendums`).then((r) => r.data);

export const getAddendum = (contractId: string, addId: string): Promise<ApiResponse<Addendum>> =>
  axiosInstance.get(`/contracts/${contractId}/addendums/${addId}`).then((r) => r.data);

// Kèm lineItems[] (+ vehicles[] từng dòng) → lưu 1 lượt, lỗi 1 dòng thì không tạo gì. Response không có danh sách xe
export const createAddendum = (contractId: string, body: CreateAddendumInput): Promise<ApiResponse<Addendum>> =>
  axiosInstance.post(`/contracts/${contractId}/addendums`, body).then((r) => r.data);

export const updateAddendum = (contractId: string, addId: string, body: UpdateAddendumInput) =>
  axiosInstance.put(`/contracts/${contractId}/addendums/${addId}`, body).then((r) => r.data);

export const deleteAddendum = (contractId: string, addId: string) =>
  axiosInstance.delete(`/contracts/${contractId}/addendums/${addId}`).then((r) => r.data);

// Acceptance records
export const getAcceptanceRecords = (contractId: string): Promise<ApiResponse<AcceptanceRecord[]>> =>
  axiosInstance.get(`/contracts/${contractId}/acceptance-records`).then((r) => r.data);

export const createAcceptanceRecord = (contractId: string, body: CreateAcceptanceRecordInput) =>
  axiosInstance.post(`/contracts/${contractId}/acceptance-records`, body).then((r) => r.data);

export const updateAcceptanceRecord = (contractId: string, recId: string, body: Partial<CreateAcceptanceRecordInput>) =>
  axiosInstance.put(`/contracts/${contractId}/acceptance-records/${recId}`, body).then((r) => r.data);

export const deleteAcceptanceRecord = (contractId: string, recId: string) =>
  axiosInstance.delete(`/contracts/${contractId}/acceptance-records/${recId}`).then((r) => r.data);

// Invoices
export const getInvoices = (contractId: string): Promise<ApiResponse<Invoice[]>> =>
  axiosInstance.get(`/contracts/${contractId}/invoices`).then((r) => r.data);

export const createInvoice = (contractId: string, body: CreateInvoiceInput) =>
  axiosInstance.post(`/contracts/${contractId}/invoices`, body).then((r) => r.data);

export const updateInvoice = (contractId: string, invId: string, body: Partial<CreateInvoiceInput>) =>
  axiosInstance.put(`/contracts/${contractId}/invoices/${invId}`, body).then((r) => r.data);

export const deleteInvoice = (contractId: string, invId: string) =>
  axiosInstance.delete(`/contracts/${contractId}/invoices/${invId}`).then((r) => r.data);

// Đề nghị thanh toán — mọi loại HĐ
export const getPaymentRequests = (contractId: string): Promise<ApiResponse<PaymentRequest[]>> =>
  axiosInstance.get(`/contracts/${contractId}/payment-requests`).then((r) => r.data);

export const createPaymentRequest = (
  contractId: string,
  body: CreatePaymentRequestInput,
): Promise<ApiResponse<PaymentRequest>> =>
  axiosInstance.post(`/contracts/${contractId}/payment-requests`, body).then((r) => r.data);

export const updatePaymentRequest = (contractId: string, prId: string, body: Partial<CreatePaymentRequestInput>) =>
  axiosInstance.put(`/contracts/${contractId}/payment-requests/${prId}`, body).then((r) => r.data);

export const deletePaymentRequest = (contractId: string, prId: string): Promise<void> =>
  axiosInstance.delete(`/contracts/${contractId}/payment-requests/${prId}`).then(() => undefined);

export const syncExtractPaymentRequest = (id: string, prId: string, documentId?: string, signal?: AbortSignal) =>
  postSyncExtract(`/contracts/${id}/payment-requests/${prId}/sync/extract`, documentId, signal);

// Hóa đơn đối tác — ghi qua HĐ nguyên tắc. Riêng GET dùng được với mọi HĐ của khách: hóa đơn đang gắn với HĐ đó (chỉ xem)
export const getPartnerInvoices = (contractId: string): Promise<ApiResponse<PartnerInvoice[]>> =>
  axiosInstance.get(`/contracts/${contractId}/partner-invoices`).then((r) => r.data);

export const createPartnerInvoice = (
  contractId: string,
  body: CreatePartnerInvoiceInput,
): Promise<ApiResponse<PartnerInvoice>> =>
  axiosInstance.post(`/contracts/${contractId}/partner-invoices`, body).then((r) => r.data);

export const updatePartnerInvoice = (contractId: string, piId: string, body: UpdatePartnerInvoiceInput) =>
  axiosInstance.put(`/contracts/${contractId}/partner-invoices/${piId}`, body).then((r) => r.data);

export const deletePartnerInvoice = (contractId: string, piId: string): Promise<void> =>
  axiosInstance.delete(`/contracts/${contractId}/partner-invoices/${piId}`).then(() => undefined);

export const syncExtractPartnerInvoice = (id: string, piId: string, documentId?: string, signal?: AbortSignal) =>
  postSyncExtract(`/contracts/${id}/partner-invoices/${piId}/sync/extract`, documentId, signal);

// Incidents
export const getIncidents = (contractId: string): Promise<ApiResponse<Incident[]>> =>
  axiosInstance.get(`/contracts/${contractId}/incidents`).then((r) => r.data);

export const createIncident = (contractId: string, body: CreateIncidentInput) =>
  axiosInstance.post(`/contracts/${contractId}/incidents`, body).then((r) => r.data);

export const updateIncident = (contractId: string, incId: string, body: UpdateIncidentInput) =>
  axiosInstance.put(`/contracts/${contractId}/incidents/${incId}`, body).then((r) => r.data);
