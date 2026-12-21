import { useAuthStore } from "@/stores/authStore";
import type { HiddenFieldKey } from "@/constants/hiddenFields";

export const usePermission = () => {
  const { user } = useAuthStore();

  const hasPermission = (permission: string): boolean => {
    return user?.permissions?.includes(permission) ?? false;
  };

  const hasRole = (role: string): boolean => {
    return user?.roles?.includes(role) ?? false;
  };

  const hasAnyRole = (...roles: string[]): boolean => {
    return user?.roles?.some((r) => roles.includes(r)) ?? false;
  };

  // Giới hạn dữ liệu theo thời gian (docs-05122026): số ngày gần nhất của quyền, undefined = không giới hạn.
  // Chỉ áp cho HĐ đã đóng và báo giá — HĐ đang mở luôn nằm trong phạm vi.
  const getScopeDays = (permission: string): number | undefined => {
    return user?.dataScopes?.[permission];
  };

  // Ẩn field theo vai trò (docs-12122026-hidden-fields-totals-null): true = BE trả field này là `null` khi đọc → hiện ****** ở cột / ô thông tin /
  // số tiền tương ứng. Chỉ che khi đọc: form thêm / sửa vẫn hiện đủ ô, BE nhận và lưu bình thường. Key ở `constants/hiddenFields.ts`
  const isFieldHidden = (key: HiddenFieldKey): boolean => {
    return user?.hiddenFields?.includes(key) ?? false;
  };

  return { hasPermission, hasRole, hasAnyRole, getScopeDays, isFieldHidden };
};
