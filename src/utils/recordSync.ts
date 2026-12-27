import { createLineItem, deleteLineItem, updateLineItem } from "@/api/contracts.api";
import { getApiErrorMessage, isConcurrentUpdateError } from "@/utils/apiError";
import { buildVehicleFillBody, type VehicleFillBody } from "@/utils/vehicleFill";
import type { UpdateLineItemInput } from "@/types/contract.types";
import type { RecordSyncResult, SyncField, SyncLine, SyncLineSnapshot } from "@/types/sync.types";

// Đồng bộ dữ liệu từ file (AI) — logic dùng chung cho HĐ, phụ lục, BBNT, hóa đơn, bảo hiểm, kiểm định, lý lịch xe.
// Khóa lựa chọn: `f:<field>` cho field, `l:<index>` cho dòng dịch vụ.

export const fieldKey = (field: string) => `f:${field}`;
export const lineKey = (index: number) => `l:${index}`;

export const isFieldSelectable = (f: SyncField) => f.status === "changed" && f.applicable;
export const isLineSelectable = (line: SyncLine) => line.applicable && line.status !== "unchanged";

/** Field cùng nhóm với `f` (kể cả chính nó); không có nhóm → chỉ mình nó */
export const groupMembers = (fields: SyncField[], f: SyncField) =>
  f.group ? fields.filter((x) => x.group === f.group) : [f];

/**
 * Tick sẵn: field changed + applicable + không cần kiểm tra lại; dòng changed / added áp dụng được và không cần
 * kiểm tra lại. Dòng removed luôn bỏ tick (xóa dòng là thao tác rủi ro). Nhóm: tick cả nhóm khi mọi thành viên
 * đã đổi đều tick được.
 */
export function defaultSyncSelection(result: RecordSyncResult): Set<string> {
  const keys = new Set<string>();
  if (!result.canApply) return keys;
  for (const f of result.fields) {
    if (!isFieldSelectable(f)) continue;
    const members = groupMembers(result.fields, f).filter((m) => m.status === "changed");
    if (members.every((m) => isFieldSelectable(m) && !m.needsReview)) keys.add(fieldKey(f.field));
  }
  (result.lineItems ?? []).forEach((line, i) => {
    if ((line.status === "changed" || line.status === "added") && line.applicable && !line.needsReview) {
      keys.add(lineKey(i));
    }
  });
  return keys;
}

/** Đảo tick 1 field — field có nhóm thì cả nhóm (các thành viên đã đổi) đi cùng nhau */
export function toggleSyncField(result: RecordSyncResult, selected: Set<string>, f: SyncField): Set<string> {
  const next = new Set(selected);
  const keys = groupMembers(result.fields, f)
    .filter(isFieldSelectable)
    .map((m) => fieldKey(m.field));
  const on = !keys.every((k) => next.has(k));
  for (const k of keys) {
    if (on) next.add(k);
    else next.delete(k);
  }
  return next;
}

/**
 * Body PUT từ các field đã tick, giá trị lấy từ `fromFile`. Nhóm đã tick → gửi cả nhóm trong cùng request
 * (kể cả thành viên không đổi) để BE kiểm tra khớp tiền trên đúng bộ giá trị trong file.
 */
export function pickSyncFieldValues(result: RecordSyncResult | null, selected: Set<string>) {
  const body: Record<string, string | number> = {};
  for (const f of result?.fields ?? []) {
    if (!selected.has(fieldKey(f.field))) continue;
    for (const m of groupMembers(result!.fields, f)) {
      if (m.fromFile !== undefined) body[m.field] = m.fromFile;
    }
  }
  return body;
}

// ─── Tiền (HĐ / phụ lục) ─────────────────────────────────────────────────────

const round2 = (n: number) => Math.round(n * 100) / 100;

const calcLineTotal = (s: { unitPrice?: number | null; quantity?: number; duration?: number }) =>
  round2((s.unitPrice ?? 0) * (s.quantity ?? 0) * (s.duration ?? 1));

/** Giá trị dòng sau khi sửa: field trong changedFields lấy từ file, còn lại giữ như hệ thống */
function mergedLine(line: SyncLine): SyncLineSnapshot | undefined {
  if (!line.current || !line.fromFile) return undefined;
  const merged: SyncLineSnapshot = { ...line.current };
  for (const f of line.changedFields) {
    if (f === "unit") merged.unit = line.fromFile.unit;
    else merged[f] = line.fromFile[f] ?? undefined;
  }
  return merged;
}

export interface SyncTotalsPreview {
  subtotal?: number;
  taxAmount?: number;
  totalAmount?: number;
}

/**
 * Tổng dự kiến theo đúng các mục đang tick (`afterApply` của BE tính cho mọi mục áp dụng được, không theo lựa chọn).
 * Công thức của BE: lineTotal = unitPrice × quantity × (duration ?? 1), làm tròn 2 số lẻ; tax = round(subtotal × vatRate / 100, 2).
 * Tính chênh lệch trên `totals.current.subtotal` để khỏi phụ thuộc dữ liệu đang có ở FE.
 */
export function computeSyncTotals(result: RecordSyncResult, selected: Set<string>): SyncTotalsPreview | null {
  if (!result.totals) return null;
  // Tạm tính hiện tại bị ẩn theo vai trò → không có gốc để tính "Sau áp dụng"
  if (result.totals.current.subtotal == null) return {};
  let subtotal = result.totals.current.subtotal;
  // Đơn giá / thành tiền dòng hiện tại bị che (null) → không tính được phần chênh lệch của dòng đó, đừng coi là 0
  const lines = result.lineItems ?? [];
  const missingCurrentPrice = lines.some(
    (line, i) =>
      selected.has(lineKey(i)) &&
      (line.status === "removed" || line.status === "changed") &&
      line.current != null &&
      line.current.lineTotal == null &&
      line.current.unitPrice == null,
  );
  if (missingCurrentPrice) return {};
  (result.lineItems ?? []).forEach((line, i) => {
    if (!selected.has(lineKey(i))) return;
    const currentTotal = line.current ? (line.current.lineTotal ?? calcLineTotal(line.current)) : 0;
    if (line.status === "removed") subtotal -= currentTotal;
    else if (line.status === "added" && line.fromFile) subtotal += calcLineTotal(line.fromFile);
    else if (line.status === "changed") {
      const merged = mergedLine(line);
      if (merged) subtotal += calcLineTotal(merged) - currentTotal;
    }
  });
  subtotal = round2(subtotal);
  const vatRate = result.totals.vatRate;
  if (vatRate == null) return { subtotal };
  const taxAmount = round2((subtotal * vatRate) / 100);
  return { subtotal, taxAmount, totalAmount: round2(subtotal + taxAmount) };
}

// ─── Áp dụng ─────────────────────────────────────────────────────────────────

export interface SyncLineFailure {
  label: string;
  message: string;
}

export type SyncApplyOutcome =
  | { ok: true; failures: SyncLineFailure[] }
  /** Bước PUT bản ghi lỗi → dừng, không làm các dòng */
  | { ok: false; error: unknown; concurrent: boolean };

const describeLine = (line: SyncLine) => {
  const s = line.current ?? line.fromFile;
  const action = line.status === "removed" ? "Xóa" : line.status === "added" ? "Thêm" : "Sửa";
  return `${action} dòng "${s?.serviceName ?? "—"}"`;
};

function buildLineUpdate(line: SyncLine): UpdateLineItemInput {
  const body: UpdateLineItemInput = {};
  const file = line.fromFile;
  if (!file) return body;
  for (const f of line.changedFields) {
    if (f === "unit") body.unit = file.unit;
    else if (f === "quantity" && file.quantity != null) body.quantity = file.quantity;
    else if (f === "unitPrice" && file.unitPrice != null) body.unitPrice = file.unitPrice;
    // File không ghi thời gian mà hệ thống có → 0 = bỏ thời gian (PUT không nhận null để xóa)
    else if (f === "duration") body.duration = file.duration ?? 0;
  }
  return body;
}

/**
 * Xóa → sửa → thêm dòng đã tick, gọi tuần tự (mỗi lần ghi dòng BE tính lại tổng tiền — song song dễ dính 409).
 * Dòng lỗi vẫn làm tiếp, trả về danh sách lỗi. `addendumId`: dòng thêm mới thuộc phụ lục — thiếu thì dòng vào HĐ gốc.
 */
async function applyLineChanges(
  contractId: string,
  lines: SyncLine[],
  selected: Set<string>,
  addendumId?: string,
): Promise<SyncLineFailure[]> {
  const failures: SyncLineFailure[] = [];
  const picked = lines.filter((_, i) => selected.has(lineKey(i)));
  const run = async (line: SyncLine, call: () => Promise<unknown>) => {
    try {
      await call();
    } catch (error) {
      failures.push({ label: describeLine(line), message: getApiErrorMessage(error, "Không áp dụng được") });
    }
  };

  for (const line of picked.filter((l) => l.status === "removed" && l.lineItemId)) {
    await run(line, () => deleteLineItem(contractId, line.lineItemId!));
  }
  for (const line of picked.filter((l) => l.status === "changed" && l.lineItemId)) {
    const update = buildLineUpdate(line);
    if (Object.keys(update).length === 0) continue;
    await run(line, () => updateLineItem(contractId, line.lineItemId!, update));
  }
  for (const line of picked.filter((l) => l.status === "added" && l.fromFile)) {
    const f = line.fromFile!;
    if (f.quantity == null || f.unitPrice == null) {
      failures.push({ label: describeLine(line), message: "File thiếu đơn giá hoặc số lượng" });
      continue;
    }
    await run(line, () =>
      createLineItem(contractId, {
        ...(addendumId ? { addendumId } : {}),
        serviceId: f.serviceId,
        unit: f.unit,
        quantity: f.quantity!,
        unitPrice: f.unitPrice!,
        // Không có duration trong file thì không gửi key
        ...(f.duration != null ? { duration: f.duration } : {}),
        ...(f.note ? { note: f.note } : {}),
      }),
    );
  }
  return failures;
}

/**
 * Áp dụng theo thứ tự spec: PUT bản ghi (field đã tick + `documentId` khi file mới chưa gắn — gửi cả khi không tick
 * field nào) → nếu có dòng dịch vụ: xóa → sửa → thêm. PUT lỗi thì dừng; lỗi từng dòng thì gom lại.
 */
export async function applyRecordSync({
  result,
  selected,
  documentId,
  update,
  lines,
  vehicleFill,
}: {
  result: RecordSyncResult | null;
  selected: Set<string>;
  documentId?: string;
  update: (body: Record<string, string | number>) => Promise<unknown>;
  /** HĐ / phụ lục: nơi ghi dòng dịch vụ */
  lines?: { contractId: string; addendumId?: string };
  /** Kiểm định: thông số xe đã tick → `PUT /vehicles/{id}` sau khi lưu bản ghi. Lỗi gom vào `failures` như dòng */
  vehicleFill?: { selected: Set<string>; update: (body: VehicleFillBody) => Promise<unknown> };
}): Promise<SyncApplyOutcome> {
  const body: Record<string, string | number> = pickSyncFieldValues(result, selected);
  if (documentId) body.documentId = documentId;

  if (Object.keys(body).length > 0) {
    try {
      await update(body);
    } catch (error) {
      return { ok: false, error, concurrent: isConcurrentUpdateError(error) };
    }
  }

  const failures =
    lines && result?.lineItems?.length
      ? await applyLineChanges(lines.contractId, result.lineItems, selected, lines.addendumId)
      : [];

  // Độc lập với bản ghi: bản ghi đã lưu thì lỗi ở đây chỉ báo, không coi là thất bại cả lượt
  if (vehicleFill) {
    const vehicleBody = buildVehicleFillBody(result?.vehicleFill, vehicleFill.selected);
    if (Object.keys(vehicleBody).length > 0) {
      try {
        await vehicleFill.update(vehicleBody);
      } catch (error) {
        failures.push({
          label: "Bổ sung thông tin xe",
          message: getApiErrorMessage(error, "Không cập nhật được thông tin xe"),
        });
      }
    }
  }
  return { ok: true, failures };
}
