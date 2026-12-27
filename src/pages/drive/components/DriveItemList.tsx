import type { ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { EmptyState } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { DriveItemIcon } from "@/pages/drive/components/DriveItemIcon";
import { getApiErrorMessage } from "@/utils/apiError";
import type { DriveItemKind } from "@/types/drive.types";

interface Row {
  id: string;
  kind: DriveItemKind;
  name: string;
}

export interface DriveColumn<T> {
  header: string;
  width: number;
  /** null = không có giá trị: bảng hiện "—", thẻ mobile bỏ dòng */
  render: (item: T) => ReactNode;
  /** Hiện cả trên thẻ mobile */
  mobile?: boolean;
}

interface DriveItemListProps<T extends Row> {
  items: T[];
  columns: DriveColumn<T>[];
  query: { isLoading: boolean; isError: boolean; isFetching: boolean; error: unknown; refetch: () => unknown };
  onOpen?: (item: T) => void;
  /** File đang lấy link → icon quay */
  busyId?: string | null;
  selection?: {
    isSelected: (item: T) => boolean;
    /** Mục không đổi được lựa chọn (vd. đã gắn) */
    isLocked?: (item: T) => boolean;
    onToggle: (items: T[], selected: boolean) => void;
  };
  renderActions?: (item: T) => ReactNode;
  /** Nhãn nhỏ cạnh tên */
  renderBadge?: (item: T) => ReactNode;
  empty: { title: string; description?: string; action?: ReactNode };
  errorAction?: ReactNode;
}

/**
 * Danh sách thư mục / file (bảng từ sm, thẻ trên mobile), dùng chung cho kho, thùng rác, hộp chọn tài liệu và tab
 * Tài liệu khác. Không dùng DataTable: cột của nó tạo lại mỗi lần render làm ô tích mất focus và menu dòng tự đóng.
 */
export function DriveItemList<T extends Row>({
  items,
  columns,
  query,
  onOpen,
  busyId,
  selection,
  renderActions,
  renderBadge,
  empty,
  errorAction,
}: DriveItemListProps<T>) {
  if (query.isLoading) {
    return (
      <div className="flex flex-col gap-2">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }

  if (query.isError) {
    return (
      <EmptyState
        title="Không tải được tài liệu"
        description={getApiErrorMessage(query.error, "Đã có lỗi khi tải dữ liệu, vui lòng thử lại")}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="cursor-pointer"
              disabled={query.isFetching}
              onClick={() => query.refetch()}
            >
              <RefreshCw className={cn("mr-1 h-4 w-4", query.isFetching && "animate-spin")} />
              Thử lại
            </Button>
            {errorAction}
          </div>
        }
      />
    );
  }

  if (items.length === 0) return <EmptyState {...empty} />;

  const selectable = selection ? items.filter((item) => !selection.isLocked?.(item)) : [];
  const allSelected = selectable.length > 0 && selectable.every((item) => selection?.isSelected(item));

  const renderCheckbox = (item: T) =>
    selection && (
      <Checkbox
        aria-label={`Chọn ${item.name}`}
        className="cursor-pointer"
        checked={selection.isSelected(item)}
        disabled={selection.isLocked?.(item)}
        onCheckedChange={(checked) => selection.onToggle([item], checked === true)}
      />
    );

  const renderName = (item: T) => {
    const content = (
      <>
        <DriveItemIcon kind={item.kind} name={item.name} busy={busyId === item.id} />
        <AppTooltip content={item.name} onlyWhenTruncated>
          <span className="line-clamp-2 min-w-0 break-words">{item.name}</span>
        </AppTooltip>
      </>
    );
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-2 font-medium text-text-primary">
        {onOpen ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpen(item);
            }}
            className="flex min-w-0 cursor-pointer items-center gap-2.5 text-left hover:text-primary"
          >
            {content}
          </button>
        ) : (
          <span className="flex min-w-0 items-center gap-2.5">{content}</span>
        )}
        {renderBadge?.(item)}
      </div>
    );
  };

  const headClass =
    "h-[52px] px-[var(--sp-card)] text-[length:var(--fs-sm)] font-semibold uppercase tracking-wide text-primary";
  const cellClass = "px-[var(--sp-card)] py-3 text-[length:var(--fs-base)]";
  // Cột tên nhận phần còn lại nhưng không hẹp hơn 200px, thiếu chỗ thì cuộn ngang
  const minWidth = columns.reduce((sum, c) => sum + c.width, 200 + (selection ? 48 : 0) + (renderActions ? 110 : 0));

  return (
    <>
      <div className="hidden overflow-hidden rounded-lg border border-border bg-bg-card sm:block">
        <Table className="table-fixed" style={{ minWidth }}>
          <TableHeader>
            <TableRow className="border-b border-border bg-primary-light hover:bg-primary-light">
              {selection && (
                <TableHead className={headClass} style={{ width: 48 }}>
                  <Checkbox
                    aria-label="Chọn tất cả trong trang"
                    className="cursor-pointer"
                    checked={allSelected}
                    disabled={selectable.length === 0}
                    onCheckedChange={(checked) => selection.onToggle(selectable, checked === true)}
                  />
                </TableHead>
              )}
              <TableHead className={headClass}>Tên</TableHead>
              {columns.map((column) => (
                <TableHead key={column.header} className={headClass} style={{ width: column.width }}>
                  {column.header}
                </TableHead>
              ))}
              {renderActions && (
                <TableHead className={headClass} style={{ width: 110 }}>
                  Thao tác
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow
                key={item.id}
                onClick={onOpen && (() => onOpen(item))}
                className={cn(
                  "border-b border-border hover:bg-bg-page",
                  onOpen && "cursor-pointer",
                  selection?.isSelected(item) && "bg-primary-light/50",
                )}
              >
                {selection && (
                  <TableCell className={cellClass} onClick={(e) => e.stopPropagation()}>
                    {renderCheckbox(item)}
                  </TableCell>
                )}
                <TableCell className={cellClass}>{renderName(item)}</TableCell>
                {columns.map((column) => (
                  <TableCell key={column.header} className={cn(cellClass, "break-words text-text-secondary")}>
                    {column.render(item) ?? "—"}
                  </TableCell>
                ))}
                {/* Menu nằm trong portal nhưng click vẫn bubble theo cây React → chặn để không mở mục */}
                {renderActions && (
                  <TableCell className={cellClass} onClick={(e) => e.stopPropagation()}>
                    {renderActions(item)}
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-col gap-2 sm:hidden">
        {items.map((item) => (
          <div key={item.id} className="flex items-start gap-3 rounded-xl border border-border bg-bg-card p-3">
            {selection && <div className="pt-2.5">{renderCheckbox(item)}</div>}
            <div className="min-w-0 flex-1">
              {renderName(item)}
              <dl className="mt-1.5 flex flex-col gap-0.5 text-[length:var(--fs-sm)] text-text-secondary">
                {columns
                  .filter((column) => column.mobile && column.render(item) != null)
                  .map((column) => (
                    <div key={column.header} className="flex gap-1">
                      <dt className="shrink-0">{column.header}:</dt>
                      <dd className="min-w-0 break-words">{column.render(item)}</dd>
                    </div>
                  ))}
              </dl>
            </div>
            {renderActions?.(item)}
          </div>
        ))}
      </div>
    </>
  );
}
