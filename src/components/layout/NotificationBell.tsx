import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Bell, CheckCheck } from "lucide-react";
import { getNotifications, markAllAsRead } from "@/api/notifications.api";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { NotificationIcon } from "@/components/shared/NotificationIcon";
import { CountBadge } from "@/components/shared/CountBadge";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { NOTIFICATION_PHASE_CONFIG } from "@/constants/notification";
import { useOpenNotification } from "@/hooks/useOpenNotification";
import { useNotificationStore } from "@/stores/notificationStore";
import { getApiErrorMessage } from "@/utils/apiError";
import { formatDateTime } from "@/utils/format";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { cn } from "@/lib/utils";
import type { AppNotification } from "@/types/notification.types";

const PREVIEW_SIZE = 8;
// Trễ mở: lướt chuột ngang qua không bật popup. Trễ đóng: kịp đưa chuột từ chuông xuống popup
const OPEN_DELAY = 100;
const CLOSE_DELAY = 200;

// Chỉ mount khi popup mở → mỗi lần mở tải lại danh sách
function NotificationPreview({
  onSelect,
  onViewAll,
}: {
  onSelect: (notification: AppNotification) => void;
  onViewAll: () => void;
}) {
  const queryClient = useQueryClient();
  const setUnreadCount = useNotificationStore((s) => s.setUnreadCount);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: [...QUERY_KEYS.notifications.all, "popup"],
    queryFn: () => getNotifications({ page_size: PREVIEW_SIZE }),
    staleTime: 0,
    meta: { silentError: true },
  });

  // Số trên chuông khớp với danh sách vừa tải (polling 60 giây có thể đang trễ)
  const unreadCount = data?.meta.unreadCount;
  useEffect(() => {
    if (unreadCount !== undefined) setUnreadCount(unreadCount);
  }, [unreadCount, setUnreadCount]);

  const { mutate: markAll, isPending: isMarkingAll } = useMutation({
    mutationFn: markAllAsRead,
    onSuccess: () => setUnreadCount(0),
    onError: (err) => toast.error(getApiErrorMessage(err)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: QUERY_KEYS.notifications.all }),
  });

  const items = data?.data ?? [];

  return (
    <>
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <p className="text-[length:var(--fs-base)] font-semibold text-text-primary">Thông báo</p>
        <button
          type="button"
          onClick={() => markAll()}
          disabled={!unreadCount || isMarkingAll}
          className="flex cursor-pointer items-center gap-1 text-[length:var(--fs-xs)] font-medium text-primary hover:underline disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:no-underline"
        >
          <CheckCheck size={14} />
          Đánh dấu tất cả đã đọc
        </button>
      </div>

      <div className="max-h-[min(420px,60dvh)] overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {isLoading ? (
          <p className="py-10 text-center text-[length:var(--fs-body)] text-text-secondary">Đang tải...</p>
        ) : isError && !data ? (
          <div className="flex flex-col items-center gap-2 py-8 text-[length:var(--fs-body)] text-text-secondary">
            Không tải được thông báo
            <button type="button" onClick={() => refetch()} className="cursor-pointer font-medium text-primary hover:underline">
              Thử lại
            </button>
          </div>
        ) : items.length === 0 ? (
          <p className="py-10 text-center text-[length:var(--fs-body)] text-text-secondary">Không có thông báo</p>
        ) : (
          items.map((n) => {
            const isUnread = !n.readAt;
            const phaseLabel = NOTIFICATION_PHASE_CONFIG[n.phase]?.label;
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => onSelect(n)}
                className={cn(
                  "flex w-full cursor-pointer gap-3 border-b border-border bg-bg-card px-4 py-3 text-left outline-none last:border-b-0 hover:bg-bg-page focus-visible:bg-bg-page",
                )}
              >
                <NotificationIcon notification={n} className="h-9 w-9" />
                <span className="min-w-0 flex-1">
                  <AppTooltip content={n.message} side="left" onlyWhenTruncated>
                    <span
                      className={cn(
                        "line-clamp-2 break-words text-[length:var(--fs-body)] leading-snug",
                        isUnread ? "font-medium text-text-primary" : "text-text-secondary",
                      )}
                    >
                      {n.message}
                    </span>
                  </AppTooltip>
                  <span className="mt-1 flex flex-wrap items-center gap-x-2 text-[length:var(--fs-xs)] text-text-secondary">
                    {phaseLabel && <span className="font-medium">{phaseLabel}</span>}
                    <span>{formatDateTime(n.sentAt)}</span>
                  </span>
                </span>
                {isUnread && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />}
              </button>
            );
          })
        )}
      </div>

      <button
        type="button"
        onClick={onViewAll}
        className="w-full cursor-pointer border-t border-border py-2.5 text-center text-[length:var(--fs-body)] font-medium text-primary hover:bg-primary-light"
      >
        Xem tất cả thông báo
      </button>
    </>
  );
}

/**
 * Chuông ở Topbar. Chuột: rê vào mở popup, bấm chuông sang trang Thông báo.
 * Cảm ứng / bàn phím (không có hover): bấm chuông mở / đóng popup.
 */
export function NotificationBell() {
  const navigate = useNavigate();
  const unreadCount = useNotificationStore((s) => s.unreadCount);
  const { open: openNotification } = useOpenNotification();
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const pointerType = useRef<string | null>(null);
  // Mở bằng hover thì không được cướp focus của ô đang gõ
  const openedByHover = useRef(false);

  const cancelTimer = () => window.clearTimeout(timer.current);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const setOpenNow = (next: boolean) => {
    cancelTimer();
    setOpen(next);
  };

  const handlePointerEnter = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    cancelTimer();
    if (open) return;
    timer.current = window.setTimeout(() => {
      openedByHover.current = true;
      setOpen(true);
    }, OPEN_DELAY);
  };

  const handlePointerLeave = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    cancelTimer();
    timer.current = window.setTimeout(() => setOpen(false), CLOSE_DELAY);
  };

  const keepFocus = (e: Event) => {
    if (openedByHover.current) e.preventDefault();
  };

  const goToList = () => {
    setOpenNow(false);
    navigate("/notifications");
  };

  return (
    <Popover open={open} onOpenChange={setOpenNow}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={unreadCount > 0 ? `Thông báo, ${unreadCount} chưa đọc` : "Thông báo"}
          onPointerEnter={handlePointerEnter}
          onPointerLeave={handlePointerLeave}
          onPointerDown={(e) => (pointerType.current = e.pointerType)}
          onClick={(e) => {
            e.preventDefault(); // tự điều khiển đóng / mở, không để Radix toggle
            const type = pointerType.current;
            pointerType.current = null; // bấm bằng bàn phím không có pointerdown
            if (type === "mouse") goToList();
            else {
              openedByHover.current = false;
              setOpenNow(!open);
            }
          }}
          className={cn(
            "relative cursor-pointer rounded p-1 transition-colors hover:text-[#1A5FAB]",
            open ? "text-[#1A5FAB]" : "text-[#718096]",
          )}
        >
          <Bell size={20} />
          {unreadCount > 0 && (
            <CountBadge
              count={unreadCount}
              max={99}
              // top 5.5px: header cao 63px (trừ viền) nên nút rơi vào nửa pixel → bù để chấm nằm trên pixel nguyên
              className="absolute -right-1.5 -top-[5.5px] bg-[#E74C3C] text-white"
            />
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        collisionPadding={8}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        onOpenAutoFocus={keepFocus}
        onCloseAutoFocus={keepFocus}
        className="w-[380px] max-w-[calc(100vw-1rem)] overflow-hidden border-border p-0"
      >
        <NotificationPreview
          onSelect={(n) => {
            setOpenNow(false);
            openNotification(n, "/notifications");
          }}
          onViewAll={goToList}
        />
      </PopoverContent>
    </Popover>
  );
}
