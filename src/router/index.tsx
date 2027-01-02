import { createBrowserRouter, Navigate } from "react-router-dom";
import AppLayout from "@/components/layout/AppLayout";
import ProtectedRoute from "@/router/ProtectedRoute";
import { RemountOnId } from "@/router/RemountOnId";

// Pages
import LoginPage from "@/pages/auth/LoginPage";
import DashboardPage from "@/pages/dashboard/DashboardPage";
import VehicleListPage from "@/pages/vehicles/VehicleListPage";
import VehicleDetailPage from "@/pages/vehicles/VehicleDetailPage";
import VehicleQrPage from "@/pages/vehicles/VehicleQrPage";
import ContractListPage from "@/pages/contracts/ContractListPage";
import ContractDetailPage from "@/pages/contracts/ContractDetailPage";
import CustomerListPage from "@/pages/customers/CustomerListPage";
import CustomerDetailPage from "@/pages/customers/CustomerDetailPage";
import ContactListPage from "@/pages/contacts/ContactListPage";
import ContactDetailPage from "@/pages/contacts/ContactDetailPage";
import UserListPage from "@/pages/users/UserListPage";
import NotificationsPage from "@/pages/notifications/NotificationsPage";
import NotificationSettingsPage from "@/pages/notification-settings/NotificationSettingsPage";
import CompanySettingsPage from "@/pages/settings/CompanySettingsPage";
import ServiceCatalogPage from "@/pages/service-catalog/ServiceCatalogPage";
import RolesPermissionsPage from "@/pages/roles/RolesPermissionsPage";
import ProfilePage from "@/pages/profile/ProfilePage";
import AuditLogsPage from "@/pages/audit-logs/AuditLogsPage";
import AiUsagePage from "@/pages/ai-usage/AiUsagePage";
import QuotationListPage from "@/pages/quotations/QuotationListPage";
import QuotationDetailPage from "@/pages/quotations/QuotationDetailPage";
import QuotationTemplatesPage from "@/pages/quotation-templates/QuotationTemplatesPage";
import ExpenseListPage from "@/pages/expenses/ExpenseListPage";
import ExpenseDetailPage from "@/pages/expenses/ExpenseDetailPage";
import ExpenseCategoriesPage from "@/pages/expense-categories/ExpenseCategoriesPage";
import DrivePage from "@/pages/drive/DrivePage";
import DriveTrashPage from "@/pages/drive/DriveTrashPage";
import PublicQuotationPage from "@/pages/share/PublicQuotationPage";
import ComingSoonPage from "@/pages/coming-soon/ComingSoonPage";
import NotFoundPage from "@/pages/not-found/NotFoundPage";

export const router = createBrowserRouter([
  {
    path: "/login",
    element: <LoginPage />,
  },
  // Link báo giá gửi khách — công khai, không qua ProtectedRoute / AppLayout
  {
    path: "/share/quotations/:token",
    element: <PublicQuotationPage />,
  },
  {
    path: "/",
    element: (
      <ProtectedRoute>
        <AppLayout />
      </ProtectedRoute>
    ),
    children: [
      { index: true, element: <Navigate to="/dashboard" replace /> },
      { path: "dashboard", element: <DashboardPage /> },
      { path: "vehicles", element: <VehicleListPage /> },
      { path: "vehicles/qr/:code", element: <VehicleQrPage /> },
      { path: "vehicles/:id", element: <RemountOnId><VehicleDetailPage /></RemountOnId> },
      { path: "quotations", element: <QuotationListPage /> },
      { path: "quotations/:id", element: <QuotationDetailPage /> },
      { path: "contracts", element: <ContractListPage /> },
      { path: "contracts/:id", element: <RemountOnId><ContractDetailPage /></RemountOnId> },
      { path: "expenses", element: <ExpenseListPage /> },
      { path: "expenses/:id", element: <RemountOnId><ExpenseDetailPage /></RemountOnId> },
      { path: "expense-categories", element: <ExpenseCategoriesPage /> },
      { path: "drive", element: <DrivePage /> },
      { path: "drive/trash", element: <DriveTrashPage /> },
      { path: "customers", element: <CustomerListPage /> },
      { path: "customers/:id", element: <CustomerDetailPage /> },
      { path: "contacts", element: <ContactListPage /> },
      { path: "contacts/:id", element: <ContactDetailPage /> },
      { path: "users", element: <UserListPage /> },
      { path: "notifications", element: <NotificationsPage /> },
      { path: "notification-settings", element: <NotificationSettingsPage /> },
      { path: "settings", element: <CompanySettingsPage /> },
      { path: "service-catalog", element: <ServiceCatalogPage /> },
      { path: "quotation-templates", element: <QuotationTemplatesPage /> },
      { path: "roles", element: <RolesPermissionsPage /> },
      { path: "profile", element: <ProfilePage /> },
      { path: "audit-logs", element: <AuditLogsPage /> },
      { path: "ai-usage", element: <AiUsagePage /> },
      { path: "analytics", element: <ComingSoonPage title="Thống kê" description="Trang thống kê tổng quan doanh thu, xe và hợp đồng đang được phát triển." /> },
      { path: "reports", element: <ComingSoonPage title="Xuất báo cáo" description="Tính năng xuất báo cáo Excel / PDF theo kỳ đang được phát triển." /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);
