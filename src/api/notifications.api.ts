import axiosInstance from "@/api/axios";
import type {
  NotificationListResponse,
  NotificationRoleOption,
  NotificationRule,
  NotificationSettings,
  UpdateNotificationRuleInput,
} from "@/types/notification.types";

export const getNotifications = (params?: Record<string, unknown>): Promise<NotificationListResponse> =>
  axiosInstance.get("/notifications", { params }).then((r) => r.data);

export const getUnreadCount = () =>
  axiosInstance.get("/notifications/unread-count").then((r) => r.data);

export const markAsRead = (id: string) =>
  axiosInstance.patch(`/notifications/${id}/read`).then((r) => r.data);

export const markAllAsRead = () =>
  axiosInstance.patch("/notifications/read-all").then((r) => r.data);

// ─── Cấu hình (quyền notifications.manage) ────────────────────────────────────

export const getNotificationRules = (): Promise<NotificationRule[]> =>
  axiosInstance.get("/notification-rules").then((r) => r.data.data);

export const getNotificationRecipientOptions = (type: string): Promise<NotificationRoleOption[]> =>
  axiosInstance.get(`/notification-rules/${type}/recipients`).then((r) => r.data.data);

export const updateNotificationRule = (
  type: string,
  body: UpdateNotificationRuleInput,
): Promise<NotificationRule> =>
  axiosInstance.put(`/notification-rules/${type}`, body).then((r) => r.data.data);

export const getNotificationSettings = (): Promise<NotificationSettings> =>
  axiosInstance.get("/notification-settings").then((r) => r.data.data);

export const updateNotificationSettings = (sendTime: string): Promise<NotificationSettings> =>
  axiosInstance.put("/notification-settings", { sendTime }).then((r) => r.data.data);
