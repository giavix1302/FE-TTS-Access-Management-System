import type { VehicleStatus } from '@/types/vehicle.types'
import type { RecordSyncResult, SyncLine, SyncTotals, VehicleFill } from '@/types/sync.types'

export type ContractStatus = 'not_started' | 'active' | 'completed' | 'cancelled'
// breakdown: chỉ còn ở dữ liệu cũ (BE sẽ đổi sang repair_onsite bằng SQL) → giữ để hiển thị, không tạo mới được
export type IncidentType = 'breakdown' | 'replacement' | 'repair_onsite'
export type CreatableIncidentType = Exclude<IncidentType, 'breakdown'>
export type ChargedTo = 'customer' | 'company'

export interface CreateContractInput {
  customerId: string
  startDate: string
  siteAddress: string
  contractNumber?: string
  /** ≥ 0, không gửi = 0. Chỉ để hiển thị, không ảnh hưởng công nợ */
  depositAmount?: number
  documentId?: string
  lineItems?: CreateContractLineItemInput[]
}

export interface CreateContractLineItemInput {
  serviceId: string
  unitPrice: number
  quantity: number
  unit?: string
  duration?: number
  sortOrder?: number
  note?: string
  vehicles?: CreateContractVehicleInput[]
}

// Không có deployDate: BE tự ghi khi xe chuyển sang renting (gửi có giá trị → 400)
export interface CreateContractVehicleInput {
  vehicleId: string
  workDays?: number
  note?: string
}

export interface UpdateContractInput {
  contractNumber?: string
  startDate?: string
  siteAddress?: string
  /** Không gửi = không đổi */
  depositAmount?: number
  documentId?: string
}

export interface ChangeContractStatusInput {
  status: ContractStatus
  reason?: string
  reopenReason?: string
}

export interface CreateLineItemInput {
  serviceId: string
  unitPrice: number
  quantity: number
  unit?: string
  duration?: number
  sortOrder?: number
  /** Có = dòng thuộc phụ lục này (phụ lục không thuộc HĐ → 404 ADDENDUM_NOT_FOUND) */
  addendumId?: string
  /** ≤ 500 */
  note?: string
}

export interface UpdateLineItemInput {
  unitPrice?: number
  quantity?: number
  unit?: string
  /** 0 = bỏ thời gian; bỏ key = giữ nguyên. */
  duration?: number
  sortOrder?: number
  /** Không gửi = không đổi, "" = xóa */
  note?: string
}

// Không có deployDate: BE tự ghi khi xe chuyển sang renting (gửi có giá trị → 400)
export interface AddContractVehicleInput {
  lineItemId: string
  vehicleId: string
  workDays?: number
  note?: string
  replacesContractVehicleId?: string
}

// BE không nhận returnDate ở đây — ngày trả chỉ ghi qua PATCH /vehicles/{id}/status
export interface UpdateContractVehicleInput {
  /** Chỉ sửa được khi HĐ active và xe đã xuất bãi / đang renting (ngược lại 400 VEHICLE_NOT_DEPLOYED) */
  deployDate?: string
  /** Số ngày làm của riêng xe này, 0–3650 (0 = chưa nhập). HĐ đã đóng → 400 CONTRACT_NOT_ACTIVE */
  workDays?: number
  /** Không gửi = không đổi; chuỗi rỗng = xóa. */
  note?: string
  /** Chỉ dùng để đổi xe còn ở bãi. */
  vehicleId?: string
}

// Tiền phụ lục BE tự tính từ các dòng của phụ lục → body không có tiền / ngày kết thúc mới.
// Không còn addendumType (BE bỏ 04/11 — gửi lên là thừa)
export interface CreateAddendumInput {
  addendumNumber: string
  /** Bắt buộc khi tạo (thiếu → 400 VALIDATION_ERROR field startDate); PUT thì tùy chọn, không xóa về trống được.
   *  Trước ngày bắt đầu HĐ → 400 ADDENDUM_START_BEFORE_CONTRACT */
  startDate: string
  content?: string
  documentId?: string
  /** Cùng dạng với POST /contracts (mỗi dòng kèm `vehicles[]` được). Lưu 1 lượt: một dòng lỗi → không tạo gì */
  lineItems?: CreateContractLineItemInput[]
}

/** PUT phụ lục chỉ sửa 4 field này — KHÔNG nhận lineItems (thêm/sửa/xóa dòng dùng /line-items kèm addendumId) */
export type UpdateAddendumInput = Partial<Omit<CreateAddendumInput, 'lineItems'>>

export interface CreateAcceptanceRecordInput {
  recordNumber: string
  subtotal: number
  taxAmount: number
  totalAmount: number
  /** Số tiền đã cọc, ≥ 0 */
  depositAmount?: number
  /** Số ngày trừ, số nguyên ≥ 0 */
  excludedDays?: number
  /** ≤ 500; PUT "" = xóa */
  excludedReason?: string
  documentId?: string
}

export interface CreateInvoiceInput {
  /** Bắt buộc, ≤ 20 (vd 1C26TTS) */
  invoiceSymbol: string
  invoiceNumber?: string
  invoiceDate: string
  subtotal: number
  taxAmount: number
  /** > 0; |subtotal + taxAmount − totalAmount| > 1.000đ → 400 AMOUNT_MISMATCH */
  totalAmount: number
  note?: string
  documentId?: string
}

export interface CreateIncidentInput {
  contractVehicleId: string
  incidentDate: string
  incidentType: CreatableIncidentType
  description: string
  downtimeDays?: number | null
  costAmount?: number | null
  chargedTo?: ChargedTo | null
  resolvedAt?: string | null
}

export interface UpdateIncidentInput {
  description?: string
  /** null / không gửi = giữ nguyên (số đã nhập không xóa về trống được) */
  downtimeDays?: number | null
  costAmount?: number | null
  /** null / không gửi = giữ nguyên, "" = xóa */
  chargedTo?: ChargedTo | '' | null
  /** Ngoại lệ của PUT sửa từng phần: null = bỏ đánh dấu đã xử lý. */
  resolvedAt: string | null
}

// Customer trong GET /contracts/{id} — BE KHÔNG trả displayName (chỉ list có).
// Tên hiển thị: business = internationalName (CompanyName), individual = fullName
export interface ContractCustomerBusiness {
  id: string
  customerType: 'business'
  isActive?: boolean
  internationalName?: string
  shortName?: string
  taxCode?: string
  taxAddress?: string
  officeAddress?: string
  representative?: string
  phone?: string
  email?: string
}

export interface ContractCustomerIndividual {
  id: string
  customerType: 'individual'
  isActive?: boolean
  fullName?: string
  dateOfBirth?: string
  gender?: string
  nationality?: string
  cccd?: string
  cccdIssueDate?: string
  cccdIssuePlace?: string
  hometown?: string
  phone?: string
  email?: string
  permanentAddress?: string
}

export type ContractCustomer = ContractCustomerBusiness | ContractCustomerIndividual

/** Customer trong list GET /contracts (BE ContractCustomerBrief) — chỉ có id/type/displayName */
export interface ContractCustomerBrief {
  id: string
  customerType: 'business' | 'individual'
  displayName: string
}

export interface ContractListItem {
  id: string
  contractNumber?: string
  status: ContractStatus
  customer: ContractCustomerBrief
  startDate: string
  /** startDate + tổng workDays của chuỗi thay xe dài nhất − 1 (kể cả dòng phụ lục).
   *  Chưa có xe hoặc mọi xe workDays = 0 → không có */
  endDate?: string
  /** BE tính (HĐ active và endDate < hôm nay giờ VN). Chỉ là chip phụ — status vẫn là active. FE KHÔNG tự tính lại */
  isExpired: boolean
  /** Chỉ để hiển thị, không ảnh hưởng công nợ. `null` khi bị ẩn theo vai trò (contracts.deposit_amount) */
  depositAmount?: number | null
  /** Chỉ cộng dòng HĐ gốc. `null` khi bị ẩn theo vai trò (contracts.totals) — đừng hiện 0 ₫ */
  totalAmount?: number | null
  /** Chỉ có ở list. Số xe đã gán vào dòng dịch vụ (kể cả dòng phụ lục), tính cả xe đã trả; xe được thay vẫn chỉ tính 1. ≥ 0 */
  vehicleCount: number
  createdAt: string
}

export interface ContractDetail extends Omit<ContractListItem, 'customer' | 'vehicleCount'> {
  customer: ContractCustomer
  siteAddress?: string
  /** `null` khi bị ẩn theo vai trò (contracts.totals) */
  subtotal?: number | null
  taxAmount?: number | null
  document?: ContractDocument
  /** Cả dòng HĐ gốc lẫn dòng phụ lục (dòng gốc trước, rồi theo phụ lục) — nhóm theo addendumId */
  lineItems: LineItem[]
  vehicles: ContractVehicle[]
  createdBy?: { id: string; fullName: string }
  /**
   * Phạm vi dữ liệu (docs-05122026 §4): có `contracts.update` VÀ HĐ nằm trong phạm vi của quyền đó.
   * Chỉ tính quyền + phạm vi, KHÔNG tính trạng thái. Thiếu key (BE cũ) = coi như true
   */
  canUpdate?: boolean
  /** Có `contracts.finance` VÀ trong phạm vi — false thì không gọi GET hóa đơn / BBNT / summary (BE trả 403) */
  canManageFinance?: boolean
}

export interface ContractSummary {
  contractId: string
  startDate: string
  /** Cả 4 số tiền là `null` khi bị ẩn theo vai trò (contracts.summary) — đừng hiện 0 ₫ */
  /** Chưa có BBNT: tổng HĐ gốc + tổng các phụ lục */
  amountPayable?: number | null
  /** Tổng totalAmount của hóa đơn */
  amountPaid?: number | null
  amountRemaining?: number | null
  totalAddendums?: number | null
  acceptanceRecordCount: number
  addendumCount: number
  invoiceCount: number
}

// name/unit/allowVehicle đều LIVE theo danh mục hiện tại (đổi tên dịch vụ → mọi HĐ hiển thị tên mới).
// Có sẵn trong GET /contracts/{id} nên staff không xem được danh mục vẫn biết dòng nào gán được xe
export interface ServiceBrief {
  id: string
  name: string
  units: string[]
  allowVehicle: boolean
  /** false → dòng không nhập thời gian; dòng cũ đã có `duration` thì chỉ đọc (đổi/xóa → 400) */
  allowDuration: boolean
}

export interface LineItem {
  id: string
  service: ServiceBrief
  /** Đơn vị chốt trên dòng; không lấy đơn vị hiển thị từ service. */
  unit: string
  /** `null` khi bị ẩn theo vai trò (contract_line_items.unit_price / line_total) */
  unitPrice?: number | null
  quantity: number
  duration?: number
  lineTotal?: number | null
  sortOrder: number
  /** Không có = dòng HĐ gốc */
  addendumId?: string
  note?: string
}

// Xe thuộc hợp đồng qua dòng dịch vụ (contract_vehicles.line_item_id).
// id là contractVehicleId — KHÁC vehicle.id. Mỗi dòng có tối đa `quantity` lần giao chưa trả.
// Ngày null bị BE bỏ key → optional, KHÔNG so sánh `=== null`
export interface ContractVehicle {
  id: string
  lineItemId: string
  vehicle: { id: string; model: string; serialNumber: string; status: VehicleStatus }
  deployDate?: string
  returnDate?: string
  /** Số ngày xe này làm, không cộng dồn với xe trước — BE cộng theo chuỗi thay xe để ra endDate */
  workDays: number
  note?: string
  replacesContractVehicleId?: string
}

export interface ContractDocument {
  id: string
  docType: string
  fileName: string
  mimeType: string
  fileSizeKb: number
  note?: string
  uploadedAt: string
  sasUrl: string
  sasExpiresAt: string
}

export interface Addendum {
  id: string
  addendumNumber?: string
  startDate?: string
  /** Tự tính từ lineItems của phụ lục (cùng VAT công ty) — chỉ đọc. `null` khi bị ẩn theo vai trò (contract_addendums.totals) */
  subtotal?: number | null
  taxAmount?: number | null
  totalAmount?: number | null
  lineItems: LineItem[]
  content?: string
  document?: ContractDocument
  createdAt: string
  createdBy?: { id: string; fullName: string }
}

export interface AcceptanceRecord {
  id: string
  recordNumber: string
  /** `null` khi bị ẩn theo vai trò (contract_acceptance_records.totals; depositAmount theo .deposit_amount) */
  subtotal?: number | null
  taxAmount?: number | null
  totalAmount?: number | null
  depositAmount?: number | null
  excludedDays: number
  excludedReason?: string
  document?: ContractDocument
  createdAt: string
  createdBy?: { id: string; fullName: string }
}

export interface Invoice {
  id: string
  /** Hóa đơn tạo trước 27/10 trên DB dev: rỗng, 3 khoản tiền = 0 */
  invoiceSymbol?: string
  invoiceNumber?: string
  invoiceDate: string
  /** `null` khi bị ẩn theo vai trò (contract_invoices.totals) */
  subtotal?: number | null
  taxAmount?: number | null
  totalAmount?: number | null
  note?: string
  document?: ContractDocument
  createdAt: string
  createdBy?: { id: string; fullName: string }
}

export interface Incident {
  id: string
  contractVehicle: {
    id: string
    vehicle: { id: string; model: string; serialNumber: string }
  }
  incidentDate: string
  incidentType: IncidentType
  description: string
  downtimeDays?: number
  /** `null` khi bị ẩn theo vai trò (contract_incidents.cost_amount) */
  costAmount?: number | null
  chargedTo?: ChargedTo
  replacementContractVehicle?: {
    id: string
    vehicle: { id: string; model: string; serialNumber: string }
  }
  resolvedAt?: string
  createdAt: string
  createdBy?: { id: string; fullName: string }
}

export type ExtractDocumentType =
  | 'contract'
  | 'addendum'
  | 'acceptance'
  | 'invoice'
  | 'insurance'
  | 'inspection'
  | 'vehicle'

export interface ExtractMetadata {
  characterCount: number
  sectionCount: number
  sources: string[]
  warnings: string[]
}

export interface ExtractAiMetadata {
  model: string
  durationMs: number
  clientRequestId: string
  providerRequestId?: string
  usage: { inputTokens: number; outputTokens: number; totalTokens: number }
}

export interface ExtractResponse<TFields> {
  success: true
  data: {
    documentId: string
    docType: ExtractDocumentType
    fields: TFields
    extraction: ExtractMetadata
    ai: ExtractAiMetadata
    /** Chỉ khi docType inspection kèm vehicleId — đề xuất bổ sung thông số xe đang trống */
    vehicleFill?: VehicleFill
  }
}

export interface ExtractedCustomerFields {
  customerType?: 'business' | 'individual'
  companyName?: string
  /** AI gợi ý, chỉ có với doanh nghiệp mới (status "new"); vắng = không xác định được tên riêng */
  shortName?: string
  fullName?: string
  taxCode?: string
  nationalId?: string
  address?: string
  phone?: string
  email?: string
  representativeName?: string
  representativeTitle?: string
}

export interface ContractAutofillFields {
  documentId: string
  contractNumber?: string
  startDate?: string
  siteAddress?: string
  depositAmount?: number
  customer: {
    status: 'matched' | 'new' | 'not_found'
    customerId?: string
    customerName?: string
    extracted?: ExtractedCustomerFields
  }
  lineItems: ExtractedLineItem[]
  fileTotals: ExtractedFileTotals
}

/** Dòng AI đọc được: chỉ gồm dòng khớp danh mục dịch vụ, không có xe (người dùng tự gán) */
export interface ExtractedLineItem {
  serviceId: string
  serviceName: string
  allowVehicle: boolean
  /** false → BE luôn trả duration null (kèm cảnh báo trong warnings) */
  allowDuration: boolean
  unit: string
  quantity?: number
  duration?: number
  unitPrice?: number
  lineTotal?: number
  note?: string
}

/** Tổng tiền ghi trong file — chỉ để đối chiếu, BE tự tính lại khi lưu. Không có bảng giá → các tổng là null */
export interface ExtractedFileTotals {
  subtotal?: number | null
  vatRate?: number | null
  taxAmount?: number | null
  totalAmount?: number | null
}

// Extract phụ lục: cùng phần dòng dịch vụ + fileTotals như extract hợp đồng (không còn addendumType).
// Không có bảng giá → lineItems = []
export interface AddendumAutofillFields {
  documentId: string
  addendumNumber?: string
  startDate?: string
  content?: string
  lineItems?: ExtractedLineItem[]
  fileTotals?: ExtractedFileTotals
}

export interface AcceptanceAutofillFields {
  documentId: string
  recordNumber?: string
  subtotal?: number
  taxAmount?: number
  totalAmount?: number
  depositAmount?: number
  excludedDays?: number
  excludedReason?: string
}

export interface InvoiceAutofillFields {
  documentId: string
  invoiceSymbol?: string
  invoiceNumber?: string
  invoiceDate?: string
  subtotal?: number
  taxAmount?: number
  totalAmount?: number
  note?: string
}

// ─── Đồng bộ HĐ từ file (POST /contracts/{id}/sync/extract) ──────────────────
// Phần chung (fields / lineItems / totals) ở types/sync.types.ts. Chỉ so phần HĐ gốc, không có dòng phụ lục.

export interface ContractSyncCustomer {
  status: 'same' | 'different' | 'not_found'
  current?: { id: string; name: string }
  fromFile?: ExtractedCustomerFields
  /** Chỉ có khi different và bên thuê trùng một khách khác trong hệ thống */
  matchedCustomerId?: string
  matchedCustomerName?: string
}

export interface ContractSyncResult extends RecordSyncResult {
  contractId: string
  customer: ContractSyncCustomer
  lineItems: SyncLine[]
  totals: SyncTotals
}
