import axiosInstance from "@/api/axios";
import type { TaxPayer } from "@/types/customer.types";

// Tra cứu MST — GET /tax-payers/{taxCode}. Gọi khi người dùng bấm nút, KHÔNG gọi theo từng ký tự (tốn hạn mức nhà cung cấp).
// Lỗi: 400/404 có details[].field = "taxCode"; 503 (TAX_LOOKUP_UNAVAILABLE/DISABLED), 429 không có field → toast
export const lookupTaxPayer = (taxCode: string): Promise<TaxPayer> =>
  axiosInstance.get(`/tax-payers/${encodeURIComponent(taxCode.trim())}`).then((r) => r.data.data);
