import { getNotificationTypeConfig, NOTIFICATION_PHASE_CONFIG } from "@/constants/notification";
import { cn } from "@/lib/utils";
import type { AppNotification } from "@/types/notification.types";

/** Icon tròn của thông báo: hình theo `type`, màu theo `phase` */
export function NotificationIcon({
  notification,
  className,
}: {
  notification: AppNotification;
  className?: string;
}) {
  const Icon = getNotificationTypeConfig(notification.type).icon;
  const phase = NOTIFICATION_PHASE_CONFIG[notification.phase] ?? NOTIFICATION_PHASE_CONFIG.event;

  return (
    <span
      className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full", phase.iconClassName, className)}
    >
      <Icon size={18} />
    </span>
  );
}
