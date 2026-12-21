import { usePermission } from "@/hooks/usePermission";
import type { HiddenFieldKey } from "@/constants/hiddenFields";

/**
 * Ghi chú dưới ô nhập của form SỬA khi field bị che theo vai trò (docs-10122026-hidden-fields-remap): form vẫn hiện ô
 * (BE nhận và lưu), nhưng GET chi tiết không trả giá trị nên ô trống. Ô trống thì body không gửi key → BE giữ giá trị cũ.
 */
export function HiddenFieldNote({ field }: { field: HiddenFieldKey }) {
  const { isFieldHidden } = usePermission();
  if (!isFieldHidden(field)) return null;
  return (
    <p className="text-xs text-text-secondary">
      Trường này đang bị ẩn với vai trò của bạn. Để trống thì giữ nguyên giá trị cũ.
    </p>
  );
}

/** Như `HiddenFieldNote` nhưng gom cả form: hiện 1 dòng khi có ít nhất một field trong `fields` đang bị che */
export function HiddenFieldsBanner({ fields }: { fields: readonly HiddenFieldKey[] }) {
  const { isFieldHidden } = usePermission();
  if (!fields.some(isFieldHidden)) return null;
  return (
    <p className="rounded-md bg-primary-light px-3 py-2 text-xs text-text-secondary">
      Một số trường đang bị ẩn với vai trò của bạn nên ô để trống. Để trống thì giữ nguyên giá trị cũ, nhập giá trị mới thì sẽ được lưu.
    </p>
  );
}
