import type { DocumentBundleKind, DocumentBundleState, VehicleDocumentBundle } from "@/types/vehicle.types";

// Đọc header + câu thông báo cho file gộp giấy tờ xe (docs-24122026-vehicle-document-bundle.md)

const KIND_LABEL: Record<DocumentBundleKind, string> = {
  inspection: "kiểm định",
  insurance: "bảo hiểm",
  profile: "lý lịch xe",
};

const MISSING_MESSAGE: Record<Exclude<DocumentBundleState, "included">, (label: string) => string> = {
  missing: (label) => `Chưa có file ${label}`,
  unsupported_format: (label) => `File ${label} là Word/Excel nên không gộp được`,
  unreadable: (label) => `Không đọc được file ${label} (file hỏng hoặc bị khóa)`,
};

/** "inspection=missing; profile=included" → { inspection: "missing", profile: "included" } */
export const parseDocumentBundleStatus = (header: unknown): VehicleDocumentBundle["status"] =>
  typeof header === "string"
    ? Object.fromEntries(header.split(";").map((part) => part.trim().split("=")))
    : {};

/** Ưu tiên `filename*=UTF-8''…` (giữ được tiếng Việt), không có thì `filename=` */
export function parseContentDispositionFileName(header: unknown): string | undefined {
  if (typeof header !== "string") return undefined;
  const encoded = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded.trim());
    } catch {
      // Mã hóa sai → dùng `filename=`
    }
  }
  return /filename\s*=\s*"?([^";]+)"?/i.exec(header)?.[1]?.trim();
}

/** Mỗi loại giấy tờ không có trong file 1 câu, theo đúng thứ tự trang của file */
export const getDocumentBundleNotices = (status: VehicleDocumentBundle["status"]): string[] =>
  (Object.keys(KIND_LABEL) as DocumentBundleKind[]).flatMap((kind) => {
    const state = status[kind];
    if (!state || state === "included") return [];
    // Trạng thái BE thêm sau này → vẫn báo là không có trong file
    const message = MISSING_MESSAGE[state] ?? ((label: string) => `File gộp không có ${label}`);
    return [message(KIND_LABEL[kind])];
  });
