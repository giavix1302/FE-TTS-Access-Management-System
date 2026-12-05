import { useEffect, useState, type ReactNode } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { extractDocument } from "@/api/documents.api";
import { getApiError } from "@/utils/apiError";
import { filterExtractWarnings } from "@/utils/extractWarnings";
import type { ExtractDocumentType } from "@/types/contract.types";
import { usePermission } from "@/hooks/usePermission";

// ─── Phần dùng chung cho mọi chỗ "Tự điền bằng AI" ────────────────────────────
// Cùng 1 kiểu nút + khối cảnh báo ở Tạo HĐ, Thêm xe, Lý lịch xe, Bảo hiểm, Kiểm định, Phụ lục, BBNT, Hóa đơn.

export const AI_EXTRACT_LABEL = "Tự điền bằng AI";

/** Nút "Tự điền bằng AI" (chỉ giao diện) — nơi tự giữ state extract thì dùng thẳng nút này */
export function AiExtractButton({
  extracting,
  disabled,
  onClick,
}: {
  extracting: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled || extracting}
      onClick={onClick}
      className="h-7 shrink-0 gap-1.5 text-xs cursor-pointer"
    >
      {extracting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
      {extracting ? "AI đang đọc..." : AI_EXTRACT_LABEL}
    </Button>
  );
}

/** Hàng tiêu đề mục form + nút AI bên phải */
export function ExtractSectionHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="flex min-h-7 items-center justify-between gap-2">
      <p className="text-xs font-medium uppercase tracking-wide text-text-secondary">{title}</p>
      {action}
    </div>
  );
}

/** Khối "Cần kiểm tra lại" — truyền warnings thô từ BE, log đọc file theo trang tự bị lọc */
export function ExtractWarnings({ warnings }: { warnings: string[] }) {
  const items = filterExtractWarnings(warnings);
  if (items.length === 0) return null;
  return (
    <div className="rounded-md border border-warning/30 bg-warning-light px-3 py-2 text-xs text-warning">
      <p className="font-medium">Cần kiểm tra lại:</p>
      <ul className="mt-1 list-disc space-y-1 pl-4">
        {items.map((warning, index) => (
          <li key={`${warning}-${index}`}>{warning}</li>
        ))}
      </ul>
    </div>
  );
}

// ─── Nút extract tự gọi API ───────────────────────────────────────────────────

interface DocumentExtractButtonProps<TFields> {
  documentId?: number;
  docType: ExtractDocumentType;
  onExtract: (fields: TFields) => void;
  disabled?: boolean;
  /** Tiêu đề mục form, hiện cùng hàng với nút (vẫn hiện khi thiếu quyền `extract.use`) */
  title: string;
  onBusyChange?: (busy: boolean) => void;
}

function extractErrorMessage(error: unknown) {
  const { code, message } = getApiError(error);
  if (code === "DOCUMENT_NOT_FOUND") return "Tài liệu không tồn tại";
  if (code === "AI_INVALID_RESPONSE") return "AI không đọc được, vui lòng nhập tay";
  if (code === "EXTRACT_DISABLED" || code === "AI_PROVIDER_UNAVAILABLE") return "AI tạm thời không khả dụng";
  if (code === "EXTRACT_TIMEOUT") return "AI xử lý quá lâu, thử lại";
  return message ?? "Không thể đọc tài liệu";
}

export function DocumentExtractButton<TFields>({
  documentId,
  docType,
  onExtract,
  disabled,
  title,
  onBusyChange,
}: DocumentExtractButtonProps<TFields>) {
  const { hasPermission } = usePermission();
  const [extracting, setExtracting] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    setWarnings([]);
    setUnavailable(false);
  }, [documentId]);

  async function handleExtract() {
    if (!documentId || extracting) return;
    setExtracting(true);
    onBusyChange?.(true);
    try {
      const response = await extractDocument<TFields>(documentId, docType);
      onExtract(response.data.fields);
      setWarnings(response.data.extraction.warnings ?? []);
      toast.success("Đã tự điền dữ liệu từ tài liệu");
    } catch (error) {
      if (getApiError(error).code === "EXTRACT_DISABLED") setUnavailable(true);
      toast.error(extractErrorMessage(error));
    } finally {
      setExtracting(false);
      onBusyChange?.(false);
    }
  }

  const canExtract = hasPermission("extract.use");

  return (
    <>
      <ExtractSectionHeader
        title={title}
        action={
          canExtract && (
            <AiExtractButton
              extracting={extracting}
              disabled={!documentId || disabled || unavailable}
              onClick={handleExtract}
            />
          )
        }
      />
      {canExtract && <ExtractWarnings warnings={warnings} />}
    </>
  );
}
