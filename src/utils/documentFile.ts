import { toast } from "sonner";
import { getDocumentUrl } from "@/api/documents.api";

// Mở / tải file đã lưu ở BE qua SAS URL. SAS có hạn (`sasExpiresAt`) → hết hạn thì xin link mới
// qua GET /documents/{id}/url (như FileCard làm khi xem trước)

interface StoredDocument {
  id: string;
  sasUrl: string;
  sasExpiresAt?: string;
}

// BE trả ISO không có "Z" → coi là UTC
const parseUtcMs = (value: string): number =>
  new Date(value.endsWith("Z") || value.includes("+") ? value : `${value}Z`).getTime();

/** Link tạm đã hết hạn hoặc còn dưới 1 phút (không có / sai định dạng cũng coi là hết hạn) */
export const isTempUrlExpired = (expiresAt?: string): boolean => {
  const ms = expiresAt ? parseUtcMs(expiresAt) : NaN;
  return !Number.isFinite(ms) || ms - Date.now() <= 60 * 1000;
};

/** sasUrl còn hạn (dư ≥ 1 phút) thì dùng luôn, không thì gọi BE lấy link mới */
export async function getFreshDocumentUrl(doc: StoredDocument): Promise<string> {
  if (!isTempUrlExpired(doc.sasExpiresAt)) return doc.sasUrl;
  const fresh = await getDocumentUrl(doc.id);
  return fresh.sasUrl;
}

/** Lưu nội dung đã có sẵn trong bộ nhớ thành file trên máy */
export function saveBlob(blob: Blob, fileName: string): void {
  const blobUrl = URL.createObjectURL(blob);
  clickLink(blobUrl, fileName, false);
  // Thu hồi sau khi trình duyệt đã bắt đầu lưu file
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
}

function clickLink(href: string, fileName: string, newTab: boolean) {
  const a = document.createElement("a");
  a.href = href;
  a.download = fileName;
  if (newTab) {
    a.target = "_blank";
    a.rel = "noreferrer";
  }
  a.click();
}

/**
 * Tải file về máy (không mở tab). SAS nằm ở domain khác (blob.core.windows.net) nên trình duyệt bỏ qua thuộc tính
 * `download` và mở PDF / ảnh trong tab → tải nội dung bằng fetch rồi lưu qua blob URL cùng origin.
 * Cần CORS GET của Azure Storage cho origin đang chạy (đã có localhost:5173; link tunnel / domain mới thì phải thêm
 * rule). Fetch lỗi (CORS, SAS hết hạn, mất mạng) → quay về mở link ở tab mới như trước, không im lặng.
 */
export async function downloadFile(url: string, fileName: string): Promise<void> {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    saveBlob(await res.blob(), fileName);
  } catch {
    clickLink(url, fileName, true);
    // Fetch lỗi sau vài giây thì trình duyệt có thể chặn tab mới (không còn tính là cú bấm của người dùng) và không
    // cho biết là đã chặn → luôn kèm nút để người dùng tự mở
    toast.warning("Không tải thẳng được file", {
      description: "Nếu tab mới không tự mở, bấm Mở file.",
      duration: 15_000,
      action: { label: "Mở file", onClick: () => clickLink(url, fileName, true) },
    });
  }
}
