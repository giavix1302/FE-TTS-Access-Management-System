/**
 * BE trộn log đọc file theo trang ("Trang 3 dùng OCR vì…", "Trang 8 không có text…") vào `extraction.warnings`.
 * Đó không phải cảnh báo về dữ liệu nên bỏ đi, chỉ giữ cảnh báo người dùng cần kiểm tra.
 */
export const filterExtractWarnings = (warnings?: string[] | null): string[] =>
  (warnings ?? []).filter((w) => w.trim() && !/^Trang\s+\d+/i.test(w.trim()));
