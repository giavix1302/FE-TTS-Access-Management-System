import { AlertTriangle, FileCheck, FileX } from "lucide-react";
import { cn } from "@/lib/utils";

interface QuotationFileChipProps {
  hasFile: boolean;
  fileOutdated: boolean;
  className?: string;
}

// Trạng thái file báo giá: "Chưa có file" / "Cần sinh lại" (đã sửa sau lần sinh gần nhất) / "Đã có file"
export function QuotationFileChip({ hasFile, fileOutdated, className }: QuotationFileChipProps) {
  if (!hasFile) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full bg-bg-page px-2.5 py-0.5 text-[length:var(--fs-sm)] font-medium text-text-secondary",
          className,
        )}
      >
        <FileX size={12} />
        Chưa có file
      </span>
    );
  }
  if (!fileOutdated) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full bg-success-light px-2.5 py-0.5 text-[length:var(--fs-sm)] font-medium text-success",
          className,
        )}
      >
        <FileCheck size={12} />
        Đã có file
      </span>
    );
  }
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full bg-warning-light px-2.5 py-0.5 text-[length:var(--fs-sm)] font-medium text-warning",
        className,
      )}
    >
      <AlertTriangle size={12} />
      Cần sinh lại
    </span>
  );
}
