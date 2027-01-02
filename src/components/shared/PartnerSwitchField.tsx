import { Switch } from "@/components/shared/Switch";

/** Ô "Là đối tác" của mọi form khách hàng (thêm, thêm nhanh, sửa) */
export function PartnerSwitchField({
  checked,
  onChange,
  error,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Vd CUSTOMER_PARTNER_IN_USE: bỏ đánh dấu khi đối tác còn xe / hóa đơn */
  error?: string;
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-4 rounded-lg border border-border px-3 py-2.5">
        <div className="min-w-0">
          <p className="text-sm font-medium text-text-primary">Là đối tác</p>
          <p className="mt-0.5 text-xs text-text-secondary">
            Công ty mình có thuê xe của họ. Hợp đồng nguyên tắc với đối tác khai báo được xe và hóa đơn của họ.
          </p>
        </div>
        <Switch checked={checked} onCheckedChange={onChange} aria-label="Là đối tác" />
      </div>
      {error && <p className="mt-0.5 text-xs text-error">{error}</p>}
    </div>
  );
}
