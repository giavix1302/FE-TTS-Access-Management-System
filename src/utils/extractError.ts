import { getApiError } from "@/utils/apiError";

/**
 * Câu báo lỗi khi AI đọc file (`POST /documents/{id}/extract`). EXTRACT_BUSY, EXTRACT_TIMEOUT, DOCUMENT_EXTRACTION_FAILED
 * hiện nguyên message của BE. KHÔNG tự gọi lại khi lỗi: người dùng tự bấm (docs-29122026-pre-deploy-fixes §7)
 */
export function getExtractErrorMessage(error: unknown): string {
  const { code, message } = getApiError(error);
  if (code === "DOCUMENT_NOT_FOUND") return "Tài liệu không tồn tại";
  if (code === "AI_INVALID_RESPONSE") return "AI không đọc được, vui lòng nhập tay";
  if (code === "EXTRACT_DISABLED" || code === "AI_PROVIDER_UNAVAILABLE") return "AI tạm thời không khả dụng";
  return message ?? "Không thể đọc tài liệu";
}
