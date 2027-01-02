import { getApiError, getApiErrorStatus } from "@/utils/apiError";

// Mã lỗi luồng Danh mục → Dòng dịch vụ → Xe (spec service_catalog_fe.md §12)
const ERROR_MESSAGES: Record<string, string> = {
  FORBIDDEN: "Bạn không có quyền thực hiện thao tác này",
  SERVICE_NOT_FOUND: "Dịch vụ không tồn tại hoặc đã bị xóa",
  SERVICE_NAME_EXISTS: "Tên dịch vụ đã tồn tại",
  CONTRACT_NOT_ACTIVE: "Chỉ thao tác được khi hợp đồng đang hiệu lực",
  CONTRACT_NOT_FOUND: "Không tìm thấy hợp đồng",
  LINE_ITEM_NOT_FOUND: "Không tìm thấy dòng dịch vụ",
  LINE_ITEM_HAS_VEHICLES: "Dòng dịch vụ đã có xe, không thể xóa. Hãy gỡ xe trước",
  LINE_ITEM_VEHICLE_ON_SITE:
    "Dòng dịch vụ đã đủ số xe theo số lượng đã khai báo. Nếu có xe chờ thay, hãy dùng nút Gán xe thay thế ở xe đó",
  LINE_ITEM_QUANTITY_BELOW_VEHICLES: "Số lượng không được nhỏ hơn số xe chưa trả của dòng",
  INVALID_UNIT: "Đơn vị không thuộc danh sách đơn vị của dịch vụ",
  LINE_ITEM_VEHICLE_NOT_ALLOWED: "Dịch vụ này không còn cho phép gán xe",
  LINE_ITEM_DURATION_NOT_ALLOWED: "Dịch vụ này không tính theo thời gian, không nhập được thời gian",
  VEHICLE_NOT_FOUND: "Không tìm thấy xe",
  CONTRACT_VEHICLE_NOT_FOUND: "Không tìm thấy xe trong hợp đồng",
  INVALID_DATE_RANGE: "Ngày trả phải sau hoặc bằng ngày xuất bãi",
  VEHICLE_ALREADY_DEPLOYED: "Xe đã xuất bãi, không thể gỡ. Muốn kết thúc hãy đổi trạng thái xe về Trong bãi",
  VEHICLE_HAS_INCIDENTS: "Xe đã có sự cố ghi nhận, không thể gỡ",
  VEHICLE_NOT_DEPLOYED: "Chỉ ghi sự cố cho xe đã xuất bãi",
  VEHICLE_ALREADY_RETURNED: "Xe đã trả về bãi, không ghi được sự cố mới",
  REPLACEMENT_INCIDENT_EXISTS: "Lần giao này đã có sự cố thay xe",
  VEHICLE_NOT_ASSIGNABLE: "Xe hiện không đủ điều kiện để gán vào hợp đồng",
  REPLACEMENT_INVALID: "Xe được thay chưa đủ điều kiện để gán xe thay thế",
  VEHICLE_ALREADY_REPLACED: "Xe cũ đã có xe thay thế",
  CONTRACT_NUMBER_EXISTS: "Số hợp đồng đã tồn tại",
  ADDENDUM_NOT_FOUND: "Không tìm thấy phụ lục của hợp đồng này",
  ADDENDUM_HAS_LINE_ITEMS: "Phụ lục còn dòng dịch vụ, hãy xóa các dòng trước khi xóa phụ lục",
  AMOUNT_MISMATCH: "Tiền trước thuế + VAT lệch quá 1.000₫ so với tổng tiền",
  ADDENDUM_START_BEFORE_CONTRACT: "Ngày bắt đầu phụ lục không được trước ngày bắt đầu hợp đồng",
  // Hợp tác với công ty đối tác (docs-29122026-framework-contract §8)
  WORK_DAYS_NOT_ALLOWED: "Hợp đồng nguyên tắc với đối tác không nhập số ngày làm",
  CONTRACT_NOT_FRAMEWORK: "Chỉ thao tác được trong hợp đồng nguyên tắc",
  CUSTOMER_NOT_PARTNER: "Khách hàng này chưa được đánh dấu là đối tác",
  CUSTOMER_PARTNER_IN_USE: "Đối tác còn xe hoặc hóa đơn đối tác nên chưa bỏ đánh dấu được",
  CUSTOMER_CONTRACT_INVALID: "Hợp đồng khách không hợp lệ, vui lòng chọn hợp đồng khác",
  PARTNER_VEHICLE_NOT_ALLOWED: "Hợp đồng nguyên tắc với đối tác chỉ gán được xe của công ty",
  PAYMENT_REQUEST_NOT_FOUND: "Không tìm thấy đề nghị thanh toán",
  PARTNER_INVOICE_NOT_FOUND: "Không tìm thấy hóa đơn đối tác",
  PARTNER_VEHICLE_NOT_FOUND: "Không tìm thấy xe đối tác hoặc xe đã bị xóa",
  PARTNER_VEHICLE_SERIAL_EXISTS: "Số chế tạo đã có trong danh sách xe của đối tác này",
  PARTNER_VEHICLE_IN_USE: "Xe đang ở trong một hợp đồng, nhập ngày trả hoặc gỡ xe khỏi hợp đồng trước",
  CUSTOMER_NOT_FOUND: "Không tìm thấy khách hàng",
  CUSTOMER_INACTIVE: "Khách hàng đã ngừng hoạt động, vui lòng chọn khách hàng khác",
  // Báo giá + mẫu báo giá (docs/bao_gia_fe.md §9)
  QUOTATION_NOT_FOUND: "Không tìm thấy báo giá hoặc báo giá đã bị xóa",
  QUOTATION_NUMBER_EXISTS: "Số báo giá vừa bị trùng do có người tạo cùng lúc. Vui lòng bấm Lưu lại",
  TEMPLATE_NOT_FOUND: "Không tìm thấy mẫu báo giá, vui lòng chọn mẫu khác",
  TEMPLATE_DELETED: "Mẫu báo giá đã bị xóa, vui lòng chọn mẫu khác",
  TEMPLATE_NAME_EXISTS: "Tên mẫu báo giá đã tồn tại",
  TEMPLATE_INVALID: "File mẫu không hợp lệ",
  TEMPLATE_RENDER_FAILED: "Không sinh được file từ mẫu này, vui lòng kiểm tra lại mẫu",
  QUOTATION_FILE_NOT_GENERATED: "Sinh file trước khi tạo link",
};

// Các mã này phụ thuộc ngữ cảnh → ưu tiên message BE
// (VEHICLE_ALREADY_IN_CONTRACT: xe có thể đang ở dòng khác của chính HĐ này hoặc HĐ khác)
const PREFER_SERVER_MESSAGE = new Set([
  "VALIDATION_ERROR",
  "VEHICLE_ALREADY_IN_CONTRACT",
  "INVALID_UNIT",
  "VEHICLE_NOT_ASSIGNABLE",
  "REPLACEMENT_INVALID",
  // Có 2 ngữ cảnh (sửa phụ lục / sửa ngày bắt đầu HĐ) → message BE nói đúng ngày nào
  "ADDENDUM_START_BEFORE_CONTRACT",
]);

const STATUS_MESSAGES: Record<number, string> = {
  400: "Dữ liệu gửi lên không hợp lệ",
  403: "Bạn không có quyền thực hiện thao tác này",
  404: "Không tìm thấy dữ liệu",
};

export function getServiceErrorMessage(err: unknown): string {
  const { code, message, details } = getApiError(err);
  const status = getApiErrorStatus(err);
  // details[] nêu đúng ô sai, cụ thể hơn message chung (dùng cho chỗ chỉ có toast, không có ô để gắn lỗi)
  if (details?.length) return details[0].message;
  if (code && PREFER_SERVER_MESSAGE.has(code) && message) return message;
  return (
    (code ? ERROR_MESSAGES[code] : undefined) ??
    message ??
    (status ? STATUS_MESSAGES[status] : undefined) ??
    "Có lỗi xảy ra"
  );
}
