import { useLocation, Link } from "react-router-dom";
import {
  LayoutDashboard,
  Truck,
  FileText,
  Users,
  Bell,
  BellRing,
  UserCog,
  Settings,
  BookOpen,
  ShieldCheck,
  BarChart2,
  Download,
  ChevronLeft,
  ChevronRight,
  History,
  Contact,
  FileSpreadsheet,
  FileCog,
  Sparkles,
  Wallet,
  Tags,
  FolderOpen,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { useAuthStore } from "@/stores/authStore";

interface NavItem {
  label: string;
  icon: React.ElementType;
  to: string;
  exact?: boolean;
  guard?: (roles: string[], permissions: string[]) => boolean;
}

const NAV_MAIN: NavItem[] = [
  { label: "Tổng quan", icon: LayoutDashboard, to: "/dashboard", exact: true },
];

const NAV_BUSINESS: NavItem[] = [
  { label: "Quản lý xe nâng", icon: Truck, to: "/vehicles" },
  { label: "Khách hàng", icon: Users, to: "/customers" },
  {
    label: "Người liên hệ",
    icon: Contact,
    to: "/contacts",
    guard: (_roles, permissions) => permissions.includes("contacts.view"),
  },
  {
    label: "Báo giá",
    icon: FileSpreadsheet,
    to: "/quotations",
    guard: (_roles, permissions) => permissions.includes("quotations.view"),
  },
  { label: "Hợp đồng", icon: FileText, to: "/contracts" },
  {
    label: "Chi phí",
    icon: Wallet,
    to: "/expenses",
    guard: (_roles, permissions) => permissions.includes("expenses.view"),
  },
  {
    label: "Kho tài liệu",
    icon: FolderOpen,
    to: "/drive",
    guard: (_roles, permissions) => permissions.includes("drive.view"),
  },
  {
    label: "Danh mục dịch vụ",
    icon: BookOpen,
    to: "/service-catalog",
    guard: (_roles, permissions) => permissions.includes("service_catalog.view"),
  },
  {
    label: "Mẫu báo giá",
    icon: FileCog,
    to: "/quotation-templates",
    guard: (_roles, permissions) => permissions.includes("quotation_templates.manage"),
  },
  {
    label: "Loại chi phí",
    icon: Tags,
    to: "/expense-categories",
    // GET /expense-categories cần expenses.view
    guard: (_roles, permissions) =>
      permissions.includes("expenses.view") && permissions.includes("expense_categories.manage"),
  },
];

const NAV_ANALYTICS: NavItem[] = [
  { label: "Thống kê", icon: BarChart2, to: "/analytics" },
  { label: "Xuất báo cáo", icon: Download, to: "/reports" },
];

const NAV_SYSTEM: NavItem[] = [
  { label: "Thông báo", icon: Bell, to: "/notifications" },
  {
    label: "Cấu hình thông báo",
    icon: BellRing,
    to: "/notification-settings",
    guard: (_roles, permissions) => permissions.includes("notifications.manage"),
  },
  {
    label: "Người dùng",
    icon: UserCog,
    to: "/users",
    guard: (_roles, permissions) => permissions.includes("users.view"),
  },
  {
    label: "Cài đặt công ty",
    icon: Settings,
    to: "/settings",
    guard: (_roles, permissions) => permissions.includes("company.view"),
  },
  {
    label: "Phân quyền",
    icon: ShieldCheck,
    to: "/roles",
    guard: (roles) => roles.includes("admin"),
  },
  {
    label: "Nhật ký hệ thống",
    icon: History,
    to: "/audit-logs",
    guard: (_roles, permissions) => permissions.includes("audit.view"),
  },
  {
    label: "Thống kê AI",
    icon: Sparkles,
    to: "/ai-usage",
    guard: (_roles, permissions) => permissions.includes("ai_usage.view"),
  },
];

function NavDivider() {
  return <div className="my-2 border-t border-[#E2E8F0]" />;
}

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
  mobileOpen: boolean;
  onMobileClose: () => void;
}

export default function Sidebar({ collapsed, onToggle, mobileOpen, onMobileClose }: SidebarProps) {
  const location = useLocation();
  const { user } = useAuthStore();

  const roles = user?.roles ?? [];
  const permissions = user?.permissions ?? [];

  const isActive = (item: NavItem) => {
    if (item.exact) return location.pathname === item.to;
    return location.pathname.startsWith(item.to);
  };

  // Đóng sidebar mobile khi chọn menu item
  const handleNavClick = () => {
    if (mobileOpen) onMobileClose();
  };

  const renderNavItem = (item: NavItem) => {
    if (item.guard && !item.guard(roles, permissions)) return null;

    const active = isActive(item);
    const Icon = item.icon;

    const linkContent = (
      <Link
        key={item.to}
        to={item.to}
        onClick={handleNavClick}
        className={cn(
          "flex items-center rounded-md transition-colors",
          "px-[var(--sp-nav-x)] py-[var(--sp-nav-y)] text-[length:var(--fs-nav)]",
          collapsed
            ? cn(
                "justify-center px-0",
                active ? "bg-[#E8F0FB] text-[#1A5FAB]" : "text-[#5A5A66] hover:bg-[#F4F6F8]",
              )
            : cn(
                active
                  ? "border-l-[3px] border-[#1A5FAB] bg-[#E8F0FB] pl-[9px] font-medium text-[#1A5FAB]"
                  : "font-normal text-[#5A5A66] hover:bg-[#F4F6F8]",
              ),
        )}
      >
        <span className="relative shrink-0">
          <Icon
            size={20}
            className={cn(
              active ? "text-[#1A5FAB]" : "text-[#718096]",
              !collapsed && "mr-[10px]",
            )}
          />
        </span>

        {!collapsed && (
          <>
            <span className="flex-1 truncate">{item.label}</span>
          </>
        )}
      </Link>
    );

    if (!collapsed) return <span key={item.to}>{linkContent}</span>;

    return (
      <AppTooltip key={item.to} content={item.label} side="right">
        {linkContent}
      </AppTooltip>
    );
  };

  return (
    <>
      {/* Backdrop overlay — chỉ hiện trên mobile khi drawer mở */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={onMobileClose}
        />
      )}

      <aside
        className={cn(
          "flex shrink-0 flex-col border-r border-[#E2E8F0] bg-white transition-all duration-300",
          // Desktop: layout tĩnh, thu/mở theo collapsed
          "lg:relative lg:translate-x-0",
          collapsed ? "lg:w-[72px]" : "lg:w-[260px]",
          // Mobile: fixed drawer, trượt vào/ra
          "fixed inset-y-0 left-0 z-50 w-[260px] lg:static",
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
        )}
        style={{ height: "100dvh" }}
      >
        {/* [1] Logo */}
        <div className="flex items-center px-[var(--sp-nav-x)] py-5">
          {!collapsed ? (
            <>
              <img
                src="/LOGOTTS.png"
                alt="TTS Logo"
                className="h-10 w-auto shrink-0 object-contain"
              />
              <span className="ml-2 flex-1 text-[length:var(--fs-logo)] font-bold text-[#1A5FAB]">
                TTS-AWPMS
              </span>
              {/* Nút thu nhỏ — chỉ hiện trên desktop */}
              <AppTooltip content="Thu nhỏ" side="right">
                <button
                  onClick={onToggle}
                  className="ml-1 hidden shrink-0 cursor-pointer items-center justify-center rounded-md p-2 text-[#718096] transition-colors hover:bg-[#F4F6F8] hover:text-[#5A5A66] lg:flex"
                >
                  <ChevronLeft size={20} />
                </button>
              </AppTooltip>
            </>
          ) : (
            <AppTooltip content="Mở rộng" side="right">
              <button
                onClick={onToggle}
                className="mx-auto flex cursor-pointer items-center justify-center rounded-md p-2 text-[#718096] transition-colors hover:bg-[#F4F6F8] hover:text-[#1A5FAB]"
              >
                <ChevronRight size={20} />
              </button>
            </AppTooltip>
          )}
        </div>

        {/* [2] Menu chính */}
        <nav className={cn("min-h-0 flex-1 overflow-y-auto py-2", collapsed ? "px-1" : "px-[var(--sp-nav-x)]")}>
          {NAV_MAIN.map(renderNavItem)}
          <NavDivider />
          {NAV_BUSINESS.map(renderNavItem)}
          <NavDivider />
          {NAV_ANALYTICS.map(renderNavItem)}
          <NavDivider />
          {NAV_SYSTEM.map(renderNavItem)}
        </nav>

      </aside>

    </>
  );
}
