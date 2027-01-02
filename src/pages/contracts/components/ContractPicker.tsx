import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { SearchPicker } from "@/components/shared/SearchPicker";
import { getContracts } from "@/api/contracts.api";
import { isPartnerFramework } from "@/constants/contractType";
import { isContractOpen } from "@/constants/contractStatus";
import { useDebounce } from "@/hooks/useDebounce";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { ContractListItem } from "@/types/contract.types";

export interface ContractChoice {
  id: string;
  label: string;
}

/**
 * Ô chọn hợp đồng, tìm phía BE theo số HĐ / tên khách.
 * - customer: HĐ với khách (thuê, hoặc nguyên tắc với khách cuối; đã đóng vẫn được) để gắn hóa đơn đối tác
 * - partner: HĐ nguyên tắc đang mở với đối tác, để thêm nhanh xe của họ
 */
export function ContractPicker({
  kind,
  value,
  onChange,
  clearable,
  placeholder,
  emptyText,
}: {
  kind: "customer" | "partner";
  value?: ContractChoice;
  onChange: (choice: ContractChoice | undefined) => void;
  clearable?: boolean;
  placeholder: string;
  emptyText: string;
}) {
  const [search, setSearch] = useState("");
  const keyword = useDebounce(search.trim(), 300);
  const params = { ...(kind === "partner" ? { contract_type: "framework" } : {}), page: 1, page_size: 100, ...(keyword ? { search: keyword } : {}) };
  const { data, isLoading, isError } = useQuery({
    queryKey: QUERY_KEYS.contracts.picker(params),
    queryFn: () => getContracts(params),
    staleTime: 30 * 1000,
  });

  const partnerFirst = kind === "partner";
  const describe = (c: ContractListItem) => {
    const number = c.contractNumber || "Chưa có số HĐ";
    const name = c.customer.displayName;
    return partnerFirst ? { primary: name, secondary: number } : { primary: number, secondary: name };
  };
  const options = (data?.data ?? [])
    .filter((c) => (kind === "partner" ? isPartnerFramework(c) && isContractOpen(c.status) : !isPartnerFramework(c)))
    .map((c) => ({ id: c.id, ...describe(c) }));

  return (
    <SearchPicker
      value={value?.id}
      valueLabel={value?.label}
      options={options}
      onPick={(id) => {
        const picked = options.find((o) => o.id === id);
        if (picked) onChange({ id, label: `${picked.primary} · ${picked.secondary}` });
      }}
      onClear={clearable ? () => onChange(undefined) : undefined}
      search={search}
      onSearchChange={setSearch}
      loading={isLoading}
      placeholder={placeholder}
      emptyText={isError ? "Không tải được danh sách, vui lòng thử lại" : search.trim() ? "Không tìm thấy" : emptyText}
    />
  );
}
