import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AlertTriangle, ShieldOff, Sparkles } from "lucide-react";
import { usePermission } from "@/hooks/usePermission";
import { useDebounce } from "@/hooks/useDebounce";
import { getAiUsage } from "@/api/ai-usage.api";
import { getUsers } from "@/api/users.api";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { getApiErrorMessage, getApiErrorStatus } from "@/utils/apiError";
import { formatNumber, shortId, todayInVietnam } from "@/utils/format";
import { AI_USAGE_PRESETS, countDaysInclusive } from "@/utils/aiUsage";
import { AI_USAGE_MAX_DAYS, getAiPurposeLabel } from "@/constants/aiUsage";
import type { AiUsageCounters } from "@/types/aiUsage.types";
import type { User } from "@/types/user.types";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { DatePicker } from "@/components/shared/DatePicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AiUsageDailyChart } from "@/pages/ai-usage/components/AiUsageDailyChart";
import {
  AiUsageBreakdownCard,
  type BreakdownRow,
} from "@/pages/ai-usage/components/AiUsageBreakdownCard";

const LABEL = "text-[length:var(--fs-sm)] font-medium text-text-primary";
const CARD = "rounded-lg border border-border bg-bg-card p-[var(--sp-card)] shadow-card";
const CARD_TITLE =
  "mb-3 border-b border-border pb-3 text-[length:var(--fs-nav)] font-semibold text-text-primary";

function StatCard({
  label,
  value,
  sub,
  highlight,
}: {
  label: string;
  value: string;
  sub?: React.ReactNode;
  highlight?: boolean;
}) {
  return (
    <div className={`${CARD} flex flex-col gap-2`}>
      <p className="text-[length:var(--fs-sm)] font-medium uppercase tracking-wide text-text-secondary">
        {label}
      </p>
      <p
        className={`text-[length:var(--fs-display)] font-bold leading-none ${highlight ? "text-primary" : "text-text-primary"}`}
      >
        {value}
      </p>
      {sub && <div className="text-[length:var(--fs-sm)] text-text-secondary">{sub}</div>}
    </div>
  );
}

function StatCardSkeleton() {
  return (
    <div className={`${CARD} flex flex-col gap-3`}>
      <Skeleton className="h-4 w-28 rounded" />
      <Skeleton className="h-8 w-24 rounded" />
      <Skeleton className="h-3 w-36 rounded" />
    </div>
  );
}

const toRows = <T extends AiUsageCounters>(
  items: T[],
  map: (item: T, index: number) => Omit<BreakdownRow, "counters">,
): BreakdownRow[] => items.map((item, i) => ({ ...map(item, i), counters: item }));

export default function AiUsagePage() {
  const { hasPermission } = usePermission();
  const canView = hasPermission("ai_usage.view");
  const canListUsers = hasPermission("users.view");

  // Mặc định: từ đầu tháng đến hôm nay (giờ VN — BE cũng tính ngày theo giờ VN)
  const [from, setFrom] = useState(() => `${todayInVietnam().slice(0, 8)}01`);
  const [to, setTo] = useState(() => todayInVietnam());
  const [model, setModel] = useState("");
  const [userId, setUserId] = useState("");

  const debouncedModel = useDebounce(model.trim(), 400);

  // BE từ chối khoảng > 366 ngày → báo ngay, không gọi
  const periodDays = countDaysInclusive(from, to);
  const rangeError =
    periodDays > AI_USAGE_MAX_DAYS ? `Khoảng thời gian tối đa ${AI_USAGE_MAX_DAYS} ngày` : null;

  const params = {
    from,
    to,
    model: debouncedModel || undefined,
    userId: userId || undefined,
  };

  const { data, isLoading, isError, error, isFetching, refetch } = useQuery({
    queryKey: QUERY_KEYS.aiUsage.report(params),
    queryFn: () => getAiUsage(params),
    enabled: canView && !rangeError,
    placeholderData: keepPreviousData, // đổi bộ lọc không nháy trắng
    meta: { silentError: true }, // lỗi hiện inline bên dưới
  });

  const { data: usersData } = useQuery({
    queryKey: [...QUERY_KEYS.users.all, { page: 1, pageSize: 100 }],
    queryFn: () => getUsers({ page: 1, page_size: 100 }),
    enabled: canView && canListUsers,
  });
  const users: User[] = usersData?.data ?? [];

  const isForbidden = isError && getApiErrorStatus(error) === 403;

  if (!canView || isForbidden) {
    return (
      <div className="flex flex-col gap-3 lg:gap-4">
        <PageHeader title="Thống kê sử dụng AI" />
        <div className="rounded-lg border border-border bg-bg-card">
          <EmptyState
            icon={<ShieldOff className="h-7 w-7 text-text-secondary" />}
            title="Không có quyền xem thống kê AI"
            description="Liên hệ quản trị viên nếu bạn cần truy cập."
          />
        </div>
      </div>
    );
  }

  const activePreset = AI_USAGE_PRESETS.find((p) => {
    const r = p.range();
    return r.from === from && r.to === to;
  })?.key;

  const totals = data?.totals;
  const hasData = !!totals && totals.requests > 0;
  const showLoading = isLoading && !rangeError;

  return (
    <div className="flex flex-col gap-3 lg:gap-4">
      <PageHeader
        title="Thống kê sử dụng AI"
        subtitle="Lượng token của các lần gọi AI (đọc file hợp đồng, hoá đơn…). Chỉ thống kê token, không có số tiền."
      />

      {/* ── Bộ lọc ── */}
      <div className={`${CARD} flex flex-col gap-3`}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-1.5">
            <span className={LABEL}>Từ ngày</span>
            <DatePicker value={from} onChange={setFrom} maxDate={to} className="w-full" />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className={LABEL}>Đến ngày</span>
            <DatePicker value={to} onChange={setTo} minDate={from} className="w-full" />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className={LABEL}>Model</span>
            <Input
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="Lọc theo tên model"
              className="border-border"
            />
          </div>
          {canListUsers && (
            <div className="flex flex-col gap-1.5">
              <span className={LABEL}>Người dùng</span>
              <Select value={userId || "_all"} onValueChange={(v) => setUserId(v === "_all" ? "" : v)}>
                <SelectTrigger className="w-full cursor-pointer border-border">
                  <SelectValue placeholder="Tất cả người dùng" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="_all">Tất cả người dùng</SelectItem>
                  {users.map((u) => (
                    <SelectItem key={u.id} value={String(u.id)}>
                      {u.fullName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {AI_USAGE_PRESETS.map((p) => (
            <Button
              key={p.key}
              type="button"
              variant={activePreset === p.key ? "default" : "outline"}
              size="sm"
              className={`cursor-pointer ${activePreset === p.key ? "bg-primary text-white hover:bg-primary-dark" : "border-border"}`}
              onClick={() => {
                const r = p.range();
                setFrom(r.from);
                setTo(r.to);
              }}
            >
              {p.label}
            </Button>
          ))}
          {rangeError && (
            <span className="text-[length:var(--fs-sm)] font-medium text-error">{rangeError}</span>
          )}
        </div>
      </div>

      {rangeError ? null : isError ? (
        <div className="rounded-lg border border-border bg-bg-card">
          <EmptyState
            title="Không tải được thống kê"
            description={getApiErrorMessage(error, "Đã có lỗi xảy ra, vui lòng thử lại sau.")}
            action={
              <Button
                type="button"
                variant="outline"
                className="cursor-pointer border-border"
                onClick={() => refetch()}
              >
                Thử lại
              </Button>
            }
          />
        </div>
      ) : (
        <div
          className={`flex flex-col gap-3 transition-opacity lg:gap-4 ${isFetching && !showLoading ? "opacity-60" : ""}`}
        >
          {/* Token có thể thiếu */}
          {totals && !totals.allUsageReported && (
            <div className="flex items-start gap-2 rounded-lg border border-warning bg-warning-light px-3 py-2 text-[length:var(--fs-base)] text-text-primary">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <p>
                <span className="font-semibold">Số token có thể thiếu.</span>{" "}
                {formatNumber(totals.unreportedRequests)} lần gọi AI không trả số token nên được tính là 0.
              </p>
            </div>
          )}

          {/* ── Thẻ tổng ── */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            {showLoading || !totals ? (
              Array.from({ length: 4 }).map((_, i) => <StatCardSkeleton key={i} />)
            ) : (
              <>
                <StatCard
                  highlight
                  label="Tổng token"
                  value={formatNumber(totals.totalTokens)}
                  sub={`Trung bình ${formatNumber(Math.round(totals.totalTokens / Math.max(1, data?.periodDays ?? periodDays)))} token/ngày`}
                />
                <StatCard
                  label="Token đầu vào"
                  value={formatNumber(totals.inputTokens)}
                  sub={`Từ cache: ${formatNumber(totals.cachedInputTokens)}`}
                />
                <StatCard
                  label="Token đầu ra"
                  value={formatNumber(totals.outputTokens)}
                  sub={`Trong đó suy nghĩ: ${formatNumber(totals.reasoningTokens)}`}
                />
                <StatCard
                  label="Lượt gọi AI"
                  value={formatNumber(totals.requests)}
                  sub={
                    <span className={totals.failedRequests > 0 ? "font-medium text-error" : ""}>
                      {formatNumber(totals.failedRequests)} lượt lỗi
                    </span>
                  }
                />
              </>
            )}
          </div>

          {showLoading ? (
            <div className={CARD}>
              <Skeleton className="h-[240px] w-full rounded-md" />
            </div>
          ) : !data || !hasData ? (
            <div className="rounded-lg border border-border bg-bg-card">
              <EmptyState
                icon={<Sparkles className="h-7 w-7 text-text-secondary" />}
                title="Chưa có lượt gọi AI nào"
                description="Không có lượt gọi nào trong khoảng thời gian và bộ lọc này. Số liệu chỉ có từ lúc tính năng thống kê được triển khai."
              />
            </div>
          ) : (
            <>
              <div className={CARD}>
                <p className={CARD_TITLE}>Token theo ngày</p>
                <AiUsageDailyChart data={data.daily} />
              </div>

              <div className="grid grid-cols-1 gap-3 xl:grid-cols-2 lg:gap-4">
                <AiUsageBreakdownCard
                  title="Theo model"
                  nameHeader="Model"
                  rows={toRows(data.models, (m) => ({ key: m.model, label: m.model || "Không rõ" }))}
                />
                <AiUsageBreakdownCard
                  title="Theo mục đích"
                  nameHeader="Mục đích"
                  rows={toRows(data.purposes, (p) => ({
                    key: p.purpose,
                    label: getAiPurposeLabel(p.purpose),
                  }))}
                />
              </div>

              <AiUsageBreakdownCard
                title="Theo người dùng"
                nameHeader="Người dùng"
                rows={toRows(data.users, (u, i) => ({
                  // Dòng không có userId = lần gọi không gắn với người dùng nào
                  key: u.userId != null ? `u-${u.userId}` : `system-${i}`,
                  label: u.fullName || (u.userId != null ? `Người dùng #${shortId(u.userId)}` : "Hệ thống"),
                  muted: u.userId == null,
                }))}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}
