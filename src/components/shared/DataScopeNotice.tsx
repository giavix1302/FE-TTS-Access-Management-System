import { Info } from "lucide-react";
import { useListScopeNote } from "@/hooks/useDataScope";

// Chú thích trên danh sách HĐ / báo giá khi quyền xem bị giới hạn số ngày (docs-05122026 §3).
// Không giới hạn → không render gì
export function DataScopeNotice({ kind }: { kind: "contracts" | "quotations" }) {
  const note = useListScopeNote(kind);
  if (!note) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-border bg-bg-card px-4 py-2.5 text-[length:var(--fs-sm)] text-text-secondary">
      <Info size={16} className="mt-0.5 shrink-0 text-primary" />
      <span>{note}</span>
    </div>
  );
}
