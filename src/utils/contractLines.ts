import { formatCurrency } from "@/utils/format";
import { HIDDEN_VALUE_MASK } from "@/constants/hiddenFields";
import type { ContractVehicle, LineItem } from "@/types/contract.types";

// Diễn giải lineTotal = unitPrice × quantity × (duration ?? 1). `unit` là đơn vị của đơn giá:
// có duration thì unit đi với thời gian, còn quantity là số xe (dòng thuê xe) hoặc số lần.
// VD: "8.000.000 ₫/Tháng × 2 xe × 1 Tháng", "1.600.000 ₫/Chuyến × 2 Chuyến".
// Đơn giá bị ẩn theo vai trò (`hidePrice`) → thay phần giá bằng "******": "******/Chuyến × 2 Chuyến".
// Đơn giá null mà không bị ẩn (dữ liệu thiếu) → bỏ phần giá.
export function formatLineCalculation(line: LineItem, hidePrice = false): string {
  const price = hidePrice
    ? `${HIDDEN_VALUE_MASK}/${line.unit} × `
    : line.unitPrice != null
      ? `${formatCurrency(line.unitPrice)}/${line.unit} × `
      : "";
  if (line.service.allowVehicle) {
    const time = line.duration != null ? ` × ${line.duration} ${line.unit}` : "";
    return `${price}${line.quantity} xe${time}`;
  }
  if (line.duration != null) {
    return `${price}${line.quantity} lần × ${line.duration} ${line.unit}`;
  }
  return `${price}${line.quantity} ${line.unit}`;
}

// Số ngày của 1 đơn vị thời gian. `unit` là văn bản tự do → so theo tên đã bỏ dấu; đơn vị khác (giờ, chuyến, lần…) → không đề xuất
const UNIT_DAYS: Record<string, number> = { ngay: 1, tuan: 7, thang: 30, nam: 365 };

const foldUnit = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .trim()
    .toLowerCase();

// Đề xuất "Số ngày làm" khi gán xe: thời lượng dòng × số ngày của đơn vị (1 Tháng → 30, 2 Tuần → 14, 2,1 Ngày → 3).
// Cùng quy ước với {{thoi_gian_du_kien}} của BE (QuotationRules.ExpectedRentalDays, bao_gia_be.md §3): làm tròn LÊN,
// dòng không có duration thì không đề xuất. Đổi quy ước phải báo BE sửa cùng lúc.
// Chỉ là gợi ý để người dùng sửa; xe thay thế chỉ làm phần còn lại nên không dùng cho trường hợp đó.
// Trả undefined khi không có duration hoặc đơn vị không phải thời gian.
export function suggestWorkDays(line: Pick<LineItem, "unit" | "duration">): number | undefined {
  if (line.duration == null) return undefined;
  const perUnit = UNIT_DAYS[foldUnit(line.unit)];
  if (!perUnit) return undefined;
  // Bỏ sai số dấu phẩy động trước khi làm tròn lên (1.1 × 30 = 33.000000000000004 → phải ra 33, không phải 34)
  const days = Math.ceil(Math.round(line.duration * perUnit * 1e6) / 1e6);
  // BE giới hạn workDays 0–3650
  return days >= 1 && days <= 3650 ? days : undefined;
}

// View model FE tự dựng: nối lineItems[] và vehicles[] (BE trả phẳng, tách rời) qua lineItemId
export interface LineView extends LineItem {
  /** Mọi lần giao của dòng, giữ nguyên thứ tự BE trả (deployDate tăng dần, chưa xuất bãi ở cuối). id là uuid — không sort theo id */
  deployments: ContractVehicle[];
  /** Một lần giao chưa trả để tương thích các UI cũ; dòng có thể có nhiều xe chưa trả. */
  current?: ContractVehicle;
  currentDeployments: ContractVehicle[];
}

export function buildLineViews(lines: LineItem[], cvs: ContractVehicle[]): LineView[] {
  return [...lines]
    // sort ổn định: cùng sortOrder thì giữ thứ tự BE (BE đã xếp sortOrder rồi tới thứ tự tạo)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((li) => {
      const deployments = cvs.filter((v) => v.lineItemId === li.id);
      const currentDeployments = deployments.filter((v) => !v.returnDate);
      return { ...li, deployments, current: currentDeployments[0], currentDeployments };
    });
}

// Trạng thái thay xe của một dòng. Lần giao chiếm chỗ khi chưa được thay, và chưa trả hoặc đã có sự cố
// replacement (giữ chỗ cho xe sắp thay). Xe thay thế nhận lại đúng chỗ của xe bị thay.
export function getLineSlots(deployments: ContractVehicle[], replacementIncidentCvIds: Set<string>) {
  const replacedIds = new Set(
    deployments.map((d) => d.replacesContractVehicleId).filter((id): id is string => id != null),
  );
  const occupied = deployments.filter(
    (d) => !replacedIds.has(d.id) && (!d.returnDate || replacementIncidentCvIds.has(d.id)),
  ).length;
  // Gán xe thay thế được: đã xuất bãi, có sự cố replacement, chưa được thay (không cần xe cũ đã trả)
  const awaitingIds = new Set(
    deployments
      .filter((d) => !!d.deployDate && replacementIncidentCvIds.has(d.id) && !replacedIds.has(d.id))
      .map((d) => d.id),
  );
  return { occupied, replacedIds, awaitingIds };
}

// lineItems của HĐ gồm cả dòng gốc lẫn dòng phụ lục → tách theo addendumId (không có = dòng gốc)
export function splitLinesByAddendum<T extends LineItem>(lines: T[]) {
  const base: T[] = [];
  const byAddendum = new Map<string, T[]>();
  for (const li of lines) {
    if (li.addendumId == null) {
      base.push(li);
    } else {
      const group = byAddendum.get(li.addendumId) ?? [];
      group.push(li);
      byAddendum.set(li.addendumId, group);
    }
  }
  return { base, byAddendum };
}
