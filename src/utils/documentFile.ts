import { getDocumentUrl } from "@/api/documents.api";

// Mở / tải file đã lưu ở BE qua SAS URL. SAS có hạn (`sasExpiresAt`) → hết hạn thì xin link mới
// qua GET /documents/{id}/url (như FileCard làm khi xem trước)

interface StoredDocument {
  id: number;
  sasUrl: string;
  sasExpiresAt?: string;
}

// BE trả ISO không có "Z" → coi là UTC
const parseUtcMs = (value: string): number =>
  new Date(value.endsWith("Z") || value.includes("+") ? value : `${value}Z`).getTime();

/** sasUrl còn hạn (dư ≥ 1 phút) thì dùng luôn, không thì gọi BE lấy link mới */
export async function getFreshDocumentUrl(doc: StoredDocument): Promise<string> {
  const expiresAt = doc.sasExpiresAt ? parseUtcMs(doc.sasExpiresAt) : NaN;
  if (Number.isFinite(expiresAt) && expiresAt - Date.now() > 60 * 1000) return doc.sasUrl;
  const fresh = await getDocumentUrl(doc.id);
  return fresh.sasUrl;
}

/** Tải file: SAS khác origin nên thuộc tính download có thể bị bỏ qua → mở tab mới như FileCard */
export function openFileUrl(url: string, fileName?: string) {
  const a = document.createElement("a");
  a.href = url;
  if (fileName) a.download = fileName;
  a.target = "_blank";
  a.rel = "noreferrer";
  a.click();
}
