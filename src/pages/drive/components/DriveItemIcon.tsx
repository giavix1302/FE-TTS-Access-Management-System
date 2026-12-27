import { FileImage, FileSpreadsheet, FileText, Folder, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DriveItemKind } from "@/types/drive.types";

// Cùng bảng màu với ô icon của FileCard; file phân biệt theo đuôi tên (BE luôn giữ đuôi đúng với định dạng thật)
function getIcon(kind: DriveItemKind, name: string) {
  if (kind === "folder") return { Icon: Folder, className: "bg-accent-light text-accent" };
  if (/\.(jpe?g|png)$/i.test(name)) return { Icon: FileImage, className: "bg-primary-light text-primary" };
  if (/\.xlsx$/i.test(name)) return { Icon: FileSpreadsheet, className: "bg-success-light text-success" };
  if (/\.pdf$/i.test(name)) return { Icon: FileText, className: "bg-error-light text-error" };
  return { Icon: FileText, className: "bg-info-light text-info" };
}

/** Ô icon của thư mục / file. `busy` = đang lấy link */
export function DriveItemIcon({ kind, name, busy }: { kind: DriveItemKind; name: string; busy?: boolean }) {
  const { Icon, className } = getIcon(kind, name);
  return (
    <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", className)}>
      {busy ? <Loader2 size={18} className="animate-spin" /> : <Icon size={18} />}
    </span>
  );
}
