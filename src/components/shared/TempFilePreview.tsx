import { FileText, Loader2 } from "lucide-react";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

// Một số máy Windows không cài Office trả file.type = "" → xét theo đuôi file
const mimeOf = (file: File) => {
  if (file.type) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return "application/pdf";
  if (ext === "docx") return DOCX_MIME;
  if (ext === "xlsx") return XLSX_MIME;
  return "";
};

/**
 * Xem trước file đã upload tạm (`is_temp`) bằng `sasUrl` — không dùng blob URL cục bộ
 * vì Office Viewer (DOCX/XLSX) là server Microsoft, không đọc được link `blob:` trong trình duyệt.
 * Dùng cho dialog tạo hợp đồng và dialog thêm xe.
 */
export function TempFilePreview({
  file,
  sasUrl,
  uploading,
}: {
  file: File | null;
  sasUrl: string | null;
  uploading: boolean;
}) {
  if (!file) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 text-text-secondary">
        <FileText className="h-12 w-12 opacity-30" />
        <p className="text-sm">Chọn file để xem trước</p>
      </div>
    );
  }

  const mime = mimeOf(file);
  const isPdf = mime === "application/pdf";
  const isImage = mime.startsWith("image/");
  const isOffice = mime === DOCX_MIME || mime === XLSX_MIME;

  return (
    <div className="flex flex-col h-full">
      {/* File info bar */}
      <div className="flex items-center gap-2 px-3 py-2 bg-bg-page border-b border-border rounded-t-lg">
        <FileText className="h-4 w-4 text-primary shrink-0" />
        <p className="text-xs font-medium text-text-primary truncate flex-1">{file.name}</p>
        <span className="text-xs text-text-secondary shrink-0">
          {file.size < 1024 * 1024
            ? `${(file.size / 1024).toFixed(1)} KB`
            : `${(file.size / (1024 * 1024)).toFixed(1)} MB`}
        </span>
      </div>

      {/* Preview area */}
      <div className="flex-1 bg-gray-100 rounded-b-lg overflow-hidden">
        {uploading && (
          <div className="flex flex-col items-center justify-center h-full gap-2 text-text-secondary">
            <Loader2 className="h-6 w-6 animate-spin" />
            <p className="text-sm">Đang tải file...</p>
          </div>
        )}
        {isPdf && sasUrl && <iframe src={sasUrl} className="w-full h-full border-0" title="PDF preview" />}
        {isImage && sasUrl && <img src={sasUrl} alt="preview" className="w-full h-full object-contain" />}
        {isOffice && sasUrl && (
          <iframe
            src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(sasUrl)}`}
            className="w-full h-full border-0"
            title="Office preview"
          />
        )}
      </div>
    </div>
  );
}
