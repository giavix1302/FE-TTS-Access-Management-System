import { isFrameworkContract } from "@/constants/contractType";
import { cn } from "@/lib/utils";
import type { ContractType } from "@/types/contract.types";

/** Nhãn "Nguyên tắc" cạnh số hợp đồng. HĐ thuê → không hiện gì */
export function FrameworkChip({ contractType, className }: { contractType?: ContractType; className?: string }) {
  if (!isFrameworkContract({ contractType })) return null;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full bg-warning-light px-2.5 py-0.5 text-[length:var(--fs-sm)] font-medium text-warning",
        className,
      )}
    >
      Nguyên tắc
    </span>
  );
}
