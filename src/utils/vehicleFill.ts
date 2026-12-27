import { formatSyncNumber } from "@/utils/syncFormat";
import type { VehicleFill, VehicleFillField, VehicleFillItem } from "@/types/sync.types";

// Bổ sung thông tin xe từ file kiểm định (đăng kiểm): BE đề xuất trường xe đang trống, FE cho tick rồi gửi
// `PUT /vehicles/{id}` chỉ với trường đã tick (lấy thẳng `fromFile`, cùng tên + đơn vị với body). Lời gọi này độc lập
// với việc lưu kiểm định. Dùng ở modal Thêm kiểm định và dialog đồng bộ khi thay file kiểm định.

export const VEHICLE_FILL_META: Record<VehicleFillField, { label: string; unit: string }> = {
  workHeight: { label: "Chiều cao làm việc", unit: "m" },
  platformHeight: { label: "Chiều cao sàn", unit: "m" },
  capacity: { label: "Tải trọng", unit: "kg" },
  occupancy: { label: "Số người", unit: "người" },
  liftingSpeed: { label: "Tốc độ nâng", unit: "m/s" },
  travelingSpeed: { label: "Tốc độ di chuyển", unit: "km/h" },
};

const FIELD_ORDER = Object.keys(VEHICLE_FILL_META) as VehicleFillField[];

export const formatVehicleFillValue = (item: VehicleFillItem) => formatSyncNumber(item.fromFile);

export const vehicleFillLabel = (field: string) => VEHICLE_FILL_META[field as VehicleFillField]?.label ?? field;
export const vehicleFillUnit = (field: string) => VEHICLE_FILL_META[field as VehicleFillField]?.unit ?? "";

export const isVehicleFillSelectable = (fill: VehicleFill, item: VehicleFillItem) =>
  fill.canApply && item.applicable && item.fromFile != null;

/** Thứ tự cố định theo độ quan trọng (chiều cao trước), field lạ BE thêm sau thì để cuối */
export function sortVehicleFillItems(items: VehicleFillItem[]) {
  const rank = (f: string) => {
    const i = FIELD_ORDER.indexOf(f as VehicleFillField);
    return i === -1 ? FIELD_ORDER.length : i;
  };
  return [...items].sort((a, b) => rank(a.field) - rank(b.field));
}

/** Tick sẵn mọi trường áp dụng được, trừ trường BE đánh dấu cần kiểm tra lại */
export function defaultVehicleFillSelection(fill?: VehicleFill | null): Set<string> {
  const keys = new Set<string>();
  if (!fill) return keys;
  for (const item of fill.fields) {
    if (isVehicleFillSelectable(fill, item) && !item.needsReview) keys.add(item.field);
  }
  return keys;
}

export type VehicleFillBody = Partial<Record<VehicleFillField, number>>;

/** Body `PUT /vehicles/{id}` — chỉ trường đã tick, rỗng = không gọi */
export function buildVehicleFillBody(fill: VehicleFill | null | undefined, selected: Set<string>): VehicleFillBody {
  const body: VehicleFillBody = {};
  if (!fill) return body;
  for (const item of fill.fields) {
    if (selected.has(item.field) && isVehicleFillSelectable(fill, item)) body[item.field] = item.fromFile;
  }
  return body;
}

/** Có gì để hiện không: có đề xuất hoặc có lý do bị chặn. Không đề xuất gì (xe đã đủ thông số) → ẩn cả khối */
export const hasVehicleFillContent = (fill?: VehicleFill | null) =>
  !!fill && (fill.fields.length > 0 || !!fill.blockedReason);
