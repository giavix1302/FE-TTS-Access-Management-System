import { useRef, useState } from "react";
import { format } from "date-fns";
import {
  FileText,
  FileSpreadsheet,
  FileImage,
  Download,
  Trash2,
  Eye,
  RefreshCw,
  Loader2,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { AppTooltip } from "@/components/shared/AppTooltip";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getDocumentUrl } from "@/api/documents.api";
import { downloadFile } from "@/utils/documentFile";
import { DEFAULT_ACCEPTED_FILE_TYPES, validateUploadFile } from "@/utils/fileValidation";
import { toast } from "sonner";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface FileCardProps {
  fileName: string;
  url: string;
  /** Document id — when set, preview fetches a fresh SAS URL before opening (avoids expired-URL blank preview) */
  documentId?: string;
  /** File size in bytes — omit to hide */
  fileSize?: number;
  /** ISO date string — omit to hide */
  createdAt?: string;
  /** Full name of uploader — omit to hide */
  createdBy?: string;
  onDelete?: () => void;
  /** Override download handler. Default: downloadFile (tải thẳng về máy, CORS lỗi thì mở tab mới) */
  onDownload?: () => void;
  /** Called with the new File when user picks a replacement */
  onReplace?: (file: File) => void;
  /** File types accepted when replacing. */
  accept?: string;
  /** MIME → nhãn, để kiểm tra file thay thế (định dạng + 20MB) trước khi gọi `onReplace`. Mặc định PDF/JPEG/PNG/DOCX/XLSX */
  acceptedTypes?: Record<string, string>;
  /** Show spinner on replace button while uploading */
  isReplacing?: boolean;
  /**
   * Có quyền thay file nhưng trạng thái dữ liệu không cho (vd HĐ đã đóng) → nút Thay thế vẫn hiện nhưng mờ,
   * tooltip là lý do. Không có quyền thì đừng truyền `onReplace` (ẩn hẳn nút)
   */
  replaceDisabledReason?: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

type FileType = "docx" | "xlsx" | "jpeg" | "png" | "pdf" | "unknown";

function detectFileType(fileName: string, url: string): FileType {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".docx")) return "docx";
  if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) return "xlsx";
  if (lower.endsWith(".pdf")) return "pdf";
  if (
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg") ||
    url.includes("image/jpeg")
  )
    return "jpeg";
  if (lower.endsWith(".png") || url.includes("image/png")) return "png";
  return "unknown";
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileLabel(type: FileType): string {
  const map: Record<FileType, string> = {
    docx: "docx",
    xlsx: "xlsx",
    jpeg: "jpeg",
    png: "png",
    pdf: "pdf",
    unknown: "file",
  };
  return map[type];
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function FileTypeIcon({ type }: { type: FileType }) {
  const base = "w-10 h-10 flex items-center justify-center rounded-lg shrink-0";

  if (type === "jpeg" || type === "png") {
    return (
      <div className={`${base} bg-[#E8F0FB]`}>
        <FileImage className="w-5 h-5 text-[#1A5FAB]" />
      </div>
    );
  }
  if (type === "pdf") {
    return (
      <div className={`${base} bg-[#FDECEA]`}>
        <FileText className="w-5 h-5 text-[#E74C3C]" />
      </div>
    );
  }
  if (type === "xlsx") {
    return (
      <div className={`${base} bg-[#E6F4EA]`}>
        <FileSpreadsheet className="w-5 h-5 text-[#27AE60]" />
      </div>
    );
  }
  // docx / unknown
  return (
    <div className={`${base} bg-[#EEF2F7]`}>
      <FileText className="w-5 h-5 text-[#5A5A66]" />
    </div>
  );
}

const OFFICE_TYPES: FileType[] = ["docx", "xlsx"];

function getOfficeViewerUrl(url: string) {
  return `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}`;
}

/** Modal xem trước file (PDF / ảnh / Office Online Viewer). Dùng riêng khi cần tự mở preview,
 *  vd. chi tiết báo giá mở ngay file vừa sinh. `fileType` bỏ trống → đoán theo đuôi `fileName` */
export function PreviewModal({
  open,
  onClose,
  fileType: fileTypeProp,
  url,
  fileName,
}: {
  open: boolean;
  onClose: () => void;
  fileType?: FileType;
  url: string;
  fileName: string;
}) {
  const fileType = fileTypeProp ?? detectFileType(fileName, url);
  const [loadError, setLoadError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  const canPreview =
    fileType === "jpeg" ||
    fileType === "png" ||
    fileType === "pdf" ||
    OFFICE_TYPES.includes(fileType);

  function handleOpenChange(next: boolean) {
    if (!next) {
      setLoadError(false);
      onClose();
    }
  }

  function retry() {
    setLoadError(false);
    setRetryKey((k) => k + 1);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-4xl h-[90dvh] flex flex-col p-0 gap-0">
        <DialogHeader className="px-4 py-3 border-b border-[#E2E8F0] shrink-0">
          <div className="flex items-center justify-between">
            <DialogTitle className="text-[length:var(--fs-base)] font-medium text-[#1A202C] truncate pr-4">
              {fileName}
            </DialogTitle>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-hidden">
          {!canPreview ? (
            <div className="flex flex-col items-center justify-center h-full gap-3 text-[#5A5A66]">
              <FileText className="w-12 h-12 text-[#CBD5E0]" />
              <p className="text-[length:var(--fs-sm)]">
                Không hỗ trợ xem trực tiếp với định dạng này.
              </p>
              <Button
                variant="outline"
                size="sm"
                className="cursor-pointer"
                onClick={() => void downloadFile(url, fileName)}
              >
                <Download className="w-4 h-4 mr-1.5" />
                Tải về để xem
              </Button>
            </div>
          ) : loadError ? (
            <div className="flex flex-col items-center justify-center h-full gap-3 text-[#5A5A66]">
              <AlertTriangle className="w-12 h-12 text-[#E67E22]" />
              <p className="text-[length:var(--fs-sm)]">
                Không tải được nội dung xem trước. Link có thể đã hết hạn.
              </p>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" className="cursor-pointer" onClick={retry}>
                  <RefreshCw className="w-4 h-4 mr-1.5" />
                  Thử lại
                </Button>
                <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => void downloadFile(url, fileName)}>
                  <Download className="w-4 h-4 mr-1.5" />
                  Tải về
                </Button>
              </div>
            </div>
          ) : fileType === "pdf" ? (
            <iframe
              key={retryKey}
              src={url}
              className="w-full h-full border-0"
              title={fileName}
              onError={() => setLoadError(true)}
            />
          ) : OFFICE_TYPES.includes(fileType) ? (
            <iframe
              key={retryKey}
              src={getOfficeViewerUrl(url)}
              className="w-full h-full border-0"
              title={fileName}
              onError={() => setLoadError(true)}
            />
          ) : (
            <div className="flex items-center justify-center h-full bg-[#F4F6F8] p-4">
              <img
                key={retryKey}
                src={url}
                alt={fileName}
                className="max-w-full max-h-full object-contain rounded-lg"
                onError={() => setLoadError(true)}
              />
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function FileCard({
  fileName,
  url,
  documentId,
  fileSize,
  createdAt,
  createdBy,
  onDelete,
  onDownload,
  onReplace,
  accept = ".pdf,.docx,.xlsx,image/jpeg,image/png",
  acceptedTypes = DEFAULT_ACCEPTED_FILE_TYPES,
  isReplacing,
  replaceDisabledReason,
}: FileCardProps) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState(url);
  const [fetchingUrl, setFetchingUrl] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fileType = detectFileType(fileName, url);
  const canPreview =
    fileType === "jpeg" ||
    fileType === "png" ||
    fileType === "pdf" ||
    OFFICE_TYPES.includes(fileType);

  async function openPreview() {
    if (!documentId) {
      setPreviewUrl(url);
      setPreviewOpen(true);
      return;
    }
    setFetchingUrl(true);
    try {
      const fresh = await getDocumentUrl(documentId);
      setPreviewUrl(fresh.sasUrl);
      setPreviewOpen(true);
    } catch {
      toast.error("Không lấy được link xem trước");
    } finally {
      setFetchingUrl(false);
    }
  }

  const metaParts: string[] = [];
  metaParts.push(getFileLabel(fileType));
  if (fileSize !== undefined) metaParts.push(formatFileSize(fileSize));
  if (createdAt) metaParts.push(format(new Date(createdAt), "dd/MM/yyyy"));
  if (createdBy) metaParts.push(createdBy);

  // Tải thẳng về máy (downloadFile). Có documentId → xin link mới trước như Xem trước, vì `url` có thể đã hết hạn
  async function handleDownload() {
    if (onDownload) {
      onDownload();
      return;
    }
    setDownloading(true);
    try {
      let fileUrl = url;
      if (documentId) {
        try {
          fileUrl = (await getDocumentUrl(documentId)).sasUrl;
        } catch {
          // Không xin được link mới → thử với link đang có
        }
      }
      await downloadFile(fileUrl, fileName);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <>
      <div className="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-[#E2E8F0] bg-white">
        {/* S1 — File type icon */}
        <FileTypeIcon type={fileType} />

        {/* S2 — File info */}
        <div className="flex-1 min-w-0">
          <AppTooltip content={fileName} onlyWhenTruncated>
            <p className="text-[length:var(--fs-sm)] font-medium text-[#1A202C] truncate leading-snug">
              {fileName}
            </p>
          </AppTooltip>
          <p className="text-[length:var(--fs-xs,11px)] text-[#718096] mt-0.5 truncate">
            {metaParts.join(" | ")}
          </p>
        </div>

        {/* S3 — Actions */}
        <div className="flex items-center gap-1 shrink-0">
          {canPreview && (
            <AppTooltip content="Xem trước">
              <button
                type="button"
                disabled={fetchingUrl}
                className="p-1.5 rounded-md text-[#718096] hover:bg-[#E8F0FB] hover:text-[#1A5FAB] cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                onClick={openPreview}
              >
                {fetchingUrl ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </AppTooltip>
          )}
          <AppTooltip content="Tải về">
            <button
              type="button"
              disabled={downloading}
              aria-label="Tải về"
              className="p-1.5 rounded-md text-[#718096] hover:bg-[#E8F0FB] hover:text-[#1A5FAB] cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              onClick={handleDownload}
            >
              {downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            </button>
          </AppTooltip>
          {onReplace && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept={accept}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  // Chặn trước khi upload: file sai định dạng / quá 20MB không mở dialog thay file
                  const error = validateUploadFile(file, acceptedTypes);
                  if (error) toast.error(error);
                  else onReplace(file);
                }}
              />
              <AppTooltip content={replaceDisabledReason ?? "Thay thế file"}>
                <button
                  type="button"
                  aria-label="Thay thế file"
                  disabled={isReplacing || !!replaceDisabledReason}
                  className="p-1.5 rounded-md text-[#718096] hover:bg-[#FFF8E1] hover:text-[#E67E22] cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  onClick={() => fileInputRef.current?.click()}
                >
                  {isReplacing
                    ? <Loader2 className="w-4 h-4 animate-spin" />
                    : <RefreshCw className="w-4 h-4" />
                  }
                </button>
              </AppTooltip>
            </>
          )}
          {onDelete && (
            <AppTooltip content="Xóa">
              <button
                type="button"
                className="p-1.5 rounded-md text-[#718096] hover:bg-[#FDECEA] hover:text-[#E74C3C] cursor-pointer transition-colors"
                onClick={onDelete}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </AppTooltip>
          )}
        </div>
      </div>

      <PreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        fileType={fileType}
        url={previewUrl}
        fileName={fileName}
      />
    </>
  );
}
