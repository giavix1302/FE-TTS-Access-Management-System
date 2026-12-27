import { ChevronRight, Folder, MoreHorizontal } from "lucide-react";
import { AppTooltip } from "@/components/shared/AppTooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { DriveFolderRef } from "@/types/drive.types";

/** Số thư mục cuối luôn hiện; các cấp ở giữa gom vào menu "..." */
const VISIBLE_TAIL = 2;

/**
 * Đường dẫn thư mục đang mở, luôn nằm trên một dòng: cấp giữa gom vào menu, tên dài bị cắt kèm tooltip.
 * `onSelect(-1)` = mục gốc, còn lại là vị trí trong `path`
 */
export function DriveBreadcrumb({
  rootLabel,
  path,
  onSelect,
  className,
}: {
  rootLabel: string;
  path: DriveFolderRef[];
  onSelect: (index: number) => void;
  className?: string;
}) {
  // Chỉ gom khi giấu được từ 2 cấp trở lên
  const hiddenCount = path.length > VISIBLE_TAIL + 1 ? path.length - VISIBLE_TAIL : 0;

  const renderCrumb = (name: string, index: number) => {
    const isCurrent = index === path.length - 1;
    return (
      <AppTooltip content={name} onlyWhenTruncated>
        {isCurrent ? (
          <span aria-current="page" className="min-w-0 truncate px-1.5 py-0.5 font-medium text-text-primary">
            {name}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => onSelect(index)}
            className="max-w-20 shrink-0 cursor-pointer truncate rounded px-1.5 py-0.5 text-text-secondary hover:bg-primary-light hover:text-primary sm:max-w-40"
          >
            {name}
          </button>
        )}
      </AppTooltip>
    );
  };
  const separator = <ChevronRight size={14} className="shrink-0 text-text-secondary" />;

  return (
    <nav
      aria-label="Đường dẫn thư mục"
      className={cn("flex min-w-0 items-center gap-1 text-[length:var(--fs-base)]", className)}
    >
      {renderCrumb(rootLabel, -1)}
      {hiddenCount > 0 && (
        <>
          {separator}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Hiện ${hiddenCount} thư mục ở giữa`}
                className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded text-text-secondary hover:bg-primary-light hover:text-primary"
              >
                <MoreHorizontal size={16} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-w-72">
              {path.slice(0, hiddenCount).map((folder, i) => (
                <DropdownMenuItem key={folder.id} onClick={() => onSelect(i)}>
                  <Folder />
                  <span className="min-w-0 break-words">{folder.name}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      )}
      {path.slice(hiddenCount).map((folder, i) => (
        <div key={folder.id} className={cn("flex items-center gap-1", hiddenCount + i < path.length - 1 ? "shrink-0" : "min-w-0")}>
          {separator}
          {renderCrumb(folder.name, hiddenCount + i)}
        </div>
      ))}
    </nav>
  );
}
