import { useRef } from "react";
import { Camera, FileText, ImagePlus, Loader2, Paperclip, RefreshCw, X } from "lucide-react";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { EXPENSE_FILE_CONFIG, EXPENSE_MAX_FILES } from "@/constants/expense";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { cn } from "@/lib/utils";
import { formatAcceptedHint } from "@/utils/fileValidation";
import type { ExpenseFileField } from "@/types/expense.types";

export interface ExpenseFileDraft {
  key: string;
  fileName: string;
  status: "uploading" | "done" | "error";
  /** Có khi đã tải lên xong (hoặc là file cũ của khoản chi) */
  documentId?: string;
  /** File vừa chọn — để thử lại. File cũ của khoản chi thì không có */
  file?: File;
  /** Ảnh: blob URL (file mới) hoặc sasUrl (file cũ) */
  previewUrl?: string;
  error?: string;
}

const ADD_TILE_CLASS =
  "flex aspect-square flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border text-[length:var(--fs-xs)] text-text-secondary hover:bg-primary-light hover:text-primary cursor-pointer disabled:cursor-not-allowed";

/** Một loại file của khoản chi: ảnh = lưới ô vuông, hóa đơn / hợp đồng = danh sách dòng. State do form giữ */
export function ExpenseFilePicker({
  field,
  drafts,
  error,
  disabled,
  onAdd,
  onRemove,
  onRetry,
}: {
  field: ExpenseFileField;
  drafts: ExpenseFileDraft[];
  error?: string;
  disabled: boolean;
  onAdd: (files: File[]) => void;
  onRemove: (draft: ExpenseFileDraft) => void;
  onRetry: (draft: ExpenseFileDraft) => void;
}) {
  const { label, accept, acceptedTypes } = EXPENSE_FILE_CONFIG[field];
  const isImage = field === "imageIds";
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  // Máy cảm ứng: Android mới không có nút Camera trong trình chọn ảnh → cần ô mở thẳng camera
  const isTouchDevice = useMediaQuery("(pointer: coarse)");
  const full = drafts.length >= EXPENSE_MAX_FILES;

  // Xóa value để chọn lại đúng file vừa bỏ vẫn bắn onChange
  const handleSelect = (input: HTMLInputElement) => {
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (files.length) onAdd(files);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex min-h-7 items-center justify-between gap-2">
        <Label>
          {label} ({drafts.length}/{EXPENSE_MAX_FILES})
        </Label>
        {!isImage && (
          <AppTooltip content={full ? `Tối đa ${EXPENSE_MAX_FILES} file` : undefined}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || full}
              onClick={() => inputRef.current?.click()}
              className="h-7 cursor-pointer gap-1.5 text-xs"
            >
              <Paperclip className="h-3.5 w-3.5" />
              Chọn file
            </Button>
          </AppTooltip>
        )}
      </div>

      {isImage ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {drafts.map((draft) => (
            <AppTooltip key={draft.key} content={draft.error}>
              <div
                className={cn(
                  "relative aspect-square overflow-hidden rounded-md border bg-bg-page",
                  draft.status === "error" ? "border-error" : "border-border",
                )}
              >
                <img
                  src={draft.previewUrl}
                  alt={draft.fileName}
                  className={cn("h-full w-full object-cover", draft.status !== "done" && "opacity-40")}
                />
                {draft.status === "uploading" && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  </div>
                )}
                {draft.status === "error" && draft.file && (
                  <button
                    type="button"
                    onClick={() => onRetry(draft)}
                    disabled={disabled}
                    className="absolute inset-0 flex cursor-pointer flex-col items-center justify-center gap-0.5 text-[length:var(--fs-xs)] font-medium text-error"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Thử lại
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onRemove(draft)}
                  disabled={disabled}
                  aria-label={`Bỏ ảnh ${draft.fileName}`}
                  className="absolute right-1 top-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-bg-card/90 text-text-secondary shadow-sm hover:bg-error hover:text-white disabled:cursor-not-allowed"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </AppTooltip>
          ))}
          {!full && isTouchDevice && (
            <button type="button" onClick={() => cameraRef.current?.click()} disabled={disabled} className={ADD_TILE_CLASS}>
              <Camera className="h-5 w-5" />
              Chụp ảnh
            </button>
          )}
          {!full && (
            <button type="button" onClick={() => inputRef.current?.click()} disabled={disabled} className={ADD_TILE_CLASS}>
              <ImagePlus className="h-5 w-5" />
              {isTouchDevice ? "Chọn ảnh" : "Thêm ảnh"}
            </button>
          )}
        </div>
      ) : (
        drafts.length > 0 && (
          <ul className="divide-y divide-border rounded-md border border-border">
            {drafts.map((draft) => (
              <li key={draft.key} className="flex items-center gap-2 px-3 py-2">
                {draft.status === "uploading" ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
                ) : (
                  <FileText
                    className={cn("h-4 w-4 shrink-0", draft.status === "error" ? "text-error" : "text-text-secondary")}
                  />
                )}
                <div className="min-w-0 flex-1">
                  <AppTooltip content={draft.fileName} onlyWhenTruncated>
                    <p className="truncate text-[length:var(--fs-sm)] text-text-primary">{draft.fileName}</p>
                  </AppTooltip>
                  {draft.error && <p className="text-xs text-error">{draft.error}</p>}
                </div>
                {draft.status === "error" && draft.file && (
                  <AppTooltip content="Thử lại">
                    <button
                      type="button"
                      onClick={() => onRetry(draft)}
                      disabled={disabled}
                      aria-label={`Tải lại ${draft.fileName}`}
                      className="shrink-0 cursor-pointer rounded-md p-1 text-text-secondary hover:bg-primary-light hover:text-primary"
                    >
                      <RefreshCw className="h-4 w-4" />
                    </button>
                  </AppTooltip>
                )}
                <AppTooltip content="Bỏ file">
                  <button
                    type="button"
                    onClick={() => onRemove(draft)}
                    disabled={disabled}
                    aria-label={`Bỏ file ${draft.fileName}`}
                    className="shrink-0 cursor-pointer rounded-md p-1 text-text-secondary hover:bg-error hover:text-white disabled:cursor-not-allowed"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </AppTooltip>
              </li>
            ))}
          </ul>
        )
      )}

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple
        className="hidden"
        onChange={(e) => handleSelect(e.target)}
      />
      {isImage && (
        <input
          ref={cameraRef}
          type="file"
          accept={accept}
          capture="environment"
          className="hidden"
          onChange={(e) => handleSelect(e.target)}
        />
      )}
      {error && <p className="text-[length:var(--fs-sm)] text-error">{error}</p>}
      <p className="text-xs text-text-secondary">{formatAcceptedHint(acceptedTypes)} mỗi file</p>
    </div>
  );
}
