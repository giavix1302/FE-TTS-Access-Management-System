import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDate } from "@/utils/format";

interface DateRangeProps {
  from: string | null | undefined;
  to: string | null | undefined;
  /** Cỡ icon mũi tên (px) — chỉnh theo cỡ chữ nơi dùng (chip nhỏ 10–12, chữ thường 14) */
  iconSize?: number;
  className?: string;
}

/**
 * Khoảng ngày "dd/MM/yyyy [mũi tên] dd/MM/yyyy" — mũi tên là icon lucide, căn giữa theo dòng chữ.
 * Dùng cho mọi chỗ hiển thị từ ngày - đến ngày (HĐ, bảo hiểm, kiểm định…), không viết ký tự "→" / "-".
 * Ngày thiếu → "—" (theo formatDate).
 */
export function DateRange({ from, to, iconSize = 12, className }: DateRangeProps) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap", className)}>
      <span>{formatDate(from)}</span>
      <ArrowRight size={iconSize} className="shrink-0 opacity-70" aria-label="đến" />
      <span>{formatDate(to)}</span>
    </span>
  );
}
