// Mã `purpose` (= tên schema của từng profile extract bên BE) → nhãn tiếng Việt.
// Đã đối chiếu với `*DocumentAiProfile.cs` / `ContractCustomerMatcher.cs`. Thêm profile mới bên BE thì thêm vào đây.
export const AI_PURPOSE_LABELS: Record<string, string> = {
  contract_extraction: "Đọc hợp đồng",
  contract_customer_match: "Khớp khách hàng",
  addendum_extraction: "Đọc phụ lục",
  invoice_extraction: "Đọc hoá đơn",
  payment_request_extraction: "Đọc đề nghị thanh toán",
  acceptance_extraction: "Đọc biên bản nghiệm thu",
  insurance_extraction: "Đọc bảo hiểm",
  inspection_extraction: "Đọc kiểm định",
  vehicle_extraction: "Đọc thông tin xe",
  customer_short_name: "Gợi ý tên viết tắt",
};

/** Mã lạ → hiện nguyên mã */
export const getAiPurposeLabel = (purpose: string): string =>
  AI_PURPOSE_LABELS[purpose] ?? purpose;

/** Khoảng tối đa BE cho phép (cả ngày đầu và cuối) */
export const AI_USAGE_MAX_DAYS = 366;
