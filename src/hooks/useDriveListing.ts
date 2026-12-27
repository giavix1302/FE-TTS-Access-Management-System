import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getDriveItems } from "@/api/drive.api";
import { useDebounce } from "@/hooks/useDebounce";
import { QUERY_KEYS } from "@/utils/queryKeys";

/**
 * Nội dung một thư mục + tìm kiếm + phân trang (kho, hộp chọn tài liệu, thư mục đã gắn vào HĐ).
 * State giữ theo component → nơi dùng phải đặt `key` theo id thư mục.
 */
export function useDriveListing(parentId?: string) {
  const [search, setSearchText] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const [pageSize, setPageSizeValue] = useState(20);
  const keyword = useDebounce(search.trim(), 300) || undefined;

  const params = { parent_id: parentId, search: keyword, page: pageIndex + 1, page_size: pageSize };
  const query = useQuery({
    queryKey: QUERY_KEYS.drive.list(params),
    queryFn: () => getDriveItems(params),
    // Kho dùng chung nhiều người → mở lại thư mục là tải lại
    staleTime: 0,
    meta: { silentError: true },
  });
  const items = query.data?.data ?? [];
  const totalPages = query.data?.meta.totalPages ?? 0;

  // Xóa / chuyển hết mục của trang cuối → lùi về trang còn dữ liệu
  if (query.data && !query.isFetching && items.length === 0 && pageIndex > 0) {
    setPageIndex(Math.min(pageIndex - 1, Math.max(0, totalPages - 1)));
  }

  return {
    query,
    items,
    totalPages,
    total: query.data?.meta.total ?? 0,
    search,
    /** Từ khóa đang áp dụng (đã debounce) */
    keyword,
    setSearch: (value: string) => {
      setSearchText(value);
      setPageIndex(0);
    },
    pageIndex,
    setPageIndex,
    pageSize,
    setPageSize: (size: number) => {
      setPageSizeValue(size);
      setPageIndex(0);
    },
  };
}
