import { useState } from "react";
import { Building2, CheckCircle2, ChevronDown, Plus, Search, User } from "lucide-react";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

// Ô chọn khách hàng có tìm kiếm — dùng chung cho form Tạo hợp đồng và form Soạn/Sửa báo giá.
// Không truyền `onOpenCreateModal` → ẩn nút "Thêm khách hàng mới" (báo giá chỉ chọn KH có sẵn)

export interface CustomerOption {
  id: number;
  customerType: "business" | "individual";
  displayName: string;
  shortName?: string | null;
  phone?: string;
  isActive?: boolean;
}

export function CustomerPicker({
  value,
  onChange,
  error,
  onOpenCreateModal,
  options,
}: {
  value: number | undefined;
  onChange: (id: number) => void;
  error?: string;
  /** Không truyền → không có nút "Thêm khách hàng mới" */
  onOpenCreateModal?: () => void;
  options: CustomerOption[];
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const customers = options.filter(
    (c) =>
      !search ||
      c.displayName.toLowerCase().includes(search.toLowerCase()) ||
      (c.shortName ?? "").toLowerCase().includes(search.toLowerCase()),
  );

  const selected = options.find((c) => c.id === value);

  function handleSelect(c: CustomerOption) {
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
        <div className="absolute z-50 mt-1 w-full rounded-md border border-border bg-bg-card shadow-lg">
          <div className="p-2 border-b border-border">
            <div className="relative">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-text-secondary" />
              <input
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên, mã số thuế..."
                className="w-full pl-7 pr-3 py-1.5 text-sm border-0 outline-none bg-transparent text-text-primary placeholder:text-text-disabled"
              />
            </div>
          </div>
          <div className="max-h-48 overflow-y-auto">
            {customers.length === 0 ? (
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
                    <User className="h-4 w-4 text-text-secondary shrink-0" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-text-primary truncate">
                      {c.displayName}
                    </p>
                    {c.shortName && (
                      <p className="text-xs text-text-secondary">
                        {c.shortName}
                      </p>
                    )}
                  </div>
                  {value === c.id && (
                    <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
                  )}
                </button>
              ))
            )}
          </div>
          {onOpenCreateModal && (
            <>
              <Separator />
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenCreateModal();
                }}
                className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-primary hover:bg-primary-light transition-colors cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Thêm khách hàng mới
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

