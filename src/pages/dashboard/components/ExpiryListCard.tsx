import { CheckCircle2 } from "lucide-react";
import { Link } from "react-router-dom";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatDate, toDateOnly } from "@/utils/format";

export interface ExpiryItem {
  key: string;
  title: string;
  subtitle: string;
  /** Ngày hết hạn BE trả (DateTime) */
  date: string;
  /** Âm = đã quá hạn */
  daysRemaining: number;
  /** Không có = không bấm được */
  to?: string;
}

const getDaysLabel = (days: number) => {
  if (days < 0) return `Quá hạn ${-days} ngày`;
  return days === 0 ? "Hết hạn hôm nay" : `Còn ${days} ngày`;
};

const getDaysChipClass = (days: number) => {
  if (days <= 7) return "bg-error-light text-error";
  if (days <= 15) return "bg-warning-light text-warning";
  return "bg-success-light text-success";
};

function ExpiryRow({ item }: { item: ExpiryItem }) {
  const content = (
    <>
      <div className="min-w-0 flex-1">
        <AppTooltip content={item.title} onlyWhenTruncated>
          <p className="truncate text-[length:var(--fs-base)] font-medium text-text-primary">{item.title}</p>
        </AppTooltip>
        <AppTooltip content={item.subtitle} onlyWhenTruncated>
          <p className="mt-0.5 truncate text-[length:var(--fs-sm)] text-text-secondary">{item.subtitle}</p>
        </AppTooltip>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-[length:var(--fs-sm)] font-medium",
            getDaysChipClass(item.daysRemaining),
          )}
        >
          {getDaysLabel(item.daysRemaining)}
        </span>
        <span className="pr-2 text-[length:var(--fs-sm)] tabular-nums text-text-secondary">
          {formatDate(toDateOnly(item.date))}
        </span>
      </div>
    </>
  );
  const className = "flex items-center gap-4 px-5 py-2.5";

  return item.to ? (
    <Link to={item.to} className={cn(className, "transition-colors hover:bg-muted")}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}

interface ExpiryListCardProps {
  title: string;
  items: ExpiryItem[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}

/** Thẻ danh sách sắp / đã hết hạn của trang Tổng quan. Dài hơn ~6 dòng thì cuộn trong thẻ (ẩn thanh cuộn) */
export function ExpiryListCard({ title, items, loading, error, onRetry }: ExpiryListCardProps) {
  const overdue = items.filter((i) => i.daysRemaining < 0).length;
  const upcoming = items.length - overdue;

  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-bg-card shadow-2xs">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 pb-3 pt-4">
        <h2 className="text-[length:var(--fs-nav)] font-semibold text-text-primary">{title}</h2>
        {items.length > 0 && (
          <p className="text-[length:var(--fs-sm)] text-text-secondary">
            {[overdue > 0 && `${overdue} quá hạn`, upcoming > 0 && `${upcoming} sắp hết hạn`]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
      </header>
      {loading ? (
        <div className="flex flex-col gap-3 px-5 pb-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-11 w-full rounded-md" />
          ))}
        </div>
      ) : error ? (
        <div className="my-auto flex flex-col items-center gap-3 px-5 py-10 text-center">
          <p className="text-[length:var(--fs-base)] text-text-secondary">Không tải được danh sách</p>
          <Button variant="outline" size="sm" className="cursor-pointer" onClick={onRetry}>
            Thử lại
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="my-auto flex flex-col items-center gap-2 px-5 py-10 text-center">
          <CheckCircle2 className="h-8 w-8 text-success" />
          <p className="text-[length:var(--fs-base)] text-text-secondary">Không có cảnh báo hết hạn</p>
        </div>
      ) : (
        <ul className="max-h-[384px] divide-y divide-border overflow-y-auto border-t border-border scrollbar-none">
          {items.map((item) => (
            <li key={item.key}>
              <ExpiryRow item={item} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
