import { useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PickList, type PickOption } from "@/pages/contracts/components/PickList";
import { cn } from "@/lib/utils";

interface SearchPickerProps {
  id?: string;
  /** Chữ hiện trong ô khi đã chọn; rỗng = chưa chọn */
  valueLabel?: string;
  value?: string;
  options: PickOption[];
  onPick: (id: string) => void;
  /** Có = hiện nút X để bỏ chọn */
  onClear?: () => void;
  search: string;
  onSearchChange: (value: string) => void;
  loading?: boolean;
  placeholder: string;
  emptyText: string;
  disabled?: boolean;
  /** Nút phụ dưới danh sách (vd "Thêm xe đối tác"). Nhận hàm đóng danh sách */
  footer?: (close: () => void) => React.ReactNode;
}

/** Ô chọn 1 mục có tìm kiếm phía BE: gõ trong chính ô, danh sách xổ bên dưới. Nơi dùng tự debounce + tải `options` */
export function SearchPicker({
  id,
  valueLabel,
  value,
  options,
  onPick,
  onClear,
  search,
  onSearchChange,
  loading,
  placeholder,
  emptyText,
  disabled,
  footer,
}: SearchPickerProps) {
  const [open, setOpen] = useState(false);
  const clearable = !!onClear && !!valueLabel && !open && !disabled;

  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) onSearchChange("");
  }

  return (
    <div className="relative min-w-0 max-w-full">
      <Popover open={open} onOpenChange={changeOpen}>
        <PopoverTrigger asChild>
          <div className="relative min-w-0 max-w-full">
            <Search className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-text-secondary" />
            <Input
              id={id}
              role="combobox"
              aria-expanded={open}
              autoComplete="off"
              disabled={disabled}
              value={open ? search : (valueLabel ?? "")}
              onFocus={() => {
                onSearchChange("");
                setOpen(true);
              }}
              // preventDefault: chặn PopoverTrigger toggle đóng lại ngay sau khi focus vừa mở
              onClick={(e) => {
                e.preventDefault();
                setOpen(true);
              }}
              onChange={(e) => {
                onSearchChange(e.target.value);
                setOpen(true);
              }}
              // Enter khi đang tìm không được submit form với mục đã chọn trước đó
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
              placeholder={placeholder}
              className="w-full min-w-0 cursor-pointer truncate pl-9 pr-10"
            />
            {!clearable && (
              <ChevronDown
                className={cn(
                  "pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary transition-transform",
                  open && "rotate-180",
                )}
              />
            )}
          </div>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          sideOffset={4}
          className="w-[var(--radix-popover-trigger-width)] min-w-0 overflow-hidden border-border p-0"
          onOpenAutoFocus={(e) => e.preventDefault()}
          // Trả focus về ô nhập sẽ mở lại danh sách ngay (onFocus)
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          <PickList
            variant="simple"
            options={options}
            value={value}
            onChange={(picked) => {
              onPick(picked);
              changeOpen(false);
            }}
            loading={loading}
            emptyText={emptyText}
          />
          {footer && <div className="border-t border-border p-1">{footer(() => changeOpen(false))}</div>}
        </PopoverContent>
      </Popover>
      {clearable && (
        <button
          type="button"
          aria-label="Bỏ chọn"
          onClick={onClear}
          className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-text-secondary hover:bg-bg-page hover:text-error"
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}
