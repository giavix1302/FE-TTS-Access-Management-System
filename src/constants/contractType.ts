import type { ContractType } from "@/types/contract.types";

// Loại hợp đồng (docs-29122026-framework-contract). Trên giao diện gọi hai chiều hợp tác là "Cho đối tác thuê xe" và
// "Thuê xe của đối tác", KHÔNG dùng "mượn xe"
export const CONTRACT_TYPE_LABELS: Record<ContractType, string> = {
  rental: "Hợp đồng thuê",
  framework: "Hợp đồng nguyên tắc",
};

export const CONTRACT_TYPE_OPTIONS = Object.entries(CONTRACT_TYPE_LABELS).map(([value, label]) => ({
  value: value as ContractType,
  label,
}));

/** HĐ nguyên tắc (với bất kỳ ai): không ngày kết thúc, không công nợ, địa chỉ tùy chọn */
export const isFrameworkContract = (c?: { contractType?: ContractType } | null): boolean =>
  c?.contractType === "framework";

/**
 * HĐ nguyên tắc với ĐỐI TÁC (`customer.isPartner`): có thêm chiều "Thuê xe của đối tác", không có số ngày làm và chỉ gán
 * xe công ty. HĐ nguyên tắc với khách cuối thì gán xe, số ngày làm, các tab đều như hợp đồng thuê
 */
export const isPartnerFramework = (
  c?: { contractType?: ContractType; customer?: { isPartner?: boolean } } | null,
): boolean => isFrameworkContract(c) && !!c?.customer?.isPartner;
