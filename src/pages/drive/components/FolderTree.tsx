import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Folder, HardDrive } from "lucide-react";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { DRIVE_ROOT_LABEL } from "@/constants/drive";
import { cn } from "@/lib/utils";
import { DRIVE_ROOT_KEY, getFolderPath, groupFoldersByParent } from "@/utils/drive";
import type { DriveFolder } from "@/types/drive.types";

interface FolderTreeProps {
  folders: DriveFolder[];
  /** null = gốc; undefined = chưa chọn */
  selectedId: string | null | undefined;
  onSelect: (id: string | null) => void;
  /** Thư mục không chọn được, kéo theo mọi thư mục con (vd. chính thư mục đang chuyển) */
  blockedIds?: Set<string>;
}

// Kho cho tới 20 cấp → quá mức này thì không thụt thêm để tên còn chỗ hiện
const MAX_INDENT_DEPTH = 10;

/** Cây thư mục của kho — cột trái trang Kho tài liệu và hộp chọn thư mục đích */
export function FolderTree({ folders, selectedId, onSelect, blockedIds }: FolderTreeProps) {
  const childrenOf = useMemo(() => groupFoldersByParent(folders), [folders]);
  // Người dùng tự mở / đóng thì theo người dùng, còn lại mở sẵn đường tới thư mục đang chọn
  const [toggled, setToggled] = useState<Map<string, boolean>>(new Map());
  const openIds = useMemo(
    () => new Set(getFolderPath(folders, selectedId).slice(0, -1).map((f) => f.id)),
    [folders, selectedId],
  );

  // Mở sang thư mục khác → bỏ các nhánh đã đóng tay trên đường tới nó, để cây luôn chỉ đúng chỗ đang đứng
  const [prevSelectedId, setPrevSelectedId] = useState(selectedId);
  if (prevSelectedId !== selectedId) {
    setPrevSelectedId(selectedId);
    setToggled((prev) => new Map([...prev].filter(([id, open]) => open || (id !== DRIVE_ROOT_KEY && !openIds.has(id)))));
  }

  // Thư mục đang mở nằm ngoài khung → cuộn cây tới đó
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    rootRef.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
  }, [selectedId, folders]);

  const rootOpen = toggled.get(DRIVE_ROOT_KEY) ?? true;
  const renderToggle = (id: string, name: string, open: boolean) => (
    <button
      type="button"
      aria-label={`${open ? "Thu gọn" : "Mở rộng"} ${name}`}
      aria-expanded={open}
      onClick={() => setToggled((prev) => new Map(prev).set(id, !open))}
      className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-text-secondary hover:bg-bg-page"
    >
      <ChevronRight size={14} className={cn("transition-transform", open && "rotate-90")} />
    </button>
  );

  const rowClass = (selected: boolean, blocked: boolean) =>
    cn(
      "flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left text-[length:var(--fs-base)]",
      blocked ? "cursor-not-allowed text-text-disabled" : "cursor-pointer hover:bg-primary-light hover:text-primary",
      selected && "bg-primary-light font-medium text-primary",
    );

  // Mỗi thư mục một dòng, không cuộn ngang. ml-3 = tâm mũi tên của thư mục cha → đường dọc thẳng dưới mũi tên
  const renderLevel = (parentKey: string, parentBlocked: boolean, depth: number) => (
    <ul className={cn("flex flex-col gap-0.5", depth <= MAX_INDENT_DEPTH && "ml-3 border-l border-border")}>
      {(childrenOf.get(parentKey) ?? []).map((folder) => {
        const blocked = parentBlocked || !!blockedIds?.has(folder.id);
        const hasChildren = childrenOf.has(folder.id);
        const open = toggled.get(folder.id) ?? openIds.has(folder.id);
        return (
          <li key={folder.id}>
            <div className="flex items-center">
              {hasChildren ? (
                renderToggle(folder.id, folder.name, open)
              ) : (
                <span className="w-6 shrink-0" />
              )}
              <button
                type="button"
                disabled={blocked}
                aria-current={selectedId === folder.id || undefined}
                onClick={() => onSelect(folder.id)}
                className={rowClass(selectedId === folder.id, blocked)}
              >
                <Folder size={16} className="shrink-0" />
                <AppTooltip content={folder.name} side="right" onlyWhenTruncated>
                  <span className="min-w-0 truncate">{folder.name}</span>
                </AppTooltip>
              </button>
            </div>
            {hasChildren && open && renderLevel(folder.id, blocked, depth + 1)}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div ref={rootRef} className="flex min-w-0 flex-col gap-0.5">
      <div className="flex items-center">
        {folders.length > 0 && renderToggle(DRIVE_ROOT_KEY, DRIVE_ROOT_LABEL, rootOpen)}
        <button
          type="button"
          aria-current={selectedId === null || undefined}
          onClick={() => onSelect(null)}
          className={rowClass(selectedId === null, false)}
        >
          <HardDrive size={16} className="shrink-0" />
          {DRIVE_ROOT_LABEL}
        </button>
      </div>
      {folders.length > 0 && rootOpen && renderLevel(DRIVE_ROOT_KEY, false, 1)}
    </div>
  );
}
