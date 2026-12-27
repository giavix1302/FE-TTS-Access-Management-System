import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowLeft, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { EmptyState } from "@/components/shared/EmptyState";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/utils/format";

export interface RecordColumn<T> {
  header: string;
  cell: (item: T) => ReactNode;
  /** Bề rộng theo cú pháp grid, mặc định "minmax(0,1fr)" */
  width?: string;
  align?: "right";
}

interface RecordMasterDetailProps<T extends { id: string }> {
  items: T[];
  isLoading?: boolean;
  emptyText: string;
  /** Nút thêm */
  action?: ReactNode;
  /** Bản ghi người dùng chọn. undefined: màn rộng tự mở bản ghi đầu, màn hẹp chỉ hiện danh sách */
  selectedId?: string;
  onSelect: (id: string | undefined) => void;
  /** Nên đúng 4 cột: màn điện thoại xếp thành 2 hàng x 2 ô, ô bên phải canh phải */
  columns: RecordColumn<T>[];
  renderDetail: (item: T) => ReactNode;
}

const CARD = "flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-bg-card";

/**
 * Bố cục 2 card cho tab chứa nhiều bản ghi: danh sách 60% bên trái, chi tiết 40% bên phải.
 * Cao bằng khung cha (trang đặt chiều cao vừa màn hình từ xl): chỉ danh sách cuộn, chi tiết đứng yên.
 * Chia cột theo bề rộng thật của khung (container query, từ 56rem) vì còn sidebar. Hẹp hơn: chỉ hiện danh sách,
 * bấm vào mới sang chi tiết và có nút quay lại.
 */
export function RecordMasterDetail<T extends { id: string }>({
  items,
  isLoading,
  emptyText,
  action,
  selectedId,
  onSelect,
  columns,
  renderDetail,
}: RecordMasterDetailProps<T>) {
  const rootRef = useRef<HTMLDivElement>(null);
  // Bản ghi tự mở khi chưa chọn gì. Giữ theo id: tải lại mà thứ tự đổi thì không nhảy sang bản ghi khác
  // (nhảy là mất dialog đang mở trong phần chi tiết)
  const [autoId, setAutoId] = useState<string>();
  const picked = items.find((item) => item.id === selectedId);
  const auto = items.find((item) => item.id === autoId);
  if (!auto && items.length > 0) setAutoId(items[0].id);
  const current = picked ?? auto ?? items[0];

  const gridStyle = {
    "--record-cols": columns.map((c) => c.width ?? "minmax(0,1fr)").join(" "),
  } as CSSProperties;

  function select(id: string | undefined) {
    onSelect(id);
    // Màn hẹp đang cuộn sâu → đưa về đầu khung để thấy phần vừa mở (64px = Topbar)
    const root = rootRef.current;
    if (root && root.getBoundingClientRect().top < 64) root.scrollIntoView({ block: "start" });
  }

  return (
    <div ref={rootRef} className="@container/records h-full">
      <div
        className={cn(
          "grid h-full grid-cols-1 grid-rows-[minmax(0,1fr)] gap-4",
          current && "@4xl/records:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]",
        )}
      >
        {/* ── Card danh sách ── */}
        <div className={cn(CARD, picked && "@max-4xl/records:hidden")}>
          {action && (
            <div className="flex h-14 shrink-0 items-center justify-end border-b border-border px-5">{action}</div>
          )}

          {isLoading ? (
            <div className="space-y-3 p-5">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-12 rounded-lg" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-1 items-center justify-center">
              <EmptyState description={emptyText} />
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto" style={gridStyle}>
              <div
                aria-hidden
                // Cùng kiểu hàng tên cột của DataTable ở các trang danh sách
                className="sticky top-0 z-10 hidden min-h-[52px] items-center gap-4 border-b border-border bg-primary-light px-5 py-2 text-[length:var(--fs-sm)] font-semibold uppercase leading-tight tracking-wide text-primary @lg/records:grid @lg/records:grid-cols-(--record-cols)"
              >
                {columns.map((c) => (
                  <span key={c.header} className={cn(c.align === "right" && "text-right")}>
                    {c.header}
                  </span>
                ))}
              </div>
              <ul className="divide-y divide-border border-b border-border">
                {items.map((item) => {
                  const active = item.id === current?.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-current={active ? "true" : undefined}
                        onClick={() => select(item.id)}
                        className={cn(
                          "grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-3.5 text-left text-[length:var(--fs-sm)] text-text-primary transition-colors hover:bg-bg-page",
                          "@lg/records:grid-cols-(--record-cols)",
                          "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
                          // Màn hẹp chưa mở bản ghi nào nên không tô dòng đang chọn. Nền nhạt hơn hàng tên cột để không dính nhau
                          active &&
                            "@4xl/records:bg-primary-light/50 @4xl/records:shadow-[inset_3px_0_0_var(--color-primary)] @4xl/records:hover:bg-primary-light/50",
                        )}
                      >
                        {columns.map((c, i) => (
                          <span
                            key={c.header}
                            className={cn(
                              "min-w-0 break-words",
                              i === 0 && "font-medium",
                              i % 2 === 1 && "text-right @lg/records:text-left",
                              c.align === "right" && "tabular-nums @lg/records:text-right",
                            )}
                          >
                            {c.cell(item)}
                          </span>
                        ))}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        {/* ── Card chi tiết ── */}
        {current && (
          <div
            // key: đổi bản ghi thì bỏ hết state tạm của bản ghi cũ (file đang chọn, dialog…)
            key={current.id}
            className={cn(CARD, !picked && "@max-4xl/records:hidden")}
          >
            <button
              type="button"
              onClick={() => select(undefined)}
              className="flex w-full shrink-0 cursor-pointer items-center gap-1.5 border-b border-border px-5 py-2.5 text-[length:var(--fs-sm)] text-text-secondary hover:text-primary @4xl/records:hidden"
            >
              <ArrowLeft size={16} /> Danh sách
            </button>
            {renderDetail(current)}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Thân card chi tiết: thông tin ở trên, file ghim ở đáy card nên bản ghi ít hay nhiều nội dung đều cân.
 * Bình thường vừa khung, không cuộn; chỉ khi nội dung thật sự dài hơn card thì phần trên mới cuộn (không bị cắt mất)
 */
export function RecordDetailBody({
  fileLabel,
  file,
  children,
}: {
  fileLabel?: string;
  /** Không truyền = bản ghi không có file (sự cố) */
  file?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">{children}</div>
      {file && (
        <div className="shrink-0 border-t border-border px-5 py-4">
          <p className="mb-2 text-xs text-text-secondary">{fileLabel}</p>
          {file}
        </div>
      )}
    </>
  );
}

/** 1 dòng chi tiết: cột nhãn cố định bên trái, nội dung ngay bên phải. Đặt trong <dl className="divide-y divide-border">. Rỗng → "—" */
export function RecordDetailRow({ label, value }: { label: string; value?: ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-4 py-2 first:pt-0">
      <dt className="text-sm text-text-secondary">{label}</dt>
      <dd className="whitespace-pre-line break-words text-sm font-medium text-text-primary">{value || "—"}</dd>
    </div>
  );
}

/** Khối tiền dạng hóa đơn: trước thuế, VAT, kẻ ngang rồi tổng. Ghim đáy phần thông tin, ngay trên file */
export function RecordAmounts({ total, subtotal, tax }: { total: string; subtotal: string; tax: string }) {
  return (
    <dl className="mt-auto shrink-0 rounded-lg bg-primary-light/60 px-4 py-3 text-sm tabular-nums">
      <div className="flex justify-between gap-4">
        <dt className="text-text-secondary">Trước thuế</dt>
        <dd className="text-text-primary">{subtotal}</dd>
      </div>
      <div className="mt-1.5 flex justify-between gap-4">
        <dt className="text-text-secondary">Thuế VAT</dt>
        <dd className="text-text-primary">{tax}</dd>
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-4 border-t border-primary/20 pt-2.5">
        <dt className="font-semibold text-text-primary">Tổng tiền</dt>
        <dd className="text-[length:var(--fs-title)] font-bold text-primary">{total}</dd>
      </div>
    </dl>
  );
}

/** Dòng chữ nhỏ "A tạo lúc …", đặt ngay dưới RecordAmounts. Bản ghi không có khối tiền → `pinned` để tự ghim xuống đáy */
export function RecordCreatedBy({ name, at, pinned }: { name?: string | null; at: string; pinned?: boolean }) {
  return (
    <p className={cn("shrink-0 text-xs text-text-secondary", pinned ? "mt-auto" : "-mt-2")}>
      {name ? `${name} tạo lúc` : "Tạo lúc"} {formatDateTime(at)}
    </p>
  );
}

interface RecordAction {
  label: string;
  onClick: () => void;
  /** Có = nút mờ, tooltip là lý do. Thiếu quyền thì đừng truyền action (ẩn hẳn nút) */
  disabledReason?: string;
}

/** Đầu phần chi tiết: tên bản ghi + thông tin phụ + nút sửa / xóa */
export function RecordDetailHeader({
  title,
  children,
  edit,
  remove,
}: {
  title: ReactNode;
  children?: ReactNode;
  edit?: RecordAction;
  remove?: RecordAction;
}) {
  return (
    <div className="flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-2.5">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <div className="min-w-0 break-words font-semibold text-text-primary">{title}</div>
        {children}
      </div>
      {(edit || remove) && (
        <div className="flex flex-none items-center gap-0.5">
          {edit && (
            <AppTooltip content={edit.disabledReason ?? edit.label}>
              <Button
                variant="ghost"
                size="sm"
                aria-label={edit.label}
                disabled={!!edit.disabledReason}
                onClick={edit.onClick}
                className="h-8 w-8 cursor-pointer p-0"
              >
                <Pencil size={14} />
              </Button>
            </AppTooltip>
          )}
          {remove && (
            <AppTooltip content={remove.disabledReason ?? remove.label}>
              <Button
                variant="ghost"
                size="sm"
                aria-label={remove.label}
                disabled={!!remove.disabledReason}
                onClick={remove.onClick}
                className="h-8 w-8 cursor-pointer p-0 hover:bg-error hover:text-white"
              >
                <Trash2 size={14} />
              </Button>
            </AppTooltip>
          )}
        </div>
      )}
    </div>
  );
}
