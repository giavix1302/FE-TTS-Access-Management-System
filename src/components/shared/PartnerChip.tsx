import { cn } from "@/lib/utils";

/** Nhãn "Đối tác" của khách hàng có `isPartner`. Khách thường → không hiện gì */
export function PartnerChip({ isPartner, className }: { isPartner?: boolean; className?: string }) {
  if (!isPartner) return null;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full bg-primary-light px-2.5 py-0.5 text-[length:var(--fs-sm)] font-medium text-primary",
        className,
      )}
    >
      Đối tác
    </span>
  );
}
