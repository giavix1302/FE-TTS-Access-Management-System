import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { getCustomers } from "@/api/customers.api";
import { SearchPicker } from "@/components/shared/SearchPicker";
import { useDebounce } from "@/hooks/useDebounce";
import { QUERY_KEYS } from "@/utils/queryKeys";

export interface CustomerFilterValue {
  id: string;
  name: string;
}

/** Ô lọc theo khách hàng trong Bộ lọc của trang danh sách, tìm phía BE.
 *  Trang giữ cả tên: Bộ lọc đóng là ô này unmount, và khách đã chọn có thể không nằm trong danh sách tải về */
export function CustomerFilterPicker({
  value,
  onChange,
}: {
  value: CustomerFilterValue | null;
  onChange: (value: CustomerFilterValue | null) => void;
}) {
  const [search, setSearch] = useState("");
  const keyword = useDebounce(search.trim(), 300);

  // Gồm cả khách đã ngừng hoạt động: hợp đồng / báo giá cũ vẫn cần lọc được
  const { data, isLoading, isError } = useQuery({
    queryKey: [...QUERY_KEYS.customers.all, { filterPicker: true, search: keyword }],
    queryFn: () => getCustomers({ page: 1, page_size: 50, search: keyword || undefined }),
    staleTime: 60 * 1000,
    placeholderData: keepPreviousData,
  });
  const customers: { id: string; displayName: string }[] = data?.data ?? [];

  return (
    <SearchPicker
      value={value?.id}
      valueLabel={value?.name}
      options={customers.map((c) => ({ id: c.id, primary: c.displayName }))}
      onPick={(id) => {
        const picked = customers.find((c) => c.id === id);
        if (picked) onChange({ id, name: picked.displayName });
      }}
      onClear={() => onChange(null)}
      search={search}
      onSearchChange={setSearch}
      loading={isLoading}
      placeholder="Tất cả khách hàng"
      emptyText={isError ? "Không tải được danh sách khách hàng" : "Không tìm thấy khách hàng"}
    />
  );
}
