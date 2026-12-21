// Thông báo cấu hình được (docs-fe/docs-20122026-notifications.md). Field null bị BE bỏ key → optional

/** `upcoming` = chưa quá hạn (gồm đúng ngày hết hạn), `overdue` = đã quá hạn, `event` = báo ngay */
export type NotificationPhase = "upcoming" | "overdue" | "event";

export interface NotificationEntity {
  id: string;
  /** Có cái nào thì BE trả cái đó — thông báo hợp đồng không có `vehicle` */
  vehicle?: { id: string; model: string; serialNumber: string };
  contract?: { id: string; contractNumber?: string };
  /** Chỉ bảo hiểm / kiểm định */
  expiryDate?: string;
}

export interface AppNotification {
  id: string;
  /** Xem `NOTIFICATION_TYPE_CONFIG`; để `string` vì BE có thể thêm loại mới */
  type: string;
  phase: NotificationPhase;
  entityType: string;
  entity?: NotificationEntity;
  message: string;
  /** Chỉ loại nhắc theo ngày, dạng yyyy-MM-dd */
  dueDate?: string;
  notifyDate: string;
  sentAt: string;
  readAt?: string;
  createdAt: string;
}

export interface NotificationListResponse {
  data: AppNotification[];
  meta: {
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    unreadCount: number;
  };
}

// ─── Cấu hình (quyền notifications.manage) ────────────────────────────────────

export interface UpcomingSchedule {
  enabled: boolean;
  daysBefore: number;
  intervalDays: number;
  maxCount: number;
}

export interface OverdueSchedule {
  enabled: boolean;
  intervalDays: number;
  /** 0 = nhắc đến khi xử lý xong */
  maxCount: number;
}

export interface NotificationRuleUser {
  id: string;
  fullName: string;
  isActive: boolean;
}

export interface NotificationRuleRecipient {
  roleId: string;
  roleName: string;
  /** false = vai trò thiếu quyền xem dữ liệu của loại này → không nhận được gì */
  canReceive: boolean;
  allUsers: boolean;
  /** Người được chọn riêng còn giữ vai trò; rỗng khi `allUsers` */
  users: NotificationRuleUser[];
}

export interface NotificationRule {
  type: string;
  kind: "reminder" | "event";
  label: string;
  isEnabled: boolean;
  /** Không có = loại này không có lịch đó */
  upcoming?: UpcomingSchedule;
  overdue?: OverdueSchedule;
  recipients: NotificationRuleRecipient[];
  updatedAt: string;
}

/** Vai trò được phép chọn cho 1 loại, kèm toàn bộ người trong vai trò */
export interface NotificationRoleOption {
  roleId: string;
  roleName: string;
  description?: string;
  users: NotificationRuleUser[];
}

export interface NotificationRecipientInput {
  roleId: string;
  allUsers: boolean;
  userIds?: string[];
}

/** PUT sửa từng phần; `recipients` nếu gửi là TOÀN BỘ danh sách */
export interface UpdateNotificationRuleInput {
  isEnabled?: boolean;
  upcoming?: Partial<UpcomingSchedule>;
  overdue?: Partial<OverdueSchedule>;
  recipients?: NotificationRecipientInput[];
}

export interface NotificationSettings {
  /** HH:mm, giờ Việt Nam */
  sendTime: string;
  lastRunDate?: string;
}
