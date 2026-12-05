import { formatCurrency, formatDate, toDateOnly } from "@/utils/format";

// Định dạng giá trị trong bảng so sánh của RecordSyncDialog (tách khỏi file component vì lint
// react-refresh/only-export-components)

export type SyncValueKind = "text" | "date" | "money" | "number" | ((value: string | number) => string);

export type SyncValueFormatter = (field: string, value: string | number) => string;

export const formatSyncNumber = (n?: number | string) =>
  n == null || n === "" ? "—" : Number(n).toLocaleString("vi-VN");

/** Formatter theo kiểu từng field — field không khai báo hiển thị nguyên chuỗi */
export function makeSyncFormatter(kinds: Record<string, SyncValueKind>): SyncValueFormatter {
  return (field, value) => {
    const kind = kinds[field] ?? "text";
    if (typeof kind === "function") return kind(value);
    if (kind === "date") return formatDate(toDateOnly(String(value)));
    if (kind === "money") return formatCurrency(Number(value));
    if (kind === "number") return formatSyncNumber(value);
    return String(value);
  };
}
