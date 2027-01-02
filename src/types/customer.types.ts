export type CustomerType = "individual" | "business";
export type CustomerGender = "male" | "female" | "other";
export type CustomerContractStatus = "not_started" | "active" | "completed" | "cancelled";

// ─── Gợi ý tên viết tắt (POST /customers/business/short-name-suggestion) ─────
export interface ShortNameSuggestion {
  /** Thiếu = AI không xác định được tên riêng → người dùng nhập tay */
  shortName?: string | null;
  warnings?: string[];
}

// ─── List item (GET /customers) ───────────────────────────────────────────────
export interface CustomerListItem {
  id: string;
  customerType: CustomerType;
  displayName: string;
  shortName?: string;
  /** MST, chỉ KH doanh nghiệp */
  taxCode?: string | null;
  /** Số CCCD, chỉ KH cá nhân. `null` khi bị ẩn theo vai trò (customers.national_id) */
  nationalId?: string | null;
  /** `null` khi bị ẩn theo vai trò (customers.phone) */
  phone?: string;
  email?: string;
  isActive: boolean;
  /** Công ty mình có thuê xe của họ → HĐ nguyên tắc có thêm xe + hóa đơn đối tác */
  isPartner?: boolean;
  createdAt: string;
  updatedAt: string;
}

// ─── Detail — cá nhân (GET /customers/:id, customerType = "individual") ──────
export interface IndividualCustomer {
  id: string;
  customerType: "individual";
  isActive: boolean;
  /** Công ty mình có thuê xe của họ → HĐ nguyên tắc có thêm xe + hóa đơn đối tác */
  isPartner?: boolean;
  fullName: string;
  dateOfBirth?: string;
  gender?: CustomerGender;
  nationality?: string;
  /** `null` khi bị ẩn theo vai trò (customers.national_id) */
  nationalId?: string;
  nationalIdIssueDate?: string;
  nationalIdIssuePlace?: string;
  hometown?: string;
  permanentAddress?: string;
  /** `null` khi bị ẩn theo vai trò (customers.phone) */
  phone?: string;
  email?: string;
  address?: string;
  note?: string;
  contacts?: CustomerContact[];
  createdAt: string;
  updatedAt: string;
}

// ─── Detail — doanh nghiệp (GET /customers/:id, customerType = "business") ───
export interface BusinessCustomer {
  id: string;
  customerType: "business";
  isActive: boolean;
  /** Công ty mình có thuê xe của họ → HĐ nguyên tắc có thêm xe + hóa đơn đối tác */
  isPartner?: boolean;
  internationalName: string;
  shortName: string;
  taxCode?: string;
  taxAddress?: string;
  officeAddress?: string;
  representative?: string;
  representativeTitle?: string;
  /** `null` khi bị ẩn theo vai trò (customers.phone) */
  phone?: string;
  email?: string;
  address?: string;
  note?: string;
  contacts?: CustomerContact[];
  createdAt: string;
  updatedAt: string;
}

export type CustomerDetail = IndividualCustomer | BusinessCustomer;

// ─── Contact (available for individual and business customers) ───────────────
export interface CustomerContact {
  id: string;
  fullName: string;
  phone?: string;
  email?: string;
  title?: string;
  isPrimary: boolean;
  createdAt: string;
  updatedAt: string;
}

// ─── Contact độc lập (/contacts) ────────────────────────────────────────────
export interface Contact {
  id: string;
  fullName: string;
  phone?: string;
  email?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ContactListItem extends Contact {
  customerCount: number;
}

export interface ContactCustomer {
  customerId: string;
  customerType: CustomerType;
  displayName: string;
  customerIsActive: boolean;
  title?: string;
  isPrimary: boolean;
}

export interface ContactDetail extends Contact {
  customers?: ContactCustomer[];
}

// ─── Contract history item (GET /customers/:id/contracts) ─────────────────────
export interface CustomerContractItem {
  id: string;
  contractNumber?: string;
  contractType?: "rental" | "framework";
  status: CustomerContractStatus;
  startDate: string;
  /** Không có khi HĐ chưa gán xe */
  endDate?: string;
  /** `null` khi bị ẩn theo vai trò (contracts.totals) */
  totalAmount?: number | null;
  createdAt: string;
}

// Kết quả tra cứu MST (GET /tax-payers/{taxCode}) — BE bỏ key khi null nên field đều optional
export interface TaxPayer {
  orgType?: string;
  taxId: string;
  name?: string;
  address?: string;
  taxDepartment?: string;
  /** "NNT đang hoạt động", ... */
  status?: string;
  /** ISO UTC */
  updatedAt?: string;
}

export const TAX_PAYER_ACTIVE_STATUS = "NNT đang hoạt động";
