import { AppTooltip } from "@/components/shared/AppTooltip";
import { EmptyState } from "@/components/shared/EmptyState";
import { formatNumber } from "@/utils/format";
import type { AiUsageCounters } from "@/types/aiUsage.types";

export interface BreakdownRow {
  key: string;
  label: string;
  /** Dòng không gắn người dùng ("Hệ thống") — hiện chữ nghiêng */
  muted?: boolean;
  counters: AiUsageCounters;
}

const TH =
  "px-3 py-2 text-right text-[length:var(--fs-sm)] font-semibold uppercase tracking-wide text-text-secondary";

// Ô Lượt gọi: số lượt + chip lỗi / thiếu số token (chỉ hiện khi > 0)
function RequestsCell({ c }: { c: AiUsageCounters }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      <span>{formatNumber(c.requests)}</span>
      {c.failedRequests > 0 && (
        <AppTooltip content="Số lần AI trả kết quả dùng không được (bị cắt, từ chối, sai định dạng). Vẫn tốn token.">
          <span className="rounded-full bg-error-light px-1.5 py-0.5 text-[length:var(--fs-xs)] font-medium text-error">
            {formatNumber(c.failedRequests)} lỗi
          </span>
        </AppTooltip>
      )}
      {c.unreportedRequests > 0 && (
        <AppTooltip content="Số lần AI không trả số token nên token của các lần này tính là 0.">
          <span className="rounded-full bg-warning-light px-1.5 py-0.5 text-[length:var(--fs-xs)] font-medium text-warning">
            {formatNumber(c.unreportedRequests)} thiếu số liệu
          </span>
        </AppTooltip>
      )}
    </div>
  );
}

interface AiUsageBreakdownCardProps {
  title: string;
  /** Cột tên: "Model" / "Mục đích" / "Người dùng" */
  nameHeader: string;
  rows: BreakdownRow[];
}

// Thứ tự dòng giữ nguyên theo BE (đã xếp totalTokens nhiều nhất lên đầu)
export function AiUsageBreakdownCard({ title, nameHeader, rows }: AiUsageBreakdownCardProps) {
  const maxTotal = Math.max(1, ...rows.map((r) => r.counters.totalTokens));

  return (
    <div className="rounded-lg border border-border bg-bg-card p-[var(--sp-card)] shadow-card">
      <p className="mb-3 border-b border-border pb-3 text-[length:var(--fs-nav)] font-semibold text-text-primary">
        {title}
      </p>

      {rows.length === 0 ? (
        <EmptyState title="Chưa có dữ liệu" />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-[length:var(--fs-base)]">
            <thead>
              <tr className="border-b border-border bg-[#F4F6F8]">
                <th className={`${TH} text-left`}>{nameHeader}</th>
                <th className={TH}>Lượt gọi</th>
                <th className={`${TH} hidden sm:table-cell`}>Đầu vào</th>
                <th className={`${TH} hidden sm:table-cell`}>Đầu ra</th>
                <th className={TH}>Tổng token</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const pct = Math.round((r.counters.totalTokens / maxTotal) * 100);
                return (
                  <tr
                    key={r.key}
                    className="border-b border-border transition-colors last:border-0 hover:bg-[#F4F6F8]"
                  >
                    <td className="min-w-[140px] px-3 py-2">
                      <p
                        className={`truncate font-medium ${r.muted ? "italic text-text-secondary" : "text-text-primary"}`}
                      >
                        {r.label}
                      </p>
                      <div className="mt-1 h-[6px] w-full overflow-hidden rounded-full bg-primary-light">
                        <div
                          className="h-full rounded-full bg-primary transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right text-text-primary">
                      <RequestsCell c={r.counters} />
                    </td>
                    <td className="hidden px-3 py-2 text-right text-text-primary sm:table-cell">
                      {formatNumber(r.counters.inputTokens)}
                    </td>
                    <td className="hidden px-3 py-2 text-right text-text-primary sm:table-cell">
                      {formatNumber(r.counters.outputTokens)}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-text-primary">
                      {formatNumber(r.counters.totalTokens)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
