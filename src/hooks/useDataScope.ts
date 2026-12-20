import { usePermission } from "@/hooks/usePermission";

// Giới hạn dữ liệu theo thời gian (docs-05122026). BE trả cờ trên chi tiết HĐ / báo giá:
// cờ = có quyền VÀ bản ghi nằm trong phạm vi của quyền đó (không tính trạng thái).
// Quy ước: thiếu quyền → ẩn nút (như cũ); có quyền mà cờ false → nút mờ + tooltip lý do trả về ở đây.
// Cờ thiếu key (BE chưa deploy) → coi như true, không khóa gì.

// `days` lấy từ dataScopes của chính người dùng; không có (dữ liệu trên FE trễ tới 15 phút) → câu chung
function scopeReason(subject: string, days: number | undefined): string {
  return days
    ? `${subject} nằm ngoài ${days} ngày gần nhất bạn được thao tác`
    : `${subject} nằm ngoài phạm vi dữ liệu bạn được thao tác`;
}

/** Lý do khóa do phạm vi của HĐ — undefined = không khóa. Chỉ HĐ đã đóng mới có thể bị khóa (HĐ mở luôn trong phạm vi) */
export function useContractScope(contract?: { canUpdate?: boolean; canManageFinance?: boolean }) {
  const { getScopeDays } = usePermission();
  const subject = "Hợp đồng đã đóng và";
  return {
    updateScopeReason:
      contract?.canUpdate === false ? scopeReason(subject, getScopeDays("contracts.update")) : undefined,
    financeScopeReason:
      contract?.canManageFinance === false ? scopeReason(subject, getScopeDays("contracts.finance")) : undefined,
  };
}

/** Lý do khóa do phạm vi của báo giá (tính theo ngày tạo) — undefined = không khóa */
export function useQuotationScope(quotation?: { canUpdate?: boolean; canDelete?: boolean }) {
  const { getScopeDays } = usePermission();
  return {
    updateScopeReason:
      quotation?.canUpdate === false ? scopeReason("Báo giá", getScopeDays("quotations.update")) : undefined,
    deleteScopeReason:
      quotation?.canDelete === false ? scopeReason("Báo giá", getScopeDays("quotations.delete")) : undefined,
  };
}

/** Chú thích trên danh sách khi bị giới hạn quyền xem — undefined = không giới hạn */
export function useListScopeNote(kind: "contracts" | "quotations"): string | undefined {
  const { getScopeDays } = usePermission();
  const days = getScopeDays(`${kind}.view`);
  if (!days) return undefined;
  return kind === "contracts"
    ? `Bạn chỉ xem được hợp đồng đã đóng tạo trong ${days} ngày gần nhất. Hợp đồng đang thực hiện hoặc chưa bắt đầu luôn hiện đủ.`
    : `Bạn chỉ xem được báo giá tạo trong ${days} ngày gần nhất.`;
}
