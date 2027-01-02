import { cn } from "@/lib/utils";

export type VehicleSource = "company" | "partner";

const SOURCES: { value: VehicleSource; label: string }[] = [
  { value: "company", label: "Xe công ty" },
  { value: "partner", label: "Xe đối tác" },
];

/** Chọn nguồn xe khi gán. HĐ nguyên tắc với đối tác chỉ gán xe công ty → nơi dùng không render */
export function VehicleSourceToggle({
  value,
  onChange,
}: {
  value: VehicleSource;
  onChange: (value: VehicleSource) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Nguồn xe" className="grid grid-cols-2 gap-1 rounded-lg bg-bg-page p-1">
      {SOURCES.map((s) => (
        <button
          key={s.value}
          type="button"
          role="radio"
          aria-checked={value === s.value}
          onClick={() => onChange(s.value)}
          className={cn(
            "cursor-pointer rounded-md px-3 py-1.5 text-[length:var(--fs-sm)] font-medium transition-colors",
            value === s.value
              ? "bg-bg-card text-primary shadow-sm"
              : "text-text-secondary hover:text-text-primary",
          )}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}
