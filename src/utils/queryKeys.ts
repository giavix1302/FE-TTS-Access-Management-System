export const QUERY_KEYS = {
  vehicles: {
    all: ["vehicles"] as const,
    detail: (id: number) => ["vehicles", id] as const,
    insurance: (id: number) => ["vehicles", id, "insurance"] as const,
    inspection: (id: number) => ["vehicles", id, "inspection"] as const,
    images: (id: number) => ["vehicles", id, "images"] as const,
    profile: (id: number) => ["vehicles", id, "profile"] as const,
    statusLogs: (id: number) => ["vehicles", id, "status-logs"] as const,
    byQr: (code: string) => ["vehicles", "by-qr", code] as const,
  },
  contracts: {
    all: ["contracts"] as const,
    detail: (id: number) => ["contracts", id] as const,
    history: (id: number, page?: number) => ["contracts", id, "history", ...(page ? [page] : [])] as const,
  },
  customers: {
    all: ["customers"] as const,
    detail: (id: number) => ["customers", id] as const,
    contacts: (id: number) => ["customers", id, "contacts"] as const,
    contracts: (id: number) => ["customers", id, "contracts"] as const,
    history: (id: number) => ["customers", id, "history"] as const,
  },
  contacts: {
    all: ["contacts"] as const,
    detail: (id: number) => ["contacts", id] as const,
  },
  users: {
    all: ["users"] as const,
  },
  notifications: {
    all: ["notifications"] as const,
    unreadCount: ["notifications", "unread-count"] as const,
  },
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
    detail: (id: number) => ["roles", id] as const,
  },
  permissions: {
    all: ["permissions"] as const,
  },
  auditLogs: {
    all: ["audit-logs"] as const,
    detail: (id: number) => ["audit-logs", id] as const,
  },
  aiUsage: {
    all: ["ai-usage"] as const,
    report: (params: object) => ["ai-usage", "report", params] as const,
  },
  quotations: {
    all: ["quotations"] as const,
    lists: () => ["quotations", "list"] as const,
    list: (params: object) => ["quotations", "list", params] as const,
    detail: (id: number) => ["quotations", "detail", id] as const,
  },
  quotationTemplates: {
    all: ["quotation-templates"] as const,
    list: () => ["quotation-templates", "list"] as const,
    variables: () => ["quotation-templates", "variables"] as const,
  },
  publicQuotation: (token: string) => ["public-quotation", token] as const,
};
