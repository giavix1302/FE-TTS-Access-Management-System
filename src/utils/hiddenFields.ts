import type { HiddenFieldKey } from "@/constants/hiddenFields";
import { useAuthStore } from "@/stores/authStore";
import type { HideableField } from "@/types/role.types";

/** Hàm kiểm tra field bị ẩn */
export type IsFieldHidden = (key: HiddenFieldKey) => boolean;

/**
 * Đọc thẳng store lúc gọi (không phải hook) — dùng trong schema Zod / hàm dựng body lúc submit, để luôn theo danh sách ẩn
 * mới nhất (sau khi /auth/me cập nhật). Khi render UI thì dùng `usePermission().isFieldHidden` để component tự vẽ lại.
 */
export const isFieldHiddenNow: IsFieldHidden = (key) =>
  useAuthStore.getState().user?.hiddenFields?.includes(key) ?? false;

/**
 * Form SỬA (PUT từng phần): ô trống mà LÚC MỞ FORM cũng trống → bỏ key (BE giữ nguyên). Field bị ẩn theo vai trò không được
 * điền sẵn nên rơi vào đây — gửi `""` / `0` sẽ xóa giá trị người dùng không thấy. Chỉ gửi ô trống khi người dùng tự xóa một
 * giá trị đang hiện. Không xét danh sách ẩn lúc bấm Lưu: quyền có thể đổi khi form đang mở.
 * `initial` = giá trị đã điền vào form lúc mở (không lấy từ dữ liệu vừa tải lại), cùng tên field với body.
 */
export function omitUntouchedEmpty<T extends object>(body: T, initial: object): T {
  const isEmpty = (value: unknown) => value === undefined || value === null || value === "";
  const before = initial as Partial<Record<keyof T, unknown>>;
  const result = { ...body };
  (Object.keys(result) as (keyof T)[]).forEach((field) => {
    if (isEmpty(result[field]) && isEmpty(before[field])) delete result[field];
  });
  return result;
}

/** Thứ tự gửi BE: theo danh mục; key lạ (không có trong danh mục) để cuối để BE báo FIELD_NOT_HIDEABLE đúng chỗ */
export function orderHiddenFields(catalog: HideableField[], hidden: ReadonlySet<string>): string[] {
  const known = catalog.filter((f) => hidden.has(f.key)).map((f) => f.key);
  const knownSet = new Set(known);
  return [...known, ...[...hidden].filter((key) => !knownSet.has(key))];
}
