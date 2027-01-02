import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { extractDocument } from "@/api/documents.api";
import { getApiError } from "@/utils/apiError";
import { getExtractErrorMessage } from "@/utils/extractError";
import { filterExtractWarnings } from "@/utils/extractWarnings";
import type { ExtractDocumentType, ExtractResponse } from "@/types/contract.types";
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
  documentId?: string;
  docType: ExtractDocumentType;
  /** `data` = toàn bộ response (vd `vehicleFill` của kiểm định) */
  onExtract: (fields: TFields, data: ExtractResponse<TFields>["data"]) => void;
  disabled?: boolean;
  /** Chỉ với docType "inspection" (cần `vehicles.update`): BE đề xuất thêm thông số xe đang trống */
  vehicleId?: string;
  /** Tiêu đề mục form, hiện cùng hàng với nút (vẫn hiện khi thiếu quyền `extract.use`) */
  title: string;
  onBusyChange?: (busy: boolean) => void;
  /**
   * Số thứ tự file của form cha (`uploadSeq`), cha tăng khi đổi file / đóng dialog VÀ tự đặt lại cờ đang đọc.
   * Khác lúc bấm nút → bỏ kết quả. Giữ ở cha vì trên mobile chuyển tab làm nút này unmount trong khi form vẫn mở
   */
  seqRef: RefObject<number>;
}

export function DocumentExtractButton<TFields>({
  documentId,
  docType,
  onExtract,
  disabled,
  title,
  onBusyChange,
  vehicleId,
  seqRef,
}: DocumentExtractButtonProps<TFields>) {
  const { hasPermission } = usePermission();
  const [extracting, setExtracting] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [unavailable, setUnavailable] = useState(false);

  // Lần đọc mới nhất của nút này — lần cũ về muộn không được tắt trạng thái đang đọc của lần mới
  const callRef = useRef(0);

  useEffect(() => {
    callRef.current++;
    setExtracting(false);
    setWarnings([]);
    setUnavailable(false);
  }, [documentId]);

  async function handleExtract() {
    if (!documentId || extracting) return;
    const seq = seqRef.current;
    const call = ++callRef.current;
    // Form cha đổi file / đóng (seqRef đổi) → hủy request để BE dừng đọc. Không hủy lúc unmount: trên mobile chuyển tab
    // làm nút này unmount trong khi form vẫn chờ kết quả
    const controller = new AbortController();
    const staleCheck = setInterval(() => {
      if (seq !== seqRef.current) controller.abort();
    }, 500);
    setExtracting(true);
    onBusyChange?.(true);
    try {
      const response = await extractDocument<TFields>(documentId, docType, {
        vehicleId,
        signal: controller.signal,
      });
      if (seq !== seqRef.current) return;
      onExtract(response.data.fields, response.data);
      setWarnings(response.data.extraction.warnings ?? []);
      toast.success("Đã tự điền dữ liệu từ tài liệu");
    } catch (error) {
      if (seq !== seqRef.current) return;
      if (getApiError(error).code === "EXTRACT_DISABLED") setUnavailable(true);
      toast.error(getExtractErrorMessage(error));
    } finally {
      clearInterval(staleCheck);
      if (call === callRef.current) setExtracting(false);
      if (seq === seqRef.current) onBusyChange?.(false);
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
