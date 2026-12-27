import { AlertTriangle, CheckCircle2, FileSearch, Truck } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { ExtractWarnings } from "@/components/shared/DocumentExtractButton";
import { cn } from "@/lib/utils";
import {
  formatVehicleFillValue,
  hasVehicleFillContent,
  isVehicleFillSelectable,
  sortVehicleFillItems,
  vehicleFillLabel,
  vehicleFillUnit,
} from "@/utils/vehicleFill";
import type { VehicleFill } from "@/types/sync.types";

/**
 * Khối "Bổ sung thông tin xe" — đề xuất thông số xe đang trống đọc từ file kiểm định (đăng kiểm), mỗi thông số 1 ô
 * tick. Chỉ hiển thị + giữ lựa chọn; nơi dùng tự gọi `PUT /vehicles/{id}` khi lưu (`buildVehicleFillBody`).
 * Không có đề xuất và không bị chặn (xe đã đủ thông số) → không render gì.
 */
export function VehicleFillSection({
  fill,
  selected,
  onChange,
  disabled,
  applyLabel,
}: {
  fill: VehicleFill | null | undefined;
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  disabled?: boolean;
  /** Tên nút lưu của dialog, dùng trong câu hướng dẫn: "Lưu", "Áp dụng" */
  applyLabel: string;
}) {
  if (!fill || !hasVehicleFillContent(fill)) return null;

  // Bị chặn: số chế tạo trong file khác xe (nhiều khả năng nhầm file) hoặc không đọc được số chế tạo
  if (!fill.canApply || fill.fields.length === 0) {
    const mismatch = fill.blockedCode === "VEHICLE_SERIAL_MISMATCH";
    return (
      <div
        className={cn(
          "flex shrink-0 items-start gap-2.5 rounded-lg border px-3 py-2.5",
          mismatch ? "border-warning/30 bg-warning-light" : "border-border bg-bg-page",
        )}
      >
        {mismatch ? (
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warning" />
        ) : (
          <FileSearch size={16} className="mt-0.5 shrink-0 text-text-secondary" />
        )}
        <div className="min-w-0 space-y-0.5 text-xs">
          <p className={cn("font-medium", mismatch ? "text-warning" : "text-text-primary")}>
            {mismatch ? "Số chế tạo trong file khác với xe" : "Không bổ sung được thông tin xe"}
          </p>
          {fill.blockedReason && <p className="break-words text-text-secondary">{fill.blockedReason}</p>}
          <p className="text-text-secondary">
            {mismatch ? "Hãy kiểm tra lại có chọn đúng file không. " : ""}Kiểm định vẫn lưu bình thường.
          </p>
        </div>
      </div>
    );
  }

  const items = sortVehicleFillItems(fill.fields);
  const selectableKeys = items.filter((i) => isVehicleFillSelectable(fill, i)).map((i) => i.field as string);
  const allSelected = selectableKeys.length > 0 && selectableKeys.every((k) => selected.has(k));
  const pickedCount = selectableKeys.filter((k) => selected.has(k)).length;

  const toggle = (field: string) => {
    const next = new Set(selected);
    if (next.has(field)) next.delete(field);
    else next.add(field);
    onChange(next);
  };

  return (
    // shrink-0: nằm trong cột flex cuộn được (thân dialog), overflow-hidden mà không có shrink-0 thì bị ép lùn + cắt nội dung
    <div className="@container shrink-0 overflow-hidden rounded-lg border border-primary/25">
      <div className="flex items-start gap-3 bg-primary-light/50 px-3 py-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-light text-primary">
          <Truck size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-text-primary">Bổ sung thông tin xe</p>
            {selectableKeys.length > 1 && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(allSelected ? new Set() : new Set(selectableKeys))}
                className="shrink-0 text-xs font-medium text-primary hover:underline disabled:pointer-events-none disabled:opacity-50 cursor-pointer"
              >
                {allSelected ? "Bỏ chọn tất cả" : "Chọn tất cả"}
              </button>
            )}
          </div>
          <p className="mt-0.5 text-xs text-text-secondary">
            Xe đang để trống {items.length} thông số mà file kiểm định có ghi.
          </p>
          {fill.fileSerialNumber && (
            <p className="mt-1 flex flex-wrap items-center gap-1 text-xs text-text-secondary">
              <CheckCircle2 size={12} className="shrink-0 text-success" />
              Số chế tạo trong file khớp với xe:
              <span className="rounded bg-bg-card px-1.5 py-0.5 font-mono text-[11px] text-text-primary">
                {fill.fileSerialNumber}
              </span>
            </p>
          )}
        </div>
      </div>

      <div className="space-y-3 border-t border-primary/15 bg-bg-card p-3">
        <div className="grid grid-cols-1 gap-2 @2xs:grid-cols-2">
          {items.map((item) => {
            const selectable = isVehicleFillSelectable(fill, item);
            const checked = selectable && selected.has(item.field);
            return (
              <label
                key={item.field}
                className={cn(
                  "flex gap-2.5 rounded-md border px-3 py-2 transition-colors",
                  checked ? "border-primary bg-primary-light/40" : "border-border",
                  selectable && !disabled ? "cursor-pointer hover:border-primary" : "cursor-default opacity-70",
                )}
              >
                <Checkbox
                  checked={checked}
                  disabled={!selectable || disabled}
                  onCheckedChange={() => toggle(item.field)}
                  className="mt-0.5 cursor-pointer"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs text-text-secondary">{vehicleFillLabel(item.field)}</p>
                  <p className="text-text-primary">
                    <span className="text-base font-semibold">{formatVehicleFillValue(item)}</span>
                    <span className="ml-1 text-xs text-text-secondary">{vehicleFillUnit(item.field)}</span>
                  </p>
                  {item.needsReview && (
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-warning">
                      <AlertTriangle size={11} className="shrink-0" />
                      Cần kiểm tra lại
                    </p>
                  )}
                </div>
              </label>
            );
          })}
        </div>

        <ExtractWarnings warnings={fill.warnings ?? []} />

        <p className="text-xs text-text-secondary">
          {pickedCount > 0 ? (
            <>
              Bấm <b>{applyLabel}</b> sẽ lưu {pickedCount} thông số đã chọn vào thông tin xe.
            </>
          ) : (
            "Không chọn thông số nào, thông tin xe giữ nguyên."
          )}
        </p>
      </div>
    </div>
  );
}
