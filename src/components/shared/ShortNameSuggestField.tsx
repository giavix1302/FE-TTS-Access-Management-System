import { useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { suggestBusinessShortName } from "@/api/customers.api";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { usePermission } from "@/hooks/usePermission";
import { cn } from "@/lib/utils";
import { getApiErrorMessage } from "@/utils/apiError";

const WARNING_PREFIX = /^Tên viết tắt khách hàng:\s*/i;

const formatWarning = (warning: string) => {
  const text = warning.replace(WARNING_PREFIX, "").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

interface ShortNameSuggestFieldProps {
  companyName: string;
  /** Giá trị đang có trong ô — sửa khác đi thì cảnh báo của lần gợi ý trước tự ẩn */
  value: string;
  onSuggest: (shortName: string) => void;
  error?: string;
  /** Cảnh báo của lần AI đọc hợp đồng đã điền sẵn ô này — truyền cả danh sách, chỉ lấy câu về tên viết tắt */
  initialWarnings?: string[];
  className?: string;
  /** Ô nhập của form: gắn `readOnly` khi đang chờ AI, `className` để chừa chỗ cho nút */
  children: (input: { readOnly: boolean; className: string }) => ReactNode;
}

/**
 * Bọc ô Tên viết tắt ở form TẠO khách doanh nghiệp: nút "Gợi ý" (cần `extract.use`) + lỗi + cảnh báo của BE.
 * Mỗi lần gọi tốn 1 lượt AI (10 lần/phút) nên chỉ gọi khi bấm nút. Lỗi AI không chặn việc nhập tay và lưu.
 */
export function ShortNameSuggestField({
  companyName,
  value,
  onSuggest,
  error,
  initialWarnings,
  className,
  children,
}: ShortNameSuggestFieldProps) {
  const { hasPermission } = usePermission();
  const canSuggest = hasPermission("extract.use");
  const [suggesting, setSuggesting] = useState(false);
  const [result, setResult] = useState<{ companyName: string; value: string; warnings: string[] } | null>(() => {
    const warnings = initialWarnings?.filter((w) => WARNING_PREFIX.test(w)) ?? [];
    return warnings.length > 0 ? { companyName, value, warnings } : null;
  });
  const requestRef = useRef<AbortController | null>(null);
  const companyNameRef = useRef(companyName);

  useEffect(() => {
    companyNameRef.current = companyName;
  }, [companyName]);

  // Đóng dialog / đổi loại khách khi đang chờ → hủy, không điền vào form đã reset
  useEffect(() => () => requestRef.current?.abort(), []);

  async function handleSuggest() {
    if (suggesting || !companyName.trim()) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setSuggesting(true);
    setResult(null);
    try {
      const { data } = await suggestBusinessShortName(companyName.trim(), controller.signal);
      if (controller.signal.aborted) return;
      if (companyNameRef.current.trim() !== companyName.trim()) {
        toast.info("Tên doanh nghiệp vừa thay đổi, vui lòng bấm Gợi ý lại");
        return;
      }
      if (data.shortName) onSuggest(data.shortName);
      setResult({ companyName, value: data.shortName ?? value, warnings: data.warnings ?? [] });
    } catch (err) {
      if (controller.signal.aborted) return;
      toast.warning(getApiErrorMessage(err, "Không gợi ý được tên viết tắt"), {
        description: "Bạn vẫn có thể nhập tay tên viết tắt.",
      });
    } finally {
      if (!controller.signal.aborted) setSuggesting(false);
    }
  }

  const warnings =
    result && result.companyName === companyName && result.value === value ? result.warnings : [];

  return (
    <>
      <div className={cn("relative", className)}>
        {children({ readOnly: suggesting, className: canSuggest ? "pr-20" : "" })}
        {canSuggest && (
          <div className="absolute inset-y-0 right-1 flex items-center">
            <AppTooltip content={companyName.trim() ? undefined : "Nhập tên doanh nghiệp trước"}>
              <button
                type="button"
                onClick={handleSuggest}
                disabled={suggesting || !companyName.trim()}
                className="flex h-7 cursor-pointer items-center gap-1 rounded px-2 text-xs font-medium text-primary transition-colors hover:bg-primary-light disabled:cursor-not-allowed disabled:text-text-disabled disabled:hover:bg-transparent"
              >
                {suggesting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                Gợi ý
              </button>
            </AppTooltip>
          </div>
        )}
      </div>
      {error && <p className="mt-0.5 text-xs text-error">{error}</p>}
      {warnings.map((warning) => (
        <p key={warning} className="mt-0.5 text-xs text-warning">
          {formatWarning(warning)}
        </p>
      ))}
    </>
  );
}
