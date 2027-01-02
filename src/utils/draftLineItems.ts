import type { QueryClient } from "@tanstack/react-query";
import {
  hasAtMost2Decimals,
  LINE_AMOUNT_MAX,
  LINE_QUANTITY_MAX,
  LINE_QUANTITY_MAX_MESSAGE,
  LINE_TOTAL_MAX_MESSAGE,
  MAX_2_DECIMALS_MESSAGE,
  UNIT_PRICE_MAX_MESSAGE,
} from "@/constants/inputLimits";
import { getServiceErrorMessage } from "@/constants/serviceErrors";
import { applyApiErrors, getApiError } from "@/utils/apiError";
import { PARTNER_QUICK_ADD_OPEN_MESSAGE } from "@/utils/partnerVehicle";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { CreateContractLineItemInput, ExtractedLineItem } from "@/types/contract.types";
import type { QuotationLineInput, QuotationLineItem } from "@/types/quotation.types";

// Nháp dòng dịch vụ + xe, dùng chung cho form Tạo hợp đồng, form Thêm phụ lục và form Soạn/Sửa báo giá
// (cùng gửi `lineItems[]`, BE trả cùng mã lỗi + field `lineItems[i]...`; báo giá không có xe).
// Phần giao diện: pages/contracts/components/DraftLineItems.tsx

export interface VehicleDraft {
  /** Id xe công ty, hoặc id xe đối tác khi có `partner` */
  vehicle_id: string;
  /** Xe đối tác: tên đối tác (hiển thị). Không có = xe công ty */
  partner?: string;
  /** Ngày giao, chỉ xe đối tác (xe công ty BE tự ghi khi xe chuyển sang Đang cho thuê) */
  deploy_date?: string;
  /** Chỉ để hiển thị trong form (danh sách xe lọc phía BE nên xe đã chọn có thể không còn trong trang kết quả) — không gửi lên BE */
  label?: string;
  work_days: number;
  note: string;
}

export interface LineItemDraft {
  _key: string; // local unique key
  /** Dòng đã lưu (chỉ dùng khi sửa báo giá — PUT gửi kèm id để BE sửa thay vì thêm mới) */
  id?: string;
  service_id: string | null;
  service_name: string;
  unit: string;
  // Dịch vụ cho phép gán xe (allowVehicle) — chỉ dòng này mới chọn được xe
  allow_vehicle: boolean;
  // Dịch vụ cho nhập thời gian (allowDuration). false → ẩn ô Thời gian, không gửi duration;
  // riêng dòng báo giá đã lưu còn duration cũ thì hiện chỉ đọc và gửi lại đúng giá trị đó (BE chấp nhận)
  allow_duration: boolean;
  unit_price: number | undefined;
  quantity: number | undefined;
  duration: number | undefined;
  // Dòng thuê xe chọn tối đa quantity xe; AI không tự chọn xe.
  vehicles: VehicleDraft[];
  /** Khối "Thêm xe đối tác" của dòng đang mở → chặn lưu. Chỉ dùng trong form, không gửi lên BE */
  partner_quick_add_open?: boolean;
  // Ghi chú dòng (BE `note`, ≤ 500) — BE không có field description riêng cho dòng
  note: string;
}

/** _key của dòng → { "unit" | "vehicles[0].vehicleId"… → message } */
export type LineErrors = Record<string, Record<string, string>>;

// ─── Helpers ──────────────────────────────────────────────────────────────────
// Lỗi BE theo dòng: `lineItems[1].unit`, `lineItems[0].vehicles[1].vehicleId`
const LINE_ERROR_FIELD =
  /^lineItems\[(\d+)\]\.(serviceId|unit|unitPrice|quantity|duration|note|vehicles\[\d+\]\.(?:vehicleId|partnerVehicleId|deployDate|workDays))$/;

export function createEmptyLineDraft(): LineItemDraft {
  return {
    _key: crypto.randomUUID(),
    service_id: null,
    service_name: "",
    unit: "",
    allow_vehicle: false,
    allow_duration: false,
    unit_price: undefined,
    quantity: 1,
    duration: undefined,
    vehicles: [],
    note: "",
  };
}

/** Dòng AI đọc được (đã khớp danh mục, chưa có xe) → nháp để người dùng chỉnh + gán xe */
export function draftsFromExtract(items: ExtractedLineItem[]): LineItemDraft[] {
  return items.map((item) => ({
    _key: crypto.randomUUID(),
    service_id: item.serviceId,
    service_name: item.serviceName,
    unit: item.unit,
    allow_vehicle: item.allowVehicle,
    allow_duration: item.allowDuration,
    unit_price: item.unitPrice,
    quantity: item.quantity,
    // BE đã trả null cho dịch vụ tắt cờ; lọc thêm phòng dữ liệu lệch
    duration: item.allowDuration ? item.duration : undefined,
    vehicles: [],
    note: item.note ?? "",
  }));
}

export function getDraftTotal(lines: LineItemDraft[]): number {
  return lines.reduce(
    (sum, li) => sum + (li.unit_price ?? 0) * (li.quantity ?? 0) * (li.duration ?? 1),
    0,
  );
}

/** Trả message lỗi đầu tiên (để toast) hoặc null nếu hợp lệ */
export function validateLineDrafts(lines: LineItemDraft[]): string | null {
  // Dòng chưa chọn dịch vụ sẽ bị bỏ qua khi gửi → chặn để không mất dữ liệu âm thầm
  if (lines.some((li) => li.service_id === null)) {
    return "Vui lòng chọn dịch vụ cho mọi dòng hoặc xóa dòng trống";
  }
  // BE: unitPrice > 0, quantity > 0
  if (lines.some((li) => !((li.unit_price ?? 0) > 0) || !((li.quantity ?? 0) > 0))) {
    return "Đơn giá và số lượng của dòng dịch vụ phải lớn hơn 0";
  }
  if (lines.some((li) => li.allow_vehicle && !Number.isInteger(li.quantity))) {
    return "Số lượng của dòng thuê xe phải là số nguyên";
  }
  if (lines.some((li) => li.vehicles.length > (li.quantity ?? 0))) {
    return "Số xe được chọn không được vượt quá số lượng của dòng";
  }
  if (
    lines.some((li) =>
      li.vehicles.some(
        (v) => !Number.isInteger(v.work_days) || v.work_days < 0 || v.work_days > 3650,
      ),
    )
  ) {
    return "Số ngày làm của xe phải là số nguyên từ 0 đến 3650";
  }
  if (lines.some((li) => li.partner_quick_add_open)) return PARTNER_QUICK_ADD_OPEN_MESSAGE;
  return null;
}

/** Giới hạn số của BE (`constants/inputLimits.ts`), lỗi gắn vào đúng ô. null = hợp lệ. Gọi sau `validateLineDrafts` */
export function validateLineLimits(lines: LineItemDraft[]): LineErrors | null {
  const errors: LineErrors = {};
  for (const li of lines) {
    const line: Record<string, string> = {};
    const [price, quantity, duration] = [li.unit_price ?? 0, li.quantity ?? 0, li.duration ?? 1];
    if (quantity > LINE_QUANTITY_MAX) line.quantity = LINE_QUANTITY_MAX_MESSAGE;
    else if (!hasAtMost2Decimals(quantity)) line.quantity = MAX_2_DECIMALS_MESSAGE;
    if (!hasAtMost2Decimals(duration)) line.duration = MAX_2_DECIMALS_MESSAGE;
    if (price > LINE_AMOUNT_MAX) line.unitPrice = UNIT_PRICE_MAX_MESSAGE;
    else if (!hasAtMost2Decimals(price)) line.unitPrice = MAX_2_DECIMALS_MESSAGE;
    else if (price * quantity * duration > LINE_AMOUNT_MAX) line.unitPrice = LINE_TOTAL_MAX_MESSAGE;
    if (Object.keys(line).length) errors[li._key] = line;
  }
  return Object.keys(errors).length ? errors : null;
}

/** Nháp → `lineItems[]` của POST /contracts và POST /contracts/{id}/addendums */
// HĐ nguyên tắc với đối tác (`partnerFramework`): không gửi số ngày làm (400 WORK_DAYS_NOT_ALLOWED) và không có xe đối tác
export function buildLineItemsPayload(
  lines: LineItemDraft[],
  partnerFramework = false,
): CreateContractLineItemInput[] {
  return lines.map((li, index) => ({
    serviceId: li.service_id!,
    unitPrice: li.unit_price!,
    quantity: li.quantity!,
    unit: li.unit,
    ...(li.duration != null ? { duration: li.duration } : {}),
    sortOrder: index,
    ...(li.note.trim() ? { note: li.note.trim() } : {}),
    ...(li.allow_vehicle && li.vehicles.length > 0
      ? {
          vehicles: li.vehicles.map((vehicle) => ({
            ...(vehicle.partner != null
              ? {
                  partnerVehicleId: vehicle.vehicle_id,
                  ...(vehicle.deploy_date ? { deployDate: vehicle.deploy_date } : {}),
                }
              : { vehicleId: vehicle.vehicle_id }),
            ...(partnerFramework ? {} : { workDays: vehicle.work_days }),
            ...(vehicle.note.trim() ? { note: vehicle.note.trim() } : {}),
          })),
        }
      : {}),
  }));
}

/** Nháp → `lineItems[]` của POST/PUT /quotations — không có xe, giữ `id` của dòng đã lưu */
export function buildQuotationLinesPayload(lines: LineItemDraft[]): QuotationLineInput[] {
  return lines.map((li, index) => ({
    ...(li.id != null ? { id: li.id } : {}),
    serviceId: li.service_id!,
    unitPrice: li.unit_price!,
    quantity: li.quantity!,
    unit: li.unit,
    ...(li.duration != null ? { duration: li.duration } : {}),
    sortOrder: index,
    ...(li.note.trim() ? { note: li.note.trim() } : {}),
  }));
}

/** Dòng của báo giá đã lưu → nháp để điền form Sửa báo giá (theo sortOrder) */
export function draftsFromQuotationLines(items: QuotationLineItem[]): LineItemDraft[] {
  return [...items]
    .sort((a, b) => a.sortOrder - b.sortOrder) // ổn định: cùng sortOrder giữ thứ tự BE
    .map((item) => ({
      _key: crypto.randomUUID(),
      id: item.id,
      service_id: item.service.id,
      service_name: item.service.name,
      unit: item.unit,
      allow_vehicle: item.service.allowVehicle,
      allow_duration: item.service.allowDuration,
      // Giá bị che → null: để trống (undefined), người dùng nhập lại — không điền 0
      unit_price: item.unitPrice ?? undefined,
      quantity: item.quantity,
      duration: item.duration,
      vehicles: [],
      note: item.note ?? "",
    }));
}

/**
 * Lỗi BE của form có dòng dịch vụ: `lineItems[i].…` gắn vào đúng dòng, field khác vào ô form qua `formFields`.
 * Map theo `details[].field`, không theo HTTP status. Xe vừa chọn không còn gán được → làm mới danh sách xe.
 * `setFormError` nhận tên ô form (đã map).
 */
export function applyLineItemApiErrors(
  err: unknown,
  lineItems: LineItemDraft[],
  setFormError: (name: string, error: { type: string; message: string }) => void,
  formFields: readonly string[] | Readonly<Record<string, string>>,
  queryClient: QueryClient,
): { lineErrors: LineErrors; mapped: boolean } {
  const lineErrors: LineErrors = {};
  const mapped = applyApiErrors(
    err,
    (name: string, { message }) => {
      const line = LINE_ERROR_FIELD.exec(name);
      if (!line) {
        setFormError(name, { type: "server", message });
        return;
      }
      const key = lineItems[Number(line[1])]._key;
      lineErrors[key] = { ...lineErrors[key], [line[2]]: message };
    },
    (field) => {
      const line = LINE_ERROR_FIELD.exec(field);
      if (line) return lineItems[Number(line[1])] ? field : undefined;
      if (Array.isArray(formFields)) return formFields.includes(field) ? field : undefined;
      return (formFields as Readonly<Record<string, string>>)[field];
    },
    getServiceErrorMessage(err),
  );
  // Xe vừa chọn không còn gán được → làm mới dropdown để chọn xe khác
  const { code } = getApiError(err);
  if (
    code === "VEHICLE_NOT_ASSIGNABLE" ||
    code === "VEHICLE_ALREADY_IN_CONTRACT" ||
    code === "PARTNER_VEHICLE_NOT_FOUND"
  ) {
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.vehicles.all });
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.partnerVehiclesAll });
  }
  return { lineErrors, mapped };
}

