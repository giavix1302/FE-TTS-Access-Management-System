import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { usePermission } from "@/hooks/usePermission";
import { HIDDEN_VALUE_MASK, type HiddenFieldKey } from "@/constants/hiddenFields";

// Khối thông tin chỉ đọc dạng "nhãn nhỏ / giá trị đậm" — dùng chung cho card "Thông tin hợp đồng" (ContractTab)
// và "Thông tin báo giá" (QuotationDetailPage) để 2 màn giống nhau. Đặt trong lưới `grid grid-cols-2 gap-x-8 gap-y-3`.

/**
 * 1 ô thông tin. `wide` = chiếm cả 2 cột. Giá trị rỗng → "—". `hint` = chú thích nhỏ dưới giá trị.
 * `hiddenField` = key ẩn field theo vai trò (docs-12122026-hidden-fields-totals-null): bị ẩn thì hiện "******" (BE trả `null`),
 * không hiện "—" như chưa nhập
 */
export function InfoField({
  label,
  value,
  wide,
  hint,
  hiddenField,
}: {
  label: string;
  value?: ReactNode;
  wide?: boolean;
  hint?: ReactNode;
  hiddenField?: HiddenFieldKey;
}) {
  const { isFieldHidden } = usePermission();
  const masked = !!hiddenField && isFieldHidden(hiddenField);
  return (
    <div className={wide ? "col-span-2" : undefined}>
      <p className="text-xs text-text-secondary">{label}</p>
      <div className="text-sm font-medium text-text-primary break-words">{masked ? HIDDEN_VALUE_MASK : value || "—"}</div>
      {hint && <p className="text-xs text-text-secondary">{hint}</p>}
    </div>
  );
}

/** Tiêu đề mục chữ in hoa nhỏ (vd "KHÁCH HÀNG DOANH NGHIỆP", "HỢP ĐỒNG"), có thể kèm icon và nút bên phải */
export function InfoSectionTitle({
  icon,
  action,
  className,
  children,
}: {
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("flex items-center justify-between gap-2", className)}>
      <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-text-secondary">
        {icon}
        {children}
      </p>
      {action}
    </div>
  );
}
