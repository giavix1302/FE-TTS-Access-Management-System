import { useEffect, useEffectEvent, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SearchPicker } from "@/components/shared/SearchPicker";
import { createPartnerVehicle, getPartnerVehicles } from "@/api/partner-vehicles.api";
import { getServiceErrorMessage } from "@/constants/serviceErrors";
import { useDebounce } from "@/hooks/useDebounce";
import { usePermission } from "@/hooks/usePermission";
import { ContractPicker, type ContractChoice } from "@/pages/contracts/components/ContractPicker";
import { PartnerVehicleFields } from "@/pages/contracts/components/PartnerVehicleFields";
import { applyApiErrors } from "@/utils/apiError";
import { QUERY_KEYS } from "@/utils/queryKeys";
import {
  EMPTY_PARTNER_VEHICLE,
  partnerVehicleSchema,
  toPartnerVehicleBody,
  type PartnerVehicleForm,
} from "@/utils/partnerVehicle";
import type { PartnerVehicle } from "@/types/contract.types";

export type PartnerVehicleChoice = Pick<PartnerVehicle, "id" | "model" | "serialNumber" | "partnerName">;

/**
 * Khối thêm nhanh xe đối tác ngay lúc gán xe. Là <div> chứ không phải dialog / form: nằm trong form gán xe, mở thêm
 * dialog sẽ chồng 2 lớp nền tối. File lý lịch bổ sung sau ở HĐ nguyên tắc
 */
function PartnerVehicleQuickAdd({
  onCreated,
  onCancel,
  onOpenChange,
}: {
  onCreated: (vehicle: PartnerVehicle) => void;
  onCancel: () => void;
  onOpenChange: (open: boolean) => void;
}) {
  // Báo theo mount / unmount: đổi nguồn xe, đổi dịch vụ, khóa ô… cũng làm khối này biến mất
  const notifyOpen = useEffectEvent(onOpenChange);
  useEffect(() => {
    notifyOpen(true);
    return () => notifyOpen(false);
  }, []);

  const queryClient = useQueryClient();
  const [framework, setFramework] = useState<ContractChoice>();
  const [frameworkError, setFrameworkError] = useState("");
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<PartnerVehicleForm>({
    resolver: zodResolver(partnerVehicleSchema),
    defaultValues: EMPTY_PARTNER_VEHICLE,
  });

  const mutation = useMutation({
    mutationFn: (form: PartnerVehicleForm) => createPartnerVehicle(framework!.id, toPartnerVehicleBody(form)),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.partnerVehiclesAll });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.detail(framework!.id) });
      toast.success("Đã thêm xe đối tác");
      onCreated(res.data);
    },
    onError: (err) => {
      applyApiErrors(err, setError, ["serialNumber", "model", "workHeight"], getServiceErrorMessage(err));
    },
  });

  const submit = () => {
    if (mutation.isPending) return;
    if (!framework) setFrameworkError("Bắt buộc chọn đối tác");
    handleSubmit((form) => framework && mutation.mutate(form))();
  };

  return (
    <div className="space-y-3 rounded-lg border border-primary/30 bg-primary-light/40 p-3">
      <p className="text-[length:var(--fs-sm)] font-medium text-text-primary">Thêm xe đối tác</p>
      <div className="space-y-1">
        <Label>
          Đối tác <span className="text-error">*</span>
        </Label>
        <ContractPicker
          kind="partner"
          value={framework}
          onChange={(choice) => {
            setFramework(choice);
            setFrameworkError("");
          }}
          placeholder="Tìm đối tác..."
          emptyText="Chưa có hợp đồng nguyên tắc nào đang mở với đối tác. Tạo hợp đồng trước, khách hàng phải bật “Là đối tác”."
        />
        {frameworkError && <p className="text-xs text-error">{frameworkError}</p>}
      </div>
      <PartnerVehicleFields register={register} errors={errors} onEnter={submit} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel} className="cursor-pointer">
          Hủy
        </Button>
        <Button type="button" size="sm" disabled={mutation.isPending} onClick={submit} className="cursor-pointer">
          {mutation.isPending ? "Đang lưu..." : "Lưu và chọn xe"}
        </Button>
      </div>
    </div>
  );
}

/** Ô chọn xe đối tác đang rảnh (của mọi đối tác) + thêm nhanh xe chưa khai báo */
export function PartnerVehiclePicker({
  value,
  onChange,
  onQuickAddOpenChange,
  excludeIds = [],
  disabled,
  placeholder = "Tìm mã hiệu, số chế tạo, đối tác...",
}: {
  value?: PartnerVehicleChoice;
  onChange: (vehicle: PartnerVehicleChoice) => void;
  /** Khối "Thêm xe đối tác" đang mở: form cha phải chặn lưu (PARTNER_QUICK_ADD_OPEN_MESSAGE) */
  onQuickAddOpenChange: (open: boolean) => void;
  /** Xe đã chọn ở dòng khác của form (API không có exclude_ids như xe công ty) */
  excludeIds?: string[];
  disabled?: boolean;
  placeholder?: string;
}) {
  const { hasPermission } = usePermission();
  // POST xe đối tác cần contracts.update (người chỉ có contracts.create vẫn chọn được xe có sẵn)
  const canAdd = hasPermission("contracts.update");
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const keyword = useDebounce(search.trim(), 300);
  const params = { assignable: true as const, page_size: 100, ...(keyword ? { search: keyword } : {}) };
  const { data, isLoading, isError } = useQuery({
    queryKey: QUERY_KEYS.contracts.partnerVehicles(params),
    queryFn: () => getPartnerVehicles(params),
    staleTime: 30 * 1000,
  });
  const vehicles = (data?.data ?? []).filter((v) => !excludeIds.includes(v.id));

  if (adding && !disabled) {
    return (
      <PartnerVehicleQuickAdd
        onCreated={(vehicle) => {
          setAdding(false);
          onChange(vehicle);
        }}
        onCancel={() => setAdding(false)}
        onOpenChange={onQuickAddOpenChange}
      />
    );
  }

  return (
    <SearchPicker
      value={value?.id}
      valueLabel={value && `${value.model} · ${value.serialNumber} · ${value.partnerName}`}
      options={vehicles.map((v) => ({
        id: v.id,
        primary: `${v.model} · ${v.serialNumber}`,
        secondary: v.partnerName,
        badge: v.workHeight != null ? `${v.workHeight} m` : undefined,
      }))}
      onPick={(id) => {
        const picked = vehicles.find((v) => v.id === id);
        if (picked) onChange(picked);
      }}
      search={search}
      onSearchChange={setSearch}
      loading={isLoading}
      disabled={disabled}
      placeholder={placeholder}
      emptyText={
        isError
          ? "Không tải được danh sách xe, vui lòng thử lại"
          : search.trim()
            ? "Không tìm thấy xe phù hợp"
            : "Không có xe đối tác nào đang rảnh"
      }
      footer={
        canAdd
          ? (close) => (
              <button
                type="button"
                onClick={() => {
                  close();
                  setAdding(true);
                }}
                className="flex w-full cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-2 text-[length:var(--fs-sm)] font-medium text-primary hover:bg-primary-light"
              >
                <Plus size={14} />
                Thêm xe đối tác
              </button>
            )
          : undefined
      }
    />
  );
}
