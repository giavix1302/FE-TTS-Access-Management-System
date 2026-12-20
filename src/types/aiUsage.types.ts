// GET /ai-usage — thống kê token AI. BE chỉ đếm token, không có số tiền.

/** Bộ đếm dùng chung cho `totals` và mọi dòng của daily / models / purposes / users */
export interface AiUsageCounters {
  /** Số lần gọi AI (extract hợp đồng tính 2 lần: đọc HĐ + khớp khách hàng) */
  requests: number;
  /** Đầu vào, đã gồm phần cached */
  inputTokens: number;
  cachedInputTokens: number;
  /** = inputTokens − cachedInputTokens */
  uncachedInputTokens: number;
  /** Đầu ra, đã gồm reasoning */
  outputTokens: number;
  /** Nằm TRONG outputTokens — không cộng thêm */
  reasoningTokens: number;
  /** Số chính để hiển thị và vẽ biểu đồ */
  totalTokens: number;
  /** Lần OpenAI không trả số token (token của các lần này tính là 0) */
  unreportedRequests: number;
  /** Lần có trả lời nhưng dùng không được (bị cắt / từ chối / sai định dạng) — vẫn tốn token */
  failedRequests: number;
}

export interface AiUsageTotals extends AiUsageCounters {
  /** false = có lần gọi không biết số token → số liệu có thể thiếu */
  allUsageReported: boolean;
}

export interface AiUsageDaily extends AiUsageCounters {
  /** yyyy-MM-dd (ngày giờ VN) */
  date: string;
}

export interface AiUsageModelRow extends AiUsageCounters {
  model: string;
}

export interface AiUsagePurposeRow extends AiUsageCounters {
  /** Mã kỹ thuật — dùng `getAiPurposeLabel()` để hiển thị */
  purpose: string;
}

export interface AiUsageUserRow extends AiUsageCounters {
  /** Thiếu key = lần gọi không gắn với người dùng nào (BE bỏ key khi null) */
  userId?: string;
  fullName?: string;
}

export interface AiUsageReport {
  from: string;
  to: string;
  periodDays: number;
  totals: AiUsageTotals;
  /** Đủ mọi ngày from → to, tăng dần, ngày không dùng = 0 */
  daily: AiUsageDaily[];
  /** 3 mảng dưới đã xếp theo totalTokens giảm dần — giữ nguyên thứ tự */
  models: AiUsageModelRow[];
  purposes: AiUsagePurposeRow[];
  users: AiUsageUserRow[];
}

export interface AiUsageParams {
  from: string;
  to: string;
  model?: string;
  userId?: string;
}
