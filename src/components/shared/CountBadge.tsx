import { cn } from "@/lib/utils";

/**
 * Chấm đếm số: 1–2 chữ số là hình tròn, dài hơn thì giãn thành viên thuốc. Màu truyền qua `className`.
 * `leading-[11px]` giữ số nằm giữa (để mặc định thì line-height 16.5px làm số lệch) — đừng đổi cỡ chữ qua
 * `className`, tailwind-merge sẽ bỏ mất `leading-*`.
 */
export function CountBadge({
  count,
  max,
  className,
}: {
  count: number;
  /** Lớn hơn mức này thì hiện "<max>+" (chữ nhỏ hơn để vẫn tròn) */
  max?: number;
  className?: string;
}) {
  const over = max !== undefined && count > max;
  return (
    <span
      data-count-badge
      className={cn(
        "inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-0.5 font-semibold",
        over ? "pb-px text-[9px]" : "text-[11px]",
        "leading-[11px]",
        className,
      )}
    >
      {over ? `${max}+` : count}
    </span>
  );
}
