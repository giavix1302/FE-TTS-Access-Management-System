import { useEffect, useRef, useState, type Ref } from "react";
import { Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { lookupTaxPayer } from "@/api/tax-payers.api";
import { TAX_PAYER_ACTIVE_STATUS, type TaxPayer } from "@/types/customer.types";
import { cn } from "@/lib/utils";
import { getApiError } from "@/utils/apiError";
import { isValidTaxCode, normalizeTaxCode, TAX_CODE_MESSAGE } from "@/utils/taxCode";

/**
 * Ô mã số thuế + nút "Kiểm tra" (hoặc Enter), dùng ở mọi form THÊM khách hàng doanh nghiệp.
 * Chỉ tra cứu khi bấm, không gọi theo từng ký tự (tốn hạn mức nhà cung cấp)
 */
export function TaxCodeLookupInput({
  value,
  onChange,
  onFound,
  onError,
  inputRef,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  /** Điền dữ liệu vào form. `taxId` đã có sẵn dấu "-" của mã chi nhánh nên điền nguyên */
  onFound: (taxPayer: TaxPayer) => void;
  /** Lỗi thuộc ô MST (sai định dạng, không tìm thấy); lỗi khác đã toast */
  onError: (message: string) => void;
  inputRef?: Ref<HTMLInputElement>;
  className?: string;
}) {
  const [looking, setLooking] = useState(false);
  const canLookup = isValidTaxCode(value);

  // Đóng form / đổi loại khách lúc đang tra → bỏ kết quả, tránh điền vào form đã làm mới
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function handleLookup() {
    if (looking) return;
    if (!canLookup) {
      onError(TAX_CODE_MESSAGE);
      return;
    }
    setLooking(true);
    try {
      // Ô khóa (readOnly) trong lúc chờ nên kết quả luôn khớp MST đang hiển thị
      const taxPayer = await lookupTaxPayer(normalizeTaxCode(value));
      if (!mounted.current) return;
      onFound(taxPayer);
      if (taxPayer.status && taxPayer.status !== TAX_PAYER_ACTIVE_STATUS) {
        toast.warning(`Tình trạng: ${taxPayer.status}`);
      } else {
        toast.success("Đã điền thông tin từ mã số thuế");
      }
    } catch (err) {
      if (!mounted.current) return;
      const { message, details } = getApiError(err);
      const detail = details?.find((d) => d.field.toLowerCase() === "taxcode");
      if (detail) onError(detail.message);
      else toast.error(message ?? "Không tra cứu được mã số thuế, vui lòng thử lại.");
    } finally {
      if (mounted.current) setLooking(false);
    }
  }

  return (
    <div className="relative mt-1">
      <input
        ref={inputRef}
        name="taxCode"
        value={value}
        onChange={(e) => onChange(normalizeTaxCode(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            handleLookup();
          }
        }}
        readOnly={looking}
        // Không dùng inputMode="numeric": bàn phím số iOS không có phím "-" của mã chi nhánh
        className={cn(className, "pr-24")}
      />
      <button
        type="button"
        onClick={handleLookup}
        disabled={!canLookup || looking}
        className="absolute right-1 top-1/2 flex h-7 -translate-y-1/2 cursor-pointer items-center gap-1 rounded px-2 text-xs font-medium text-primary transition-colors hover:bg-primary-light disabled:cursor-not-allowed disabled:text-text-disabled disabled:hover:bg-transparent"
      >
        {looking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
        Kiểm tra
      </button>
    </div>
  );
}
