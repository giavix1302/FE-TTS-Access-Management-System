import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { markAsRead } from "@/api/notifications.api";
import { getNotificationTypeConfig } from "@/constants/notification";
import { usePermission } from "@/hooks/usePermission";
import { getApiErrorMessage } from "@/utils/apiError";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { AppNotification } from "@/types/notification.types";

/** Mở thông báo: đánh dấu đã đọc + sang trang chi tiết. Dùng chung cho popup chuông và trang Thông báo */
export function useOpenNotification() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = usePermission();

  const { mutate: markRead, isPending: isMarkingRead } = useMutation({
    mutationFn: markAsRead,
    onError: (err) => toast.error(getApiErrorMessage(err)),
    // Prefix `notifications` gồm cả unreadCount. Invalidate cả khi lỗi: thông báo có thể đã biến mất (404)
    onSettled: () => queryClient.invalidateQueries({ queryKey: QUERY_KEYS.notifications.all }),
  });

  // Màn nên mở theo loại; thiếu quyền xem / không có đối tượng đó thì lấy màn còn lại, cả hai đều không → undefined
  const getTarget = (n: AppNotification) => {
    const { vehicle, contract } = n.entity ?? {};
    const vehicleTarget =
      vehicle && hasPermission("vehicles.view")
        ? { to: `/vehicles/${vehicle.id}`, queryKey: QUERY_KEYS.vehicles.detail(vehicle.id) }
        : undefined;
    const contractTarget =
      contract && hasPermission("contracts.view")
        ? { to: `/contracts/${contract.id}`, queryKey: QUERY_KEYS.contracts.detail(contract.id) }
        : undefined;
    return getNotificationTypeConfig(n.type).target === "vehicle"
      ? (vehicleTarget ?? contractTarget)
      : (contractTarget ?? vehicleTarget);
  };

  /** Người dùng đã xem nội dung: đánh dấu đã đọc, và tải lại trang đích vì thông báo nghĩa là dữ liệu vừa đổi */
  const markSeen = (n: AppNotification, queryKey?: readonly unknown[]) => {
    if (!n.readAt) markRead(n.id);
    if (queryKey) queryClient.invalidateQueries({ queryKey });
  };

  /** `fallback`: nơi đến khi không mở được trang chi tiết nào */
  const open = (n: AppNotification, fallback?: string) => {
    const target = getTarget(n);
    markSeen(n, target?.queryKey);
    const to = target?.to ?? fallback;
    if (to) navigate(to);
  };

  return { open, getTarget, markSeen, markRead, isMarkingRead };
}
