import type { ReactNode } from "react";
import { BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

interface ChartCardProps {
  title: string;
  /** Số tổng hợp ở góc phải tiêu đề */
  aside?: ReactNode;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  /** Có giá trị = không có gì để vẽ, hiện câu này thay cho biểu đồ */
  emptyLabel?: string;
  /** Ghi chú nhỏ dưới biểu đồ */
  note?: string;
  children: ReactNode;
}

/** Khung chung cho các biểu đồ của trang Tổng quan: tiêu đề + đang tải / lỗi / trống / biểu đồ */
export function ChartCard({
  title,
  aside,
  loading,
  error,
  onRetry,
  emptyLabel,
  note,
  children,
}: ChartCardProps) {
  return (
    <section className="flex min-w-0 flex-col rounded-lg border border-border bg-bg-card shadow-2xs">
      <header className="flex items-start justify-between gap-4 px-5 pt-4">
        <div className="min-w-0">
          <h2 className="text-[length:var(--fs-nav)] font-semibold text-text-primary">{title}</h2>
        </div>
        {!loading && !error && aside}
      </header>
      <div className="flex min-h-[300px] flex-1 flex-col p-5">
        {loading ? (
          <Skeleton className="h-[260px] w-full rounded-lg" />
        ) : error ? (
          <div className="my-auto flex flex-col items-center gap-3 text-center">
            <p className="text-[length:var(--fs-base)] text-text-secondary">Không tải được biểu đồ</p>
            <Button variant="outline" size="sm" className="cursor-pointer" onClick={onRetry}>
              Thử lại
            </Button>
          </div>
        ) : emptyLabel ? (
          <div className="my-auto flex flex-col items-center gap-3 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary-light">
              <BarChart3 className="h-6 w-6 text-primary" />
            </span>
            <p className="text-[length:var(--fs-base)] text-text-secondary">{emptyLabel}</p>
          </div>
        ) : (
          children
        )}
        {!loading && !error && note && (
          <p className="mt-3 text-[length:var(--fs-sm)] text-text-secondary">{note}</p>
        )}
      </div>
    </section>
  );
}
