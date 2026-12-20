import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { type ColumnDef, type PaginationState } from "@tanstack/react-table";
import { toast } from "sonner";
import { CheckCheck, Clock, FileText, RefreshCw, Truck } from "lucide-react";
import { getApiErrorMessage } from "@/utils/apiError";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { formatDate, formatDateTime } from "@/utils/format";
import { useNotificationStore } from "@/stores/notificationStore";
import { usePermission } from "@/hooks/usePermission";
import { getNotifications, markAllAsRead } from "@/api/notifications.api";
import { useOpenNotification } from "@/hooks/useOpenNotification";
import { NotificationIcon } from "@/components/shared/NotificationIcon";
import { getNotificationTypeConfig, NOTIFICATION_PHASE_CONFIG, NOTIFICATION_TYPE_CONFIG } from "@/constants/notification";
import { useDebounce } from "@/hooks/useDebounce";
import { FilterToolbar } from "@/components/shared/FilterToolbar";
import { DatePicker } from "@/components/shared/DatePicker";
import { PageHeader } from "@/components/shared/PageHeader";
import { DataTable } from "@/components/shared/DataTable";
import { Pagination } from "@/components/shared/Pagination";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { AppNotification } from "@/types/notification.types";

const PAGE_SIZE = 10;

// "" = tất cả (không gửi tham số)
const READ_OPTIONS = [
  { value: "false", label: "Chưa đọc" },
  { value: "true", label: "Đã đọc" },
];
const TYPE_OPTIONS = Object.entries(NOTIFICATION_TYPE_CONFIG).map(([value, c]) => ({ value, label: c.fullLabel }));
const PHASE_OPTIONS = [
  { value: "upcoming", label: "Sắp đến hạn" },
  { value: "overdue", label: "Quá hạn" },
  { value: "event", label: "Báo ngay" },
];

const CHIP = "inline-flex items-center rounded-full px-2.5 py-0.5 text-[length:var(--fs-sm)] font-medium";

// ─── Ô dùng chung cho bảng và thẻ mobile ──────────────────────────────────────

function TypeChips({ notification: n }: { notification: AppNotification }) {
  const type = getNotificationTypeConfig(n.type);
  const phase = NOTIFICATION_PHASE_CONFIG[n.phase] ?? NOTIFICATION_PHASE_CONFIG.event;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className={cn(CHIP, "bg-gray-100 text-gray-600")}>{type.label}</span>
      {phase.label && <span className={cn(CHIP, phase.badgeClassName)}>{phase.label}</span>}
    </div>
  );
}

function DueDate({ notification: n }: { notification: AppNotification }) {
  if (!n.dueDate) return null;
  return (
    <p className="text-[length:var(--fs-sm)] text-text-secondary">
      {getNotificationTypeConfig(n.type).dueDateLabel ?? "Đến hạn"}: {formatDate(n.dueDate)}
    </p>
  );
}

// Link tới xe / hợp đồng của thông báo — màn nên mở đứng trước. Thiếu quyền xem màn đó thì chỉ hiện chữ
function EntityLinks({
  notification: n,
  onFollow,
}: {
  notification: AppNotification;
  onFollow: (queryKey: readonly unknown[]) => void;
}) {
  const { hasPermission } = usePermission();
  const { vehicle, contract } = n.entity ?? {};

  const vehicleItem = vehicle && {
    key: "vehicle",
    icon: Truck,
    text: `${vehicle.model} (${vehicle.serialNumber})`,
    to: hasPermission("vehicles.view") ? `/vehicles/${vehicle.id}` : undefined,
    queryKey: QUERY_KEYS.vehicles.detail(vehicle.id),
  };
  const contractItem = contract && {
    key: "contract",
    icon: FileText,
    text: contract.contractNumber ?? "Xem hợp đồng",
    to: hasPermission("contracts.view") ? `/contracts/${contract.id}` : undefined,
    queryKey: QUERY_KEYS.contracts.detail(contract.id),
  };

  const ordered =
    getNotificationTypeConfig(n.type).target === "vehicle"
      ? [vehicleItem, contractItem]
      : [contractItem, vehicleItem];

  return ordered.map((item) => {
    if (!item) return null;
    const Icon = item.icon;
    const content = (
      <>
        <Icon size={14} className="shrink-0" />
        <span className="min-w-0 break-words">{item.text}</span>
      </>
    );
    const className = "flex min-w-0 max-w-full items-center gap-1.5 text-[length:var(--fs-sm)] font-medium";
    return item.to ? (
      <Link
        key={item.key}
        to={item.to}
        onClick={(e) => {
          e.stopPropagation(); // dòng cũng bấm được → không chuyển trang 2 lần
          onFollow(item.queryKey);
        }}
        className={cn(className, "cursor-pointer text-primary hover:underline")}
      >
        {content}
      </Link>
    ) : (
      <span key={item.key} className={cn(className, "text-text-secondary")}>
        {content}
      </span>
    );
  });
}

// ─── Ô chọn trong bộ lọc ──────────────────────────────────────────────────────

function FilterSelect({
  label,
  allLabel,
  value,
  options,
  onChange,
}: {
  label: string;
  allLabel: string;
  value: string;
  options: { value: string; label: string; disabled?: boolean }[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5 sm:col-span-2">
      <span className="text-[length:var(--fs-sm)] font-medium text-text-primary">{label}</span>
      <Select value={value || "_all"} onValueChange={(v) => onChange(v === "_all" ? "" : v)}>
        <SelectTrigger aria-label={label} className="w-full cursor-pointer border-border">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="_all">{allLabel}</SelectItem>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

// ─── NotificationsPage ────────────────────────────────────────────────────────

export default function NotificationsPage() {
  const queryClient = useQueryClient();
  const setUnreadCount = useNotificationStore((s) => s.setUnreadCount);
  const { open, markSeen } = useOpenNotification();
  const [search, setSearch] = useState("");
  const [readFilter, setReadFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [phaseFilter, setPhaseFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: PAGE_SIZE });

  const debouncedSearch = useDebounce(search.trim(), 400);
  const resetPage = () => setPagination((p) => ({ ...p, pageIndex: 0 }));
  // Đổi điều kiện lọc → về trang 1
  const filterBy = (set: (value: string) => void) => (value: string) => {
    set(value);
    resetPage();
  };

  // Loại đã chọn không có tình trạng hạn nào thì mục đó mờ (BE trả danh sách rỗng, không báo lỗi)
  const hasPhase = (type: string, phase: string) =>
    !type || getNotificationTypeConfig(type).phases.some((p) => p === phase);
  const phaseOptions = PHASE_OPTIONS.map((o) => ({ ...o, disabled: !hasPhase(typeFilter, o.value) }));
  const changeType = (type: string) => {
    if (phaseFilter && !hasPhase(type, phaseFilter)) setPhaseFilter("");
    filterBy(setTypeFilter)(type);
  };

  const params = {
    is_read: readFilter || undefined,
    search: debouncedSearch || undefined,
    type: typeFilter || undefined,
    phase: phaseFilter || undefined,
    from_date: fromDate || undefined,
    to_date: toDate || undefined,
    page: pagination.pageIndex + 1,
    page_size: pagination.pageSize,
  };
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: [...QUERY_KEYS.notifications.all, params],
    queryFn: () => getNotifications(params),
    // Không dùng cache 60 giây chung: quay lại trang / tab đã xem cũng gọi lại BE (thông báo đổi liên tục)
    staleTime: 0,
  });

  const notifications = data?.data ?? [];
  const meta = data?.meta;
  const unreadCount = meta?.unreadCount ?? 0;

  // Đánh dấu đã đọc ở tab "Chưa đọc" làm mất trang cuối → lùi về trang còn dữ liệu
  if (meta && pagination.pageIndex > 0 && pagination.pageIndex >= meta.totalPages) {
    setPagination((p) => ({ ...p, pageIndex: Math.max(meta.totalPages - 1, 0) }));
  }

  const serverUnreadCount = meta?.unreadCount;
  useEffect(() => {
    if (serverUnreadCount !== undefined) setUnreadCount(serverUnreadCount);
  }, [serverUnreadCount, setUnreadCount]);

  const { mutate: markAll, isPending: isMarkingAll } = useMutation({
    mutationFn: markAllAsRead,
    onSuccess: () => {
      setUnreadCount(0);
      toast.success("Đã đánh dấu tất cả là đã đọc");
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: QUERY_KEYS.notifications.all }),
  });

  const activeFilterCount = [readFilter, typeFilter, phaseFilter, fromDate, toDate].filter(Boolean).length;
  const emptyTitle = isError
    ? "Không tải được danh sách thông báo"
    : debouncedSearch || activeFilterCount > 0
      ? "Không tìm thấy thông báo phù hợp"
      : "Không có thông báo";

  const retryButton = (
    <Button size="sm" variant="outline" className="cursor-pointer" disabled={isFetching} onClick={() => refetch()}>
      <RefreshCw className={cn("mr-1 h-4 w-4", isFetching && "animate-spin")} />
      Thử lại
    </Button>
  );

  const statusChip = (n: AppNotification) => (
    <span
      className={cn(CHIP, "whitespace-nowrap", n.readAt ? "bg-gray-100 text-gray-600" : "bg-primary-light text-primary")}
    >
      {n.readAt ? "Đã đọc" : "Chưa đọc"}
    </span>
  );

  const columns: ColumnDef<AppNotification>[] = [
    {
      id: "message",
      header: "Thông báo",
      size: 370,
      cell: ({ row }) => {
        const n = row.original;
        return (
          <div className="flex items-start gap-3">
            <NotificationIcon notification={n} className="h-9 w-9" />
            <div className="min-w-0 flex-1">
              <AppTooltip content={n.message} onlyWhenTruncated>
                <p
                  className={cn(
                    "line-clamp-2 break-words leading-snug",
                    n.readAt ? "text-text-secondary" : "font-semibold text-text-primary",
                  )}
                >
                  {n.message}
                </p>
              </AppTooltip>
              <p className="mt-0.5 text-[length:var(--fs-sm)] text-text-secondary">{formatDateTime(n.sentAt)}</p>
            </div>
          </div>
        );
      },
    },
    {
      id: "type",
      header: "Loại",
      size: 190,
      cell: ({ row }) => (
        <div className="flex flex-col gap-1">
          <TypeChips notification={row.original} />
          <DueDate notification={row.original} />
        </div>
      ),
    },
    {
      id: "related",
      header: "Liên quan",
      size: 220,
      cell: ({ row }) => (
        <div className="flex flex-col items-start gap-1">
          <EntityLinks notification={row.original} onFollow={(queryKey) => markSeen(row.original, queryKey)} />
        </div>
      ),
    },
    {
      id: "status",
      header: "Trạng thái",
      size: 120,
      cell: ({ row }) => statusChip(row.original),
    },
  ];

  return (
    <div className="flex flex-col gap-3 lg:gap-4">
      <PageHeader
        title="Thông báo"
        actions={
            <AppTooltip content={unreadCount > 0 ? undefined : "Không còn thông báo chưa đọc"}>
              <Button
                onClick={() => markAll()}
                disabled={unreadCount === 0 || isMarkingAll}
                className="h-auto cursor-pointer gap-1.5 rounded-lg border-0 bg-primary px-3 py-1.5 text-[length:var(--fs-sm)] text-white shadow-sm hover:bg-primary-dark sm:px-4 sm:py-2 sm:text-[length:var(--fs-base)]"
              >
                <CheckCheck size={16} />
                <span className="hidden sm:inline">Đánh dấu tất cả đã đọc</span>
                <span className="sm:hidden">Đọc tất cả</span>
              </Button>
            </AppTooltip>
        }
      />

      <FilterToolbar
        search={search}
        onSearchChange={filterBy(setSearch)}
        searchPlaceholder="Tìm nội dung, số HĐ, xe..."
        activeFilterCount={activeFilterCount}
        onClearFilters={() => {
          setReadFilter("");
          setTypeFilter("");
          setPhaseFilter("");
          setFromDate("");
          setToDate("");
          resetPage();
        }}
      >
        <FilterSelect
          label="Trạng thái"
          allLabel="Tất cả"
          value={readFilter}
          options={READ_OPTIONS}
          onChange={filterBy(setReadFilter)}
        />
        <FilterSelect
          label="Loại thông báo"
          allLabel="Tất cả loại"
          value={typeFilter}
          options={TYPE_OPTIONS}
          onChange={changeType}
        />
        <FilterSelect
          label="Tình trạng hạn"
          allLabel="Tất cả"
          value={phaseFilter}
          options={phaseOptions}
          onChange={filterBy(setPhaseFilter)}
        />
        <div className="flex flex-col gap-1.5">
          <span className="text-[length:var(--fs-sm)] font-medium text-text-primary">Gửi từ ngày</span>
          <DatePicker
            value={fromDate}
            onChange={filterBy(setFromDate)}
            placeholder="Từ ngày"
            maxDate={toDate}
            className="w-full"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[length:var(--fs-sm)] font-medium text-text-primary">Đến ngày</span>
          <DatePicker
            value={toDate}
            onChange={filterBy(setToDate)}
            placeholder="Đến ngày"
            minDate={fromDate}
            className="w-full"
          />
        </div>
      </FilterToolbar>

      <div className="rounded-lg border border-border bg-bg-card p-3 shadow-card">
        {/* Table — desktop */}
        <div className="hidden sm:block">
          <DataTable
            columns={columns}
            data={notifications}
            loading={isLoading}
            pagination={pagination}
            pageCount={meta?.totalPages ?? 1}
            onPaginationChange={setPagination}
            onRowClick={(n) => open(n)}
            // Cột co theo tỷ lệ; hẹp hơn mức này mới cuộn ngang
            minTableWidth={820}
            emptyTitle={emptyTitle}
            emptyDescription={
              isError ? "Đã có lỗi khi tải dữ liệu, vui lòng thử lại" : "Thông báo mới sẽ hiện ở đây"
            }
            emptyAction={isError ? retryButton : undefined}
          />
        </div>

        {/* Card list — mobile */}
        <div className="flex flex-col gap-3 sm:hidden">
          {isLoading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="space-y-2 rounded-xl border border-border bg-bg-card p-4">
                <div className="h-4 w-2/3 animate-pulse rounded bg-bg-page" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-bg-page" />
                <div className="h-3 w-1/3 animate-pulse rounded bg-bg-page" />
              </div>
            ))
          ) : notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-bg-card py-16">
              <p className="text-[length:var(--fs-base)] text-text-secondary">{emptyTitle}</p>
              {isError && retryButton}
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                onClick={() => open(n)}
                className="flex cursor-pointer flex-col gap-3 rounded-xl border border-border bg-bg-card p-4 transition-all hover:border-primary hover:shadow-sm"
              >
                <div className="flex items-start gap-3">
                  <NotificationIcon notification={n} className="h-9 w-9" />
                  <p
                    className={cn(
                      "min-w-0 flex-1 break-words text-[length:var(--fs-base)] leading-snug",
                      n.readAt ? "text-text-secondary" : "font-semibold text-text-primary",
                    )}
                  >
                    {n.message}
                  </p>
                </div>
                <Separator />
                <TypeChips notification={n} />
                <DueDate notification={n} />
                <div className="flex flex-col items-start gap-1">
                  <EntityLinks notification={n} onFollow={(queryKey) => markSeen(n, queryKey)} />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1 text-[length:var(--fs-sm)] text-text-secondary">
                    <Clock size={12} />
                    {formatDateTime(n.sentAt)}
                  </span>
                  {statusChip(n)}
                </div>
              </div>
            ))
          )}

          {/* Pagination mobile */}
          {!isLoading && meta && (
            <Pagination
              pageIndex={pagination.pageIndex}
              totalPages={meta.totalPages}
              onPageChange={(pageIndex) => setPagination((p) => ({ ...p, pageIndex }))}
              pageSize={pagination.pageSize}
              onPageSizeChange={(pageSize) => setPagination({ pageIndex: 0, pageSize })}
            />
          )}
        </div>
      </div>
    </div>
  );
}
