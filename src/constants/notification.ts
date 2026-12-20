import {
  ArrowLeftRight,
  Bell,
  CircleCheck,
  ClipboardCheck,
  FilePlus2,
  FileText,
  RefreshCw,
  Replace,
  ShieldAlert,
  TriangleAlert,
  Truck,
  type LucideIcon,
} from "lucide-react";
import type { NotificationPhase } from "@/types/notification.types";

export interface NotificationTypeConfig {
  /** Nhãn ngắn trên chip của chuông / trang Thông báo */
  label: string;
  /** Nhãn đầy đủ — trùng `label` BE trả ở `/notification-rules` */
  fullLabel: string;
  icon: LucideIcon;
  /** Màn nên mở khi bấm vào thông báo */
  target: "vehicle" | "contract";
  /** Các `phase` loại này có thể có — bộ lọc dùng để mờ lựa chọn không ra kết quả */
  phases: readonly NotificationPhase[];
  /** Nhãn cho `dueDate` (chỉ loại nhắc theo ngày) */
  dueDateLabel?: string;
}

// Nhắc trước + sau hạn / chỉ sau hạn / báo ngay
const BEFORE_AND_AFTER = ["upcoming", "overdue"] as const;
const OVERDUE_ONLY = ["overdue"] as const;
const EVENT = ["event"] as const;

export const NOTIFICATION_TYPE_CONFIG: Record<string, NotificationTypeConfig> = {
  insurance_expiry: {
    label: "Bảo hiểm",
    fullLabel: "Bảo hiểm xe sắp / quá hạn",
    icon: ShieldAlert,
    target: "vehicle",
    phases: BEFORE_AND_AFTER,
    dueDateLabel: "Hết hạn",
  },
  inspection_expiry: {
    label: "Kiểm định",
    fullLabel: "Kiểm định xe sắp / quá hạn",
    icon: ClipboardCheck,
    target: "vehicle",
    phases: BEFORE_AND_AFTER,
    dueDateLabel: "Hết hạn",
  },
  contract_expiry: {
    label: "Hợp đồng",
    fullLabel: "Hợp đồng sắp / quá hạn",
    icon: FileText,
    target: "contract",
    phases: BEFORE_AND_AFTER,
    dueDateLabel: "Hết hạn",
  },
  vehicle_not_returned: {
    label: "Xe chưa về bãi",
    fullLabel: "Xe tới hạn chưa về bãi",
    icon: Truck,
    target: "contract",
    phases: OVERDUE_ONLY,
    dueDateLabel: "Hạn về bãi",
  },
  replaced_vehicle_not_returned: {
    label: "Xe bị thay chưa về",
    fullLabel: "Xe bị thay chưa về bãi",
    icon: Replace,
    target: "contract",
    phases: OVERDUE_ONLY,
    dueDateLabel: "Hạn về bãi",
  },
  contract_created: {
    label: "Hợp đồng mới",
    fullLabel: "Tạo hợp đồng mới",
    icon: FilePlus2,
    target: "contract",
    phases: EVENT,
  },
  contract_status_changed: {
    label: "Trạng thái hợp đồng",
    fullLabel: "Hợp đồng hoàn thành / hủy / mở lại",
    icon: RefreshCw,
    target: "contract",
    phases: EVENT,
  },
  incident_created: {
    label: "Sự cố mới",
    fullLabel: "Ghi nhận sự cố mới",
    icon: TriangleAlert,
    target: "contract",
    phases: EVENT,
  },
  incident_resolved: {
    label: "Sự cố đã xử lý",
    fullLabel: "Sự cố đã xử lý xong",
    icon: CircleCheck,
    target: "contract",
    phases: EVENT,
  },
  vehicle_movement: {
    label: "Xe xuất / về bãi",
    fullLabel: "Xe xuất bãi / về bãi",
    icon: ArrowLeftRight,
    target: "vehicle",
    phases: EVENT,
  },
};

/** Loại BE mới thêm mà FE chưa biết vẫn hiển thị được */
export const getNotificationTypeConfig = (type: string): NotificationTypeConfig =>
  NOTIFICATION_TYPE_CONFIG[type] ?? {
    label: "Thông báo",
    fullLabel: type,
    icon: Bell,
    target: "contract",
    phases: ["upcoming", "overdue", "event"],
  };

export const NOTIFICATION_PHASE_CONFIG: Record<
  NotificationPhase,
  { label?: string; iconClassName: string; badgeClassName: string }
> = {
  upcoming: {
    label: "Sắp đến hạn",
    iconClassName: "bg-amber-100 text-amber-600",
    badgeClassName: "bg-amber-100 text-amber-700 hover:bg-amber-100",
  },
  overdue: {
    label: "Quá hạn",
    iconClassName: "bg-red-100 text-red-600",
    badgeClassName: "bg-red-100 text-red-700 hover:bg-red-100",
  },
  event: {
    iconClassName: "bg-blue-100 text-blue-600",
    badgeClassName: "bg-blue-100 text-blue-700 hover:bg-blue-100",
  },
};
