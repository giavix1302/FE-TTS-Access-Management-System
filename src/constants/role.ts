// Nhãn tiếng Việt của 4 vai trò hệ thống; vai trò khác hiện nguyên tên
const ROLE_LABEL: Record<string, string> = {
  admin: "Admin",
  manager: "Quản lý",
  accountant: "Kế toán",
  staff: "Nhân viên",
};

export const getRoleLabel = (name: string): string => ROLE_LABEL[name] ?? name;
