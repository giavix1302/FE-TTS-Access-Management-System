import { Folder, HardDrive } from "lucide-react";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { DRIVE_ROOT_LABEL } from "@/constants/drive";
import { formatDrivePath } from "@/utils/drive";
import type { DriveFolderRef } from "@/types/drive.types";

/**
 * Vị trí của một mục trong bảng: chỉ hiện thư mục chứa trực tiếp trên một dòng, tooltip là đường dẫn đầy đủ.
 * Mobile không có hover nên hiện luôn đường dẫn đầy đủ.
 */
export function DriveLocation({ path }: { path: DriveFolderRef[] }) {
  const parent = path.at(-1);
  const Icon = parent ? Folder : HardDrive;
  return (
    <>
      <AppTooltip content={parent && formatDrivePath(path)}>
        <span className="hidden max-w-full items-center gap-1.5 align-middle sm:inline-flex">
          <Icon size={14} className="shrink-0" />
          <span className="min-w-0 truncate">{parent?.name ?? DRIVE_ROOT_LABEL}</span>
        </span>
      </AppTooltip>
      <span className="sm:hidden">{formatDrivePath(path)}</span>
    </>
  );
}
