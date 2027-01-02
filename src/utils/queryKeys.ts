export const QUERY_KEYS = {
  vehicles: {
    all: ["vehicles"] as const,
    detail: (id: string) => ["vehicles", id] as const,
    insurance: (id: string) => ["vehicles", id, "insurance"] as const,
    inspection: (id: string) => ["vehicles", id, "inspection"] as const,
    images: (id: string) => ["vehicles", id, "images"] as const,
    profile: (id: string) => ["vehicles", id, "profile"] as const,
    statusLogs: (id: string) => ["vehicles", id, "status-logs"] as const,
    byQr: (code: string) => ["vehicles", "by-qr", code] as const,
    documentBundle: (id: string) => ["vehicles", id, "document-bundle"] as const,
  },
  contracts: {
    all: ["contracts"] as const,
    detail: (id: string) => ["contracts", id] as const,
    history: (id: string, page?: number) => ["contracts", id, "history", ...(page ? [page] : [])] as const,
    // Xe đối tác nằm dưới "contracts": mọi thao tác gán / gỡ / nhập ngày trả đều invalidate contracts.all và làm
    // đổi xe nào đang rảnh
    partnerVehiclesAll: ["contracts", "partner-vehicles"] as const,
    partnerVehicles: (params: object) => ["contracts", "partner-vehicles", params] as const,
    /** HĐ nguyên tắc đang mở của 1 đối tác — cảnh báo trùng khi tạo HĐ */
    openFramework: (customerId: string) => ["contracts", "open-framework", customerId] as const,
    /** Danh sách HĐ cho ô chọn (HĐ khách, HĐ nguyên tắc) */
    picker: (params: object) => ["contracts", "picker", params] as const,
  },
  customers: {
    all: ["customers"] as const,
    detail: (id: string) => ["customers", id] as const,
    contacts: (id: string) => ["customers", id, "contacts"] as const,
    contracts: (id: string) => ["customers", id, "contracts"] as const,
    history: (id: string) => ["customers", id, "history"] as const,
  },
  contacts: {
    all: ["contacts"] as const,
    detail: (id: string) => ["contacts", id] as const,
  },
  users: {
    all: ["users"] as const,
  },
  notifications: {
    all: ["notifications"] as const,
    unreadCount: ["notifications", "unread-count"] as const,
  },
  // Cấu hình thông báo — key riêng để đánh dấu đã đọc không tải lại cấu hình
  notificationRules: {
    all: ["notification-rules"] as const,
    recipients: (type: string) => ["notification-rules", type, "recipients"] as const,
  },
  notificationSettings: ["notification-settings"] as const,
  dashboard: {
    all: ["dashboard"] as const,
    summary: ["dashboard", "summary"] as const,
    charts: ["dashboard", "charts"] as const,
    alerts: ["dashboard", "alerts"] as const,
  },
  companySettings: ["company-settings"] as const,
  serviceCatalog: {
    all: ["service-catalog"] as const,
    // Màn Danh mục (lọc + phân trang phía BE). Ô chọn dịch vụ dùng `all` (không phân trang)
    list: (params: object) => ["service-catalog", "list", params] as const,
  },
  roles: {
    all: ["roles"] as const,
    detail: (id: string) => ["roles", id] as const,
    // Danh mục field ẩn được (cố định theo bản BE) — key riêng để invalidate `roles.all` không tải lại
    hideableFields: ["role-hideable-fields"] as const,
  },
  permissions: {
    all: ["permissions"] as const,
  },
  auditLogs: {
    all: ["audit-logs"] as const,
    detail: (id: string) => ["audit-logs", id] as const,
  },
  aiUsage: {
    all: ["ai-usage"] as const,
    report: (params: object) => ["ai-usage", "report", params] as const,
  },
  quotations: {
    all: ["quotations"] as const,
    lists: () => ["quotations", "list"] as const,
    list: (params: object) => ["quotations", "list", params] as const,
    detail: (id: string) => ["quotations", "detail", id] as const,
  },
  quotationTemplates: {
    all: ["quotation-templates"] as const,
    list: () => ["quotation-templates", "list"] as const,
    variables: () => ["quotation-templates", "variables"] as const,
  },
  expenses: {
    all: ["expenses"] as const,
    lists: () => ["expenses", "list"] as const,
    list: (params: object) => ["expenses", "list", params] as const,
    detail: (id: string) => ["expenses", "detail", id] as const,
  },
  expenseCategories: {
    all: ["expense-categories"] as const,
    // Không truyền search = toàn bộ (ô chọn loại, bộ lọc)
    list: (search?: string) => ["expense-categories", "list", search ?? ""] as const,
  },
  // Tài liệu gắn vào HĐ nằm chung nhánh: đổi tên / xóa / khôi phục trong kho đều đổi danh sách của HĐ
  drive: {
    all: ["drive"] as const,
    folders: ["drive", "folders"] as const,
    list: (params: object) => ["drive", "items", params] as const,
    detail: (id: string) => ["drive", "detail", id] as const,
    trash: (params: object) => ["drive", "trash", params] as const,
    contractLinks: (contractId: string) => ["drive", "contract-links", contractId] as const,
  },
  publicQuotation: (token: string) => ["public-quotation", token] as const,
};
