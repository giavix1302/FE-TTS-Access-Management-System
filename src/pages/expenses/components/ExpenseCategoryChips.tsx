import { Lock } from "lucide-react";
import type { ExpenseCategoryBrief } from "@/types/expense.types";

/** Nhãn phụ cạnh tên loại: "Nhạy cảm" / "Loại đã xóa". Không có gì cần báo thì không render */
export function ExpenseCategoryChips({
  category,
}: {
  category: Pick<ExpenseCategoryBrief, "isSensitive"> & { isDeleted?: boolean };
}) {
  return (
    <>
      {category.isSensitive && (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-warning-light px-2 py-0.5 text-xs font-medium text-warning">
          <Lock size={10} />
          Nhạy cảm
        </span>
      )}
      {category.isDeleted && (
        <span className="inline-flex shrink-0 items-center rounded-full bg-bg-page px-2 py-0.5 text-xs font-medium text-text-secondary">
          Loại đã xóa
        </span>
      )}
    </>
  );
}
