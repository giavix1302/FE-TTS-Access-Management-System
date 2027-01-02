import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Building2, CheckCircle2, ChevronDown, Loader2, Plus, Search, User } from "lucide-react";
import { getCustomers } from "@/api/customers.api";
import { HIDDEN_FIELDS, HIDDEN_VALUE_MASK } from "@/constants/hiddenFields";
import { useDebounce } from "@/hooks/useDebounce";
import { usePermission } from "@/hooks/usePermission";
import { PartnerChip } from "@/components/shared/PartnerChip";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { cn } from "@/lib/utils";

// Ô chọn khách hàng — tự tải danh sách + tìm phía BE (tên, SĐT, email, MST…). Dùng chung cho form Tạo hợp đồng và form Soạn/Sửa báo giá.
// Không truyền `onOpenCreateModal` → ẩn nút "Thêm khách hàng mới" (báo giá truyền khi có quyền customers.create)

export interface CustomerOption {
  id: string;
  customerType: "business" | "individual";
  displayName: string;
  shortName?: string | null;
  /** MST, chỉ KH doanh nghiệp */
  taxCode?: string | null;
  /** Số CCCD, chỉ KH cá nhân */
  nationalId?: string | null;
  phone?: string;
  isActive?: boolean;
  isPartner?: boolean;
}

export function CustomerPicker({
  value,
  onChange,
  error,
  onOpenCreateModal,
  fallbackOptions,
}: {
  value: string | undefined;
  onChange: (id: string) => void;
  error?: string;
  /** Không truyền → không có nút "Thêm khách hàng mới" */
  onOpenCreateModal?: () => void;
  /** KH cần hiện tên dù không nằm trong danh sách tải về (vd sửa báo giá của KH đã ngừng hoạt động) */
  fallbackOptions?: CustomerOption[];
}) {
  const { isFieldHidden } = usePermission();
  const hideNationalId = isFieldHidden(HIDDEN_FIELDS.customers.nationalId);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  // KH vừa chọn từ kết quả tìm kiếm — giữ lại để vẫn hiện tên khi ô tìm kiếm đóng/đổi từ khóa
  const [picked, setPicked] = useState<CustomerOption | undefined>();

  // Danh sách mặc định (100 KH đầu) — cùng key với trước đây nên dùng chung cache; cũng để hiện tên KH vừa tạo
  const { data: baseRes } = useQuery({
    queryKey: [...QUERY_KEYS.customers.all, { forContract: true }],
    queryFn: () => getCustomers({ is_active: true, page_size: 100 }),
    staleTime: 60 * 1000,
  });
  const baseOptions: CustomerOption[] = baseRes?.data ?? [];

  // Tìm phía BE: `search` khớp tên, tên công ty, SĐT, email, MST, CCCD (GetCustomersQuery.cs)
  const keyword = useDebounce(search.trim(), 300);
  const searching = search.trim() !== "";
  const {
    data: searchRes,
    isFetching: searchFetching,
    isError: searchError,
  } = useQuery({
    queryKey: [...QUERY_KEYS.customers.all, { picker: true, search: keyword }],
    queryFn: () => getCustomers({ is_active: true, page_size: 50, search: keyword }),
    enabled: open && keyword !== "",
    staleTime: 30 * 1000,
  });
  const searchOptions: CustomerOption[] = searchRes?.data ?? [];

  // Đang chờ debounce hoặc đang tải kết quả của đúng từ khóa hiện tại
  const waiting = searching && (keyword !== search.trim() || searchFetching);
  const customers = searching ? searchOptions : baseOptions;

  const selected = [picked, ...(fallbackOptions ?? []), ...baseOptions, ...searchOptions].find(
    (c) => c?.id === value,
  );

  function handleSelect(c: CustomerOption) {
    setPicked(c);
    onChange(c.id);
    setOpen(false);
    setSearch("");
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "w-full flex items-center gap-2 rounded-md border px-3 h-10 text-left text-sm cursor-pointer transition-colors",
          "hover:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20",
          error ? "border-error" : "border-input",
          open && "border-primary ring-2 ring-primary/20",
        )}
      >
        {selected ? (
          <>
            {selected.customerType === "business" ? (
              <Building2 className="h-4 w-4 text-primary shrink-0" />
            ) : (
              <User className="h-4 w-4 text-primary shrink-0" />
            )}
            <span className="flex-1 truncate text-text-primary">
              {selected.displayName}
            </span>
            {selected.shortName && (
              <span className="text-xs text-text-secondary shrink-0">
                {selected.shortName}
              </span>
            )}
          </>
        ) : (
          <>
            <Search className="h-4 w-4 text-text-secondary shrink-0" />
            <span className="text-text-disabled flex-1">
              Tìm hoặc chọn khách hàng...
            </span>
          </>
        )}
        <ChevronDown
          className={cn(
            "h-4 w-4 text-text-secondary shrink-0 transition-transform",
            open && "rotate-180",
          )}
        />
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full rounded-md border border-border bg-bg-card shadow-popover">
          <div className="flex items-center gap-2 p-2 border-b border-border">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-text-secondary" />
              <input
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên, tên viết tắt, SĐT, MST..."
                className="w-full pl-7 pr-3 py-1.5 text-sm border-0 outline-none bg-transparent text-text-primary placeholder:text-text-disabled"
              />
            </div>
            {onOpenCreateModal && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenCreateModal();
                }}
                className="flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-2.5 py-1.5 text-sm font-medium text-primary transition-colors hover:bg-primary-light"
              >
                <Plus className="h-4 w-4" />
                Thêm khách hàng mới
              </button>
            )}
          </div>
          <div className="max-h-48 overflow-y-auto">
            {waiting ? (
              <p className="flex items-center justify-center gap-2 py-4 text-sm text-text-secondary">
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang tìm...
              </p>
            ) : searching && searchError ? (
              <p className="py-4 text-center text-sm text-text-secondary">
                Không tải được kết quả, vui lòng thử lại
              </p>
            ) : customers.length === 0 ? (
              <p className="py-4 text-center text-sm text-text-secondary">
                Không tìm thấy
              </p>
            ) : (
              customers.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleSelect(c)}
                  className={cn(
                    "w-full flex items-center gap-2.5 px-3 py-2.5 text-left hover:bg-primary-light transition-colors",
                    value === c.id && "bg-primary-light",
                  )}
                >
                  {c.customerType === "business" ? (
                    <Building2 className="h-4 w-4 text-primary shrink-0" />
                  ) : (
                    <User className="h-4 w-4 text-primary shrink-0" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-text-primary truncate">
                      {c.displayName}
                    </p>
                    {c.customerType === "business" && c.taxCode && (
                      <p className="text-xs text-text-secondary">MST: {c.taxCode}</p>
                    )}
                    {c.customerType === "individual" && (hideNationalId || c.nationalId) && (
                      <p className="text-xs text-text-secondary">
                        CCCD: {hideNationalId ? HIDDEN_VALUE_MASK : c.nationalId}
                      </p>
                    )}
                  </div>
                  <PartnerChip isPartner={c.isPartner} className="px-2 text-[10px]" />
                  {value === c.id && (
                    <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

