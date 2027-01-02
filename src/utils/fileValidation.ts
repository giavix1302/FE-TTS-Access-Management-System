// Kiểm tra file trước khi upload — dùng chung `FileUpload` và mọi nút chọn file riêng (Thay thế, Upload file HĐ,
// lý lịch xe…). Chỉ là UX (BE vẫn kiểm tra), nhưng tránh upload file 50MB rồi mới báo lỗi.

/** MIME → nhãn hiển thị. Mặc định toàn hệ thống: PDF, JPEG, PNG, DOCX, XLSX */
export const DEFAULT_ACCEPTED_FILE_TYPES: Record<string, string> = {
  "application/pdf": "PDF",
  "image/jpeg": "JPEG",
  "image/png": "PNG",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "XLSX",
};

/** Ảnh xe, logo: BE kiểm tra theo nội dung thật của file */
export const IMAGE_ONLY_FILE_TYPES: Record<string, string> = { "image/jpeg": "JPEG", "image/png": "PNG" };

export const PDF_ONLY_FILE_TYPES: Record<string, string> = { "application/pdf": "PDF" };

// Một số máy Windows không cài Office trả file.type = "" cho .docx/.xlsx → khi type rỗng thì xét theo đuôi file
const EXTENSION_MIME: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export const resolveMimeType = (file: File): string =>
  file.type || EXTENSION_MIME[file.name.split(".").pop()?.toLowerCase() ?? ""] || "";

/**
 * File sẵn sàng để đưa vào FormData. BE phân biệt DOCX / XLSX (đều là ZIP) bằng Content-Type của phần file, nên file có
 * type rỗng phải được gán lại — gửi file thô sẽ bị 400 INVALID_FILE_TYPE dù FE kiểm tra đạt.
 */
export const withMimeType = (file: File): File => {
  const type = resolveMimeType(file);
  return file.type || !type ? file : new File([file], file.name, { type, lastModified: file.lastModified });
};

export const MAX_UPLOAD_SIZE_MB = 20;
const MAX_UPLOAD_SIZE_BYTES = MAX_UPLOAD_SIZE_MB * 1024 * 1024;

/** Dòng gợi ý dưới ô chọn file: "PDF, DOCX, XLSX, JPEG, PNG — tối đa 20MB" (không truyền = 5 loại mặc định) */
export const formatAcceptedHint = (acceptedTypes?: Record<string, string>): string =>
  `${acceptedTypes ? Object.values(acceptedTypes).join(", ") : "PDF, DOCX, XLSX, JPEG, PNG"} — tối đa ${MAX_UPLOAD_SIZE_MB}MB`;

/** Trả message lỗi (tiếng Việt) hoặc null nếu file hợp lệ */
export function validateUploadFile(
  file: File,
  acceptedTypes: Record<string, string> = DEFAULT_ACCEPTED_FILE_TYPES,
): string | null {
  if (!acceptedTypes[resolveMimeType(file)]) {
    return `Định dạng không hỗ trợ. Chấp nhận: ${Object.values(acceptedTypes).join(", ")}`;
  }
  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    return `File quá lớn. Tối đa ${MAX_UPLOAD_SIZE_MB}MB`;
  }
  return null;
}
