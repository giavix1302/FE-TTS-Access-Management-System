import type { AuditAction } from "@/types/auditLog.types";
import { CONTRACT_STATUS_CONFIG } from "@/constants/contractStatus";
import { VEHICLE_STATUS_CONFIG } from "@/constants/vehicleStatus";
import { VEHICLE_TYPE_LABELS } from "@/constants/vehicleType";
import { CUSTOMER_TYPE_CONFIG } from "@/constants/customerType";
import { NOTIFICATION_TYPE_CONFIG } from "@/constants/notification";
import { formatCurrency, formatDateTime, shortId } from "@/utils/format";

// ─── Action ───────────────────────────────────────────────────────────────────

export const AUDIT_ACTION_CONFIG: Record<AuditAction, { label: string; className: string }> = {
  insert:      { label: "Tạo mới",       className: "bg-success-light text-success" },
  update:      { label: "Cập nhật",      className: "bg-primary-light text-primary" },
  delete:      { label: "Xóa",           className: "bg-error-light text-error" },
  soft_delete: { label: "Xóa (lưu trữ)", className: "bg-warning-light text-warning" },
};

export function getAuditActionBadge(action: string) {
  return (
    AUDIT_ACTION_CONFIG[action as AuditAction] ?? {
      label: action,
      className: "bg-bg-page text-text-secondary",
    }
  );
}

// ─── Entity type (tên bảng) ───────────────────────────────────────────────────

export const AUDIT_ENTITY_LABELS: Record<string, string> = {
  contracts: "Hợp đồng",
  contract_line_items: "Hạng mục hợp đồng",
  contract_vehicles: "Xe trong hợp đồng",
  contract_incidents: "Sự cố",
  contract_addendums: "Phụ lục",
  contract_acceptance_records: "Biên bản nghiệm thu",
  contract_invoices: "Hóa đơn",
  contract_payment_requests: "Đề nghị thanh toán",
  contract_partner_invoices: "Hóa đơn đối tác",
  partner_vehicles: "Xe đối tác",
  contract_documents: "Tài liệu hợp đồng",
  contract_status_logs: "Đổi trạng thái hợp đồng",
  customers: "Khách hàng",
  customer_contacts: "Người liên hệ",
  customer_documents: "Tài liệu khách hàng",
  vehicles: "Xe",
  vehicle_insurances: "Bảo hiểm xe",
  vehicle_inspections: "Kiểm định xe",
  vehicle_status_logs: "Đổi trạng thái xe",
  users: "Người dùng",
  user_roles: "Vai trò của người dùng",
  roles: "Vai trò",
  role_permissions: "Quyền của vai trò",
  permissions: "Quyền",
  service_catalog: "Danh mục dịch vụ",
  quotations: "Báo giá",
  document_templates: "Mẫu báo giá",
  expenses: "Chi phí",
  expense_categories: "Loại chi phí",
  expense_documents: "File của khoản chi",
  drive_nodes: "Kho tài liệu",
  drive_links: "Tài liệu khác",
  documents: "Tệp đính kèm",
  bank_accounts: "Tài khoản ngân hàng",
  company_settings: "Thông tin công ty",
  ai_extract_logs: "Trích xuất AI",
  notification_rules: "Cấu hình thông báo",
  notification_rule_roles: "Vai trò nhận thông báo",
  notification_rule_users: "Người nhận thông báo",
  notification_settings: "Giờ gửi thông báo",
};

export const AUDIT_ENTITY_OPTIONS = Object.entries(AUDIT_ENTITY_LABELS).map(
  ([value, label]) => ({ value, label }),
);

export const getAuditEntityLabel = (entityType: string) =>
  AUDIT_ENTITY_LABELS[entityType] ?? entityType;

// Link tới trang chi tiết của bản ghi gốc (nếu FE có trang đó)
const ROOT_ROUTES: Record<string, string> = {
  contracts: "/contracts",
  customers: "/customers",
  vehicles: "/vehicles",
  expenses: "/expenses",
};

export const getAuditRootLink = (rootType: string | null, rootId: string | null) =>
  rootType && rootId != null && ROOT_ROUTES[rootType] ? `${ROOT_ROUTES[rootType]}/${rootId}` : null;

// ─── Field labels (tên cột DB snake_case) ─────────────────────────────────────

const AMOUNT_LABELS = {
  subtotal: "Tạm tính",
  tax_amount: "Thuế",
  total_amount: "Tổng tiền",
};

const DOCUMENT_LINK_LABELS = {
  document_type: "Loại tài liệu",
  label: "Nhãn",
  document_id: "Tệp (id)",
  is_active: "Còn hiệu lực",
};

export const AUDIT_FIELD_LABELS: Record<string, Record<string, string>> = {
  contracts: {
    contract_number: "Số hợp đồng",
    contract_type: "Loại hợp đồng",
    customer_id: "Khách hàng (id)",
    status: "Trạng thái",
    status_reason: "Lý do trạng thái",
    start_date: "Ngày bắt đầu",
    // planned_days / excluded_*: cột cũ (đã bỏ 27/10) — giữ nhãn cho log lịch sử
    planned_days: "Số ngày dự kiến",
    excluded_days: "Số ngày trừ",
    excluded_reason: "Lý do trừ ngày",
    deposit_amount: "Tiền cọc",
    site_address: "Địa chỉ công trình",
    ...AMOUNT_LABELS,
    note: "Ghi chú",
  },
  contract_line_items: {
    service_id: "Dịch vụ (id)",
    description: "Mô tả",
    quantity: "Số lượng",
    unit: "Đơn vị",
    unit_price: "Đơn giá",
    line_total: "Thành tiền",
    sort_order: "Thứ tự",
    contract_id: "Hợp đồng (id)",
    addendum_id: "Phụ lục (id)",
    note: "Ghi chú",
  },
  contract_vehicles: {
    vehicle_id: "Xe (id)",
    partner_vehicle_id: "Xe đối tác (id)",
    line_item_id: "Hạng mục (id)",
    deploy_date: "Ngày triển khai",
    return_date: "Ngày trả",
    extra_days: "Ngày phát sinh",
    work_days: "Số ngày làm",
    note: "Ghi chú",
  },
  contract_incidents: {
    incident_type: "Loại sự cố",
    incident_date: "Ngày xảy ra",
    description: "Mô tả",
    downtime_days: "Số ngày dừng",
    cost_amount: "Chi phí",
    charged_to: "Bên chịu phí",
    resolved_at: "Ngày khắc phục",
  },
  contract_addendums: {
    addendum_number: "Số phụ lục",
    addendum_type: "Loại phụ lục",
    content: "Nội dung",
    start_date: "Ngày hiệu lực",
    new_end_date: "Ngày kết thúc mới",
    ...AMOUNT_LABELS,
    document_id: "Tệp (id)",
    note: "Ghi chú",
  },
  contract_acceptance_records: {
    record_number: "Số biên bản",
    record_date: "Ngày lập",
    actual_start_date: "Ngày bắt đầu thực tế",
    actual_end_date: "Ngày kết thúc thực tế",
    ...AMOUNT_LABELS,
    deposit_amount: "Số tiền đã cọc",
    excluded_days: "Số ngày trừ",
    excluded_reason: "Lý do trừ ngày",
    document_id: "Tệp (id)",
    note: "Ghi chú",
  },
  contract_invoices: {
    invoice_symbol: "Ký hiệu hóa đơn",
    invoice_number: "Số hóa đơn",
    invoice_date: "Ngày hóa đơn",
    amount: "Số tiền",
    ...AMOUNT_LABELS,
    document_id: "Tệp (id)",
    note: "Ghi chú",
  },
  contract_payment_requests: {
    contract_id: "Hợp đồng (id)",
    request_number: "Số đề nghị",
    request_date: "Ngày đề nghị",
    content: "Nội dung",
    ...AMOUNT_LABELS,
  },
  contract_partner_invoices: {
    contract_id: "Hợp đồng nguyên tắc (id)",
    customer_contract_id: "Hợp đồng khách (id)",
    invoice_symbol: "Ký hiệu hóa đơn",
    invoice_number: "Số hóa đơn",
    invoice_date: "Ngày hóa đơn",
    ...AMOUNT_LABELS,
  },
  partner_vehicles: {
    partner_id: "Đối tác (id)",
    serial_number: "Số chế tạo",
    model: "Mã hiệu xe",
    work_height: "Chiều cao làm việc",
    profile_document_id: "File lý lịch xe (id)",
  },
  contract_status_logs: {
    from_status: "Từ trạng thái",
    to_status: "Sang trạng thái",
    reason: "Lý do",
    changed_at: "Thời điểm",
    changed_by: "Người đổi (id)",
  },
  contract_documents: DOCUMENT_LINK_LABELS,
  customers: {
    customer_type: "Loại khách hàng",
    company_name: "Tên công ty",
    short_name: "Tên viết tắt",
    tax_code: "Mã số thuế",
    tax_address: "Địa chỉ xuất hóa đơn",
    office_address: "Địa chỉ văn phòng",
    representative_name: "Người đại diện",
    representative_title: "Chức vụ người đại diện",
    is_partner: "Là đối tác",
    full_name: "Họ tên",
    gender: "Giới tính",
    date_of_birth: "Ngày sinh",
    national_id: "Số CCCD",
    national_id_issue_date: "Ngày cấp",
    national_id_issue_place: "Nơi cấp",
    nationality: "Quốc tịch",
    hometown: "Quê quán",
    permanent_address: "Địa chỉ thường trú",
    address: "Địa chỉ",
    phone: "Số điện thoại",
    email: "Email",
    is_active: "Đang hoạt động",
    note: "Ghi chú",
  },
  customer_contacts: {
    full_name: "Họ tên",
    title: "Chức vụ",
    phone: "Số điện thoại",
    email: "Email",
    is_active: "Đang hoạt động",
    customer_id: "Khách hàng (id)",
  },
  customer_documents: DOCUMENT_LINK_LABELS,
  vehicles: {
    serial_number: "Số serial",
    model: "Model",
    manufacturer: "Hãng",
    manufacture_year: "Năm SX",
    engine_type: "Loại động cơ",
    vehicle_type: "Loại xe",
    capacity: "Tải trọng",
    occupancy: "Số người",
    work_height: "Chiều cao làm việc",
    platform_height: "Chiều cao sàn",
    lifting_speed: "Tốc độ nâng",
    traveling_speed: "Tốc độ di chuyển",
    status: "Trạng thái",
    lat: "Vĩ độ",
    lng: "Kinh độ",
    location_updated_at: "Cập nhật vị trí lúc",
    qr_code: "Mã QR",
    primary_image_document_id: "Ảnh đại diện (id)",
    is_deleted: "Đã xóa",
    deleted_at: "Xóa lúc",
    note: "Ghi chú",
    owner_name: "Người sở hữu",
    purchase_date: "Ngày mua",
    purchase_price: "Giá mua",
  },
  expenses: {
    category_id: "Loại chi phí (id)",
    name: "Tên chi phí",
    amount: "Số tiền",
    expense_date: "Ngày chi",
    note: "Ghi chú",
  },
  expense_categories: {
    name: "Tên",
    description: "Mô tả",
    is_sensitive: "Nhạy cảm",
  },
  expense_documents: {
    expense_id: "Khoản chi (id)",
    document_id: "File (id)",
  },
  drive_nodes: {
    kind: "Loại",
    parent_id: "Thư mục chứa (id)",
    document_id: "File (id)",
    deleted_by: "Người xóa (id)",
    deleted_root_id: "Xóa cùng mục (id)",
  },
  drive_links: {
    contract_id: "Hợp đồng (id)",
    node_id: "Tài liệu trong kho (id)",
  },
  users: {
    password_hash: "Mật khẩu",
  },
  notification_rules: {
    type: "Loại thông báo",
    is_enabled: "Đang bật",
    upcoming_enabled: "Nhắc trước hạn",
    upcoming_days_before: "Nhắc trước (ngày)",
    upcoming_interval_days: "Trước hạn: mỗi (ngày)",
    upcoming_max_count: "Trước hạn: số lần",
    overdue_enabled: "Nhắc quá hạn",
    overdue_interval_days: "Quá hạn: mỗi (ngày)",
    overdue_max_count: "Quá hạn: số lần",
  },
  notification_rule_roles: {
    rule_id: "Cấu hình (id)",
    all_users: "Tất cả người trong vai trò",
  },
  notification_rule_users: {
    rule_id: "Cấu hình (id)",
  },
  notification_settings: {
    send_time: "Giờ gửi",
  },
};

// Nhãn chung cho cột trùng tên ở nhiều bảng (fallback khi bảng chưa có map riêng)
const COMMON_FIELD_LABELS: Record<string, string> = {
  name: "Tên",
  code: "Mã",
  full_name: "Họ tên",
  phone: "Số điện thoại",
  email: "Email",
  title: "Chức vụ",
  description: "Mô tả",
  is_active: "Đang hoạt động",
  is_default: "Mặc định",
  is_deleted: "Đã xóa",
  deleted_at: "Xóa lúc",
  note: "Ghi chú",
  status: "Trạng thái",
  unit: "Đơn vị",
  unit_price: "Đơn giá",
  expiry_date: "Ngày hết hạn",
  document_id: "Tệp (id)",
  avatar_document_id: "Ảnh đại diện (id)",
  logo_document_id: "Logo (id)",
  vehicle_id: "Xe (id)",
  user_id: "Người dùng (id)",
  role_id: "Vai trò (id)",
  permission_id: "Quyền (id)",
  bank_name: "Ngân hàng",
  bank_account_number: "Số tài khoản",
  account_holder: "Chủ tài khoản",
  address: "Địa chỉ",
  tax_code: "Mã số thuế",
};

export const getAuditFieldLabel = (entityType: string, column: string) =>
  AUDIT_FIELD_LABELS[entityType]?.[column] ?? COMMON_FIELD_LABELS[column] ?? column;

// ─── Value formatting ─────────────────────────────────────────────────────────

const MONEY_COLUMNS = new Set([
  "subtotal",
  "tax_amount",
  "total_amount",
  "line_total",
  "unit_price",
  "amount",
  "cost_amount",
  "deposit_amount",
  "purchase_price",
]);

// Giá trị enum lưu thô trong DB → map nhãn theo module tương ứng
const toLabels = (config: Record<string, { label: string }>) =>
  Object.fromEntries(Object.entries(config).map(([k, v]) => [k, v.label]));

const CONTRACT_STATUS_LABELS = toLabels(CONTRACT_STATUS_CONFIG);
const VEHICLE_STATUS_LABELS = toLabels(VEHICLE_STATUS_CONFIG);

const ENUM_LABELS: Record<string, Record<string, Record<string, string>>> = {
  notification_rules: {
    type: Object.fromEntries(Object.entries(NOTIFICATION_TYPE_CONFIG).map(([k, v]) => [k, v.fullLabel])),
  },
  drive_nodes: { kind: { folder: "Thư mục", file: "File" } },
  contracts: {
    status: CONTRACT_STATUS_LABELS,
    contract_type: { rental: "Hợp đồng thuê", framework: "Hợp đồng nguyên tắc" },
  },
  contract_status_logs: { from_status: CONTRACT_STATUS_LABELS, to_status: CONTRACT_STATUS_LABELS },
  vehicles: { status: VEHICLE_STATUS_LABELS, vehicle_type: VEHICLE_TYPE_LABELS },
  vehicle_status_logs: { from_status: VEHICLE_STATUS_LABELS, to_status: VEHICLE_STATUS_LABELS },
  customers: {
    customer_type: toLabels(CUSTOMER_TYPE_CONFIG),
    gender: { male: "Nam", female: "Nữ", other: "Khác" },
  },
  contract_incidents: {
    incident_type: { breakdown: "Hư hỏng", replacement: "Thay xe", repair_onsite: "Sửa tại công trường" },
    charged_to: { company: "Công ty chịu", customer: "Khách hàng chịu" },
  },
  contract_addendums: {
    addendum_type: {
      extension: "Gia hạn",
      price_change: "Thay đổi giá",
      add_service: "Bổ sung dịch vụ",
      mixed: "Hỗn hợp",
    },
  },
};

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

export const EMPTY_VALUE = "(trống)";

export function formatAuditValue(entityType: string, column: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return EMPTY_VALUE;

  if (typeof value === "boolean") return value ? "Có" : "Không";

  if (typeof value === "number") {
    if (MONEY_COLUMNS.has(column)) return formatCurrency(value);
    if (column.endsWith("_id") || column === "changed_by") return `#${value}`;
    return value.toLocaleString("vi-VN");
  }

  if (typeof value === "string") {
    const enumLabel = ENUM_LABELS[entityType]?.[column]?.[value];
    if (enumLabel) return enumLabel;
    // Cột *_date là ngày thuần nhưng BE có thể lưu DateTime "…T00:00:00" → bỏ giờ giả.
    // Cột *_at (changed_at, resolved_at…) là thời điểm thật → giữ giờ
    const dateOnly =
      column.endsWith("_date") && DATE_TIME_RE.test(value) ? value.slice(0, 10) : value;
    // Ngày thuần không có giờ → không convert múi giờ
    if (DATE_ONLY_RE.test(dateOnly)) {
      const [y, m, d] = dateOnly.split("-");
      return `${d}/${m}/${y}`;
    }
    if (DATE_TIME_RE.test(value)) return formatDateTime(value);
    return value;
  }

  return JSON.stringify(value);
}

// Cột không hiển thị trong phần chi tiết
export const HIDDEN_AUDIT_COLUMNS = new Set(["id"]);

export const getAuditActorName = (log: { userId: string | null; userName: string | null }) => {
  if (log.userId == null) return "Hệ thống";
  return log.userName ?? `Người dùng #${shortId(log.userId)}`;
};

// Tóm tắt các cột bị đổi. insert/delete chứa mọi cột → không liệt kê (nhãn action đã nói rõ)
export function summarizeAuditChange(
  log: { action: AuditAction; entityType: string; changedFields: string[] },
  maxFields = 3,
): string | null {
  if (log.action !== "update") return null;
  const labels = (log.changedFields ?? [])
    .filter((c) => !HIDDEN_AUDIT_COLUMNS.has(c))
    .map((c) => getAuditFieldLabel(log.entityType, c));
  if (labels.length === 0) return null;
  const shown = labels.slice(0, maxFields).join(", ");
  const rest = labels.length - maxFields;
  return rest > 0 ? `Đổi: ${shown} +${rest}` : `Đổi: ${shown}`;
}

// Cột bị BE che giá trị → hiện thông điệp thay vì giá trị
const MASKED_AUDIT_COLUMNS: Record<string, Record<string, { insert: string; other: string }>> = {
  users: { password_hash: { insert: "Đã đặt mật khẩu", other: "Đã đổi mật khẩu" } },
};

export function getAuditMaskedText(entityType: string, column: string, action: AuditAction) {
  const masked = MASKED_AUDIT_COLUMNS[entityType]?.[column];
  if (!masked) return null;
  return action === "insert" ? masked.insert : masked.other;
}

