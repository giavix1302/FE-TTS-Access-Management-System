// Ẩn field theo vai trò (docs-12122026-hidden-fields-totals-null, bổ sung docs-10122026-hidden-fields-remap). Key = `bảng.cột`,
// trùng danh mục `HiddenFields.cs` của BE — 25 key (tiền trước thuế / thuế / tổng gộp thành 1 key `<bảng>.totals`).
// CHỈ che khi ĐỌC (danh sách, chi tiết, response POST/PUT). Thêm / sửa KHÔNG bị chặn: form hiện đủ mọi ô, BE lưu bình thường.
// Field bị ẩn VẪN CÓ key trong response, giá trị `null` (12/12) → đừng hiểu thành 0 / chuỗi rỗng, hiện "—" hoặc bỏ ô.
// Danh mục đầy đủ (nhãn) đọc từ `GET /roles/hideable-fields` — ở đây chỉ là key FE dùng để ẩn UI.
/** Giá trị hiển thị thay cho field bị che theo vai trò (không bỏ cột / ô — để người dùng biết có dữ liệu nhưng không được xem) */
export const HIDDEN_VALUE_MASK = "******";

export const HIDDEN_FIELDS = {
  vehicles: {
    ownerName: "vehicles.owner_name",
    purchasePrice: "vehicles.purchase_price",
  },
  customers: {
    nationalId: "customers.national_id",
    nationalIdIssueDate: "customers.national_id_issue_date",
    nationalIdIssuePlace: "customers.national_id_issue_place",
    dateOfBirth: "customers.date_of_birth",
    hometown: "customers.hometown",
    permanentAddress: "customers.permanent_address",
    phone: "customers.phone",
    email: "customers.email",
  },
  contacts: {
    phone: "contacts.phone",
    email: "contacts.email",
  },
  contracts: {
    /** `subtotal`/`taxAmount`/`totalAmount` của HĐ, `totalAmount` ở list HĐ + HĐ của một khách, mọi số tiền dashboard, `fileTotals`/`totals` của AI */
    totals: "contracts.totals",
    depositAmount: "contracts.deposit_amount",
    /** Công nợ HĐ: `GET /contracts/{id}/summary` (phải thu, đã thu, còn lại, tổng phụ lục) */
    summary: "contracts.summary",
  },
  /** Dòng dịch vụ của HĐ, phụ lục VÀ báo giá */
  lineItems: {
    unitPrice: "contract_line_items.unit_price",
    lineTotal: "contract_line_items.line_total",
  },
  addendums: {
    totals: "contract_addendums.totals",
  },
  acceptanceRecords: {
    depositAmount: "contract_acceptance_records.deposit_amount",
    totals: "contract_acceptance_records.totals",
  },
  invoices: {
    totals: "contract_invoices.totals",
  },
  paymentRequests: {
    totals: "contract_payment_requests.totals",
  },
  partnerInvoices: {
    totals: "contract_partner_invoices.totals",
  },
  incidents: {
    costAmount: "contract_incidents.cost_amount",
  },
  quotations: {
    totals: "quotations.totals",
  },
} as const;

/** Tên field trong body / form khách hàng (camelCase của BE) → key ẩn field. Dùng cho ghi chú `HiddenFieldsBanner` trong form SỬA */
export const CUSTOMER_HIDDEN_FIELD_MAP = {
  nationalId: HIDDEN_FIELDS.customers.nationalId,
  nationalIdIssueDate: HIDDEN_FIELDS.customers.nationalIdIssueDate,
  nationalIdIssuePlace: HIDDEN_FIELDS.customers.nationalIdIssuePlace,
  dateOfBirth: HIDDEN_FIELDS.customers.dateOfBirth,
  hometown: HIDDEN_FIELDS.customers.hometown,
  permanentAddress: HIDDEN_FIELDS.customers.permanentAddress,
  phone: HIDDEN_FIELDS.customers.phone,
  email: HIDDEN_FIELDS.customers.email,
} as const;

/** Body / form người liên hệ → key ẩn field */
export const CONTACT_HIDDEN_FIELD_MAP = {
  phone: HIDDEN_FIELDS.contacts.phone,
  email: HIDDEN_FIELDS.contacts.email,
} as const;

type ValueOf<T> = T[keyof T];
export type HiddenFieldKey = ValueOf<{ [K in keyof typeof HIDDEN_FIELDS]: ValueOf<(typeof HIDDEN_FIELDS)[K]> }>;

/** Nhãn nhóm `entity` của danh mục — nhóm mới bên BE thì thêm vào đây (chưa có thì hiện nguyên mã) */
export const HIDDEN_FIELD_ENTITY_LABEL: Record<string, string> = {
  vehicles: "Xe",
  customers: "Khách hàng",
  contacts: "Người liên hệ",
  contracts: "Hợp đồng",
  contract_line_items: "Dòng dịch vụ (hợp đồng, phụ lục, báo giá)",
  contract_addendums: "Phụ lục",
  contract_acceptance_records: "Biên bản nghiệm thu",
  contract_invoices: "Hóa đơn",
  contract_payment_requests: "Đề nghị thanh toán",
  contract_partner_invoices: "Hóa đơn đối tác",
  contract_incidents: "Sự cố",
  quotations: "Báo giá",
};
