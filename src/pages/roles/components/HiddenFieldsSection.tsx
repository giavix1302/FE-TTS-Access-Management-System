import { useState } from "react";
import { ChevronDown, ChevronRight, EyeOff, RefreshCw } from "lucide-react";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { HIDDEN_FIELD_ENTITY_LABEL } from "@/constants/hiddenFields";
import type { HideableField } from "@/types/role.types";

// Khối "Ẩn trường" của màn Vai trò (docs-12122026-hidden-fields-totals-null). Tick = vai trò KHÔNG xem được field đó khi đọc dữ liệu.
// Là bản nháp — lưu cùng nút "Lưu thay đổi" của trang (PUT /roles/{id}/permissions kèm `hiddenFields`).

interface HiddenFieldsSectionProps {
  catalog: HideableField[] | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  /** Field vai trò đang ẩn (bản nháp) */
  hidden: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
  /** Field chính người sửa bị ẩn: vai trò phải ẩn theo, không bỏ ẩn được */
  editorHidden: ReadonlySet<string>;
  /** Có = cả khối chỉ đọc, lý do hiện ở tooltip */
  lockReason?: string;
  /** Lỗi BE theo key (`hiddenFields[i]`) */
  serverErrors: Record<string, string>;
}

export function HiddenFieldsSection({
  catalog,
  isLoading,
  isError,
  onRetry,
  hidden,
  onChange,
  editorHidden,
  lockReason,
  serverErrors,
}: HiddenFieldsSectionProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const fields = catalog ?? [];
  // Lý do không đổi được ô (mờ + tooltip). undefined = bấm được
  const disabledReasonOf = (field: HideableField): string | undefined => {
    if (lockReason) return lockReason;
    if (hidden.has(field.key) && editorHidden.has(field.key)) return "Bạn không xem được trường này nên không bỏ ẩn được";
    return undefined;
  };

  const errorOf = (field: HideableField): string | undefined => serverErrors[field.key];

  const toggle = (field: HideableField) => {
    if (disabledReasonOf(field)) return;
    const next = new Set(hidden);
    if (next.has(field.key)) next.delete(field.key);
    else next.add(field.key);
    onChange(next);
  };

  // Cả nhóm: đã ẩn hết những ô đổi được → bỏ ẩn; ngược lại ẩn hết. Nên chọn trọn nhóm tiền: che `unit_price` mà để
  // `line_total`, (tiền trước thuế / thuế / tổng đã gộp thành 1 key `.totals` nên không còn che lẻ được)
  const toggleGroup = (group: HideableField[]) => {
    if (lockReason) return;
    const changeable = group.filter((f) => !(hidden.has(f.key) && editorHidden.has(f.key)));
    const allHidden = changeable.every((f) => hidden.has(f.key));
    const next = new Set(hidden);
    if (allHidden) {
      changeable.forEach((f) => next.delete(f.key));
    } else {
      changeable.forEach((f) => next.add(f.key));
    }
    onChange(next);
  };

  const toggleCollapsed = (entity: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(entity)) next.delete(entity);
      else next.add(entity);
      return next;
    });

  const groups = fields.reduce<Map<string, HideableField[]>>((acc, f) => {
    const list = acc.get(f.entity) ?? [];
    list.push(f);
    acc.set(f.entity, list);
    return acc;
  }, new Map());

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-3 rounded-lg border border-[#E2E8F0] bg-white px-4 py-3">
        <EyeOff size={18} className="mt-0.5 shrink-0 text-[#1A5FAB]" />
        <div className="min-w-0 flex-1">
          <p className="text-[length:var(--fs-base)] font-semibold text-[#1A3A5C]">Ẩn trường thông tin</p>
          <p className="text-[length:var(--fs-body)] text-[#718096]">
            Trường được chọn bị che khi người dùng thuộc vai trò này xem dữ liệu (danh sách, chi tiết, kết quả AI), có hiệu lực
            ngay khi lưu. Thêm / sửa vẫn nhập và lưu bình thường. Người có nhiều vai trò chỉ bị che khi mọi vai trò của họ đều
            che trường đó. Với nhóm tiền, nên chọn trọn cả nhóm (che đơn giá mà để thành tiền thì vẫn tính ngược ra được). File
            Word/PDF, nhật ký và link chia sẻ báo giá không bị ảnh hưởng.
          </p>
        </div>
        {fields.length > 0 && (
          <span className="shrink-0 rounded-full bg-[#E8F0FB] px-2.5 py-0.5 text-[length:var(--fs-xs)] font-medium text-[#1A5FAB]">
            {fields.filter((f) => hidden.has(f.key)).length} đang ẩn
          </span>
        )}
      </div>

      {isLoading ? (
        <div className="rounded-lg border border-dashed border-[#E2E8F0] px-4 py-6 text-center text-[length:var(--fs-body)] text-[#718096]">
          Đang tải danh mục trường...
        </div>
      ) : isError ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-[#E2E8F0] px-4 py-6 text-center text-[length:var(--fs-body)] text-[#718096]">
          Không tải được danh mục trường
          <Button variant="outline" size="sm" onClick={onRetry} className="cursor-pointer">
            <RefreshCw size={14} />
            Thử lại
          </Button>
        </div>
      ) : (
        [...groups.entries()].map(([entity, group]) => {
          const label = HIDDEN_FIELD_ENTITY_LABEL[entity] ?? entity;
          const hiddenCount = group.filter((f) => hidden.has(f.key)).length;
          const isCollapsed = collapsed.has(entity);
          const groupHasError = group.some((f) => !!errorOf(f));
          return (
            <div
              key={entity}
              className={cn("rounded-lg border bg-white", groupHasError ? "border-error" : "border-[#E2E8F0]")}
            >
              <div
                role="button"
                tabIndex={0}
                aria-expanded={!isCollapsed}
                onClick={() => toggleCollapsed(entity)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), toggleCollapsed(entity))}
                className="flex cursor-pointer items-center gap-3 px-4 py-3"
              >
                <Checkbox
                  checked={hiddenCount === group.length}
                  disabled={!!lockReason}
                  aria-label={`Ẩn tất cả trường nhóm ${label}`}
                  onClick={(e) => e.stopPropagation()}
                  onCheckedChange={() => toggleGroup(group)}
                  className="cursor-pointer"
                />
                <span className="text-[length:var(--fs-base)] font-semibold text-[#1A202C]">{label}</span>
                <div className="ml-auto flex items-center gap-2">
                  <span className="rounded-full bg-[#E8F0FB] px-2.5 py-0.5 text-[length:var(--fs-xs)] font-medium text-[#1A5FAB]">
                    {hiddenCount}/{group.length}
                  </span>
                  {isCollapsed ? (
                    <ChevronRight size={16} className="text-[#718096]" />
                  ) : (
                    <ChevronDown size={16} className="text-[#718096]" />
                  )}
                </div>
              </div>

              {!isCollapsed && (
                <div className="grid grid-cols-1 gap-3 border-t border-[#E2E8F0] p-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                  {group.map((field) => {
                    const checked = hidden.has(field.key);
                    const disabledReason = disabledReasonOf(field);
                    const error = errorOf(field);
                    const locked = !!disabledReason;
                    return (
                      // Cả khối chỉ đọc (lockReason) đã có banner ở trên → không lặp tooltip trên từng thẻ
                      <AppTooltip key={field.key} content={lockReason ? undefined : disabledReason}>
                        <div
                          role="checkbox"
                          aria-checked={checked}
                          aria-disabled={locked}
                          tabIndex={locked ? -1 : 0}
                          onClick={() => toggle(field)}
                          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), toggle(field))}
                          className={cn(
                            "flex min-w-0 gap-3 rounded-lg border px-3 py-2.5 transition-colors",
                            error
                              ? "border-error bg-error-light/40"
                              : checked
                                ? "border-[#1A5FAB] bg-[#EFF6FF]"
                                : "border-[#E2E8F0] bg-white",
                            lockReason
                              ? "cursor-default"
                              : locked
                                ? "cursor-not-allowed opacity-60"
                                : "cursor-pointer hover:border-[#1A5FAB]",
                          )}
                        >
                          <div className="flex h-5 shrink-0 items-center">
                            <Checkbox
                              checked={checked}
                              disabled={locked}
                              tabIndex={-1}
                              aria-hidden
                              className="pointer-events-none"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            {/* Thẻ đã có tooltip lý do khóa → không lồng thêm tooltip chữ bị cắt */}
                            <AppTooltip content={locked ? undefined : field.label} onlyWhenTruncated>
                              <p className="truncate text-[length:var(--fs-body)] font-medium leading-5 text-[#2D3748]">
                                {field.label}
                              </p>
                            </AppTooltip>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                              <span className="text-[length:var(--fs-xs)] text-[#718096]">{field.key}</span>
                            </div>
                            {error && <p className="mt-1 text-[length:var(--fs-xs)] text-error">{error}</p>}
                          </div>
                          {checked && (
                            <div className="flex h-5 shrink-0 items-center">
                              <EyeOff size={14} className="text-[#1A5FAB]" aria-label="Đang ẩn" />
                            </div>
                          )}
                        </div>
                      </AppTooltip>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
