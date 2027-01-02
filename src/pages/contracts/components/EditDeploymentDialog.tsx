import { useEffect, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  MobileSheetDialog,
  MobileSheetContent,
  MobileSheetHeader,
  MobileSheetTitle,
  MobileSheetBody,
  MobileSheetFooter,
} from "@/components/shared/MobileSheet";
import { DatePicker } from "@/components/shared/DatePicker";
import { updateContractVehicle } from "@/api/contracts.api";
import { getVehicles } from "@/api/vehicles.api";
import { getServiceErrorMessage } from "@/constants/serviceErrors";
import { applyApiErrors, getApiError, isConcurrentUpdateError } from "@/utils/apiError";
import { isFrameworkContract, isPartnerFramework } from "@/constants/contractType";
import { usePermission } from "@/hooks/usePermission";
import { PartnerVehiclePicker, type PartnerVehicleChoice } from "@/pages/contracts/components/PartnerVehiclePicker";
import { VehicleSourceToggle, type VehicleSource } from "@/pages/contracts/components/VehicleSourceToggle";
import { formatDate, todayInVietnam, toDateOnly } from "@/utils/format";
import { isPartnerVehicle, PARTNER_QUICK_ADD_OPEN_MESSAGE, vehicleLabel } from "@/utils/partnerVehicle";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { ContractDetail, ContractVehicle, UpdateContractVehicleInput } from "@/types/contract.types";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const editSchema = z.object({
  deployDate: z.string().nullable().optional(),
  // Chỉ xe đối tác
  returnDate: z.string().nullable().optional(),
  // Số ngày làm — BE nhận int ≥ 0
  workDays: z
    .number()
    .int("Số ngày phải là số nguyên")
    .min(0, "Số ngày làm phải >= 0")
    .max(3650, "Tối đa 3650 ngày")
    .nullable()
    .optional(),
  note: z.string().max(500, "Tối đa 500 ký tự").optional(),
  vehicleId: z.string().optional(),
  partnerVehicle: z.custom<PartnerVehicleChoice | undefined>(),
});

type EditForm = z.infer<typeof editSchema>;

interface EditDeploymentDialogProps {
  contractId: string;
  contract: Pick<ContractDetail, "contractType" | "customer">;
  /** Lần giao đang sửa (contractVehicle); undefined = đóng dialog */
  editItem?: ContractVehicle;
  /** Đổi xe cần hợp đồng active và quyền gán xe. */
  canSwap: boolean;
  /** HĐ đã đóng chỉ sửa được ghi chú; đổi workDays / deployDate → 400 CONTRACT_NOT_ACTIVE */
  isContractActive: boolean;
  onClose: () => void;
}

export function EditDeploymentDialog({ contractId, contract, editItem, canSwap, isContractActive, onClose }: EditDeploymentDialogProps) {
  const queryClient = useQueryClient();

  const isFramework = isFrameworkContract(contract);
  // Với đối tác: không số ngày làm, chỉ gán xe công ty
  const partnerFramework = isPartnerFramework(contract);
  const { hasPermission } = usePermission();
  const canPickCompany = hasPermission("vehicles.view");
  const currentIsPartner = !!editItem && isPartnerVehicle(editItem.vehicle);
  // Nguồn của xe SAU khi lưu: đổi qua lại giữa xe công ty và xe đối tác được khi chưa giao
  const [source, setSource] = useState<VehicleSource>("company");
  const isPartner = source === "partner";
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  // Xe công ty chưa xuất bãi mà chưa renting: gửi ngày lên sẽ bị 400 VEHICLE_NOT_DEPLOYED. Xe đối tác nhập tay được
  const waitingForDeploy =
    !!editItem && !isPartner && !editItem.deployDate && editItem.vehicle.status !== "renting";
  const deployDateLocked = !isContractActive || waitingForDeploy;

  const {
    control,
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    watch,
    formState: { errors },
  } = useForm<EditForm>({ resolver: zodResolver(editSchema) });

  const [deployDate, returnDate] = watch(["deployDate", "returnDate"]);

  // Dialog không unmount giữa các lần mở → reset theo editItem mỗi khi mở
  useEffect(() => {
    if (editItem) {
      const { vehicle } = editItem;
      setSource(isPartnerVehicle(vehicle) ? "partner" : "company");
      reset({
        deployDate: toDateOnly(editItem.deployDate) ?? null,
        returnDate: toDateOnly(editItem.returnDate) ?? null,
        workDays: editItem.workDays,
        note: editItem.note ?? "",
        vehicleId: isPartnerVehicle(vehicle) ? "" : vehicle.id,
        partnerVehicle: isPartnerVehicle(vehicle)
          ? { ...vehicle, partnerName: vehicle.partnerName ?? "" }
          : undefined,
      });
    }
  }, [editItem, reset]);

  const { data: vehiclesRes } = useQuery({
    // BE chỉ trả xe at_yard chưa có lần giao nào chưa trả. Xe hiện tại của lần giao này cũng đang được giữ
    // nên không nằm trong danh sách — Select luôn có sẵn mục riêng cho nó
    queryKey: [...QUERY_KEYS.vehicles.all, { assignable: true, forSwap: true }],
    queryFn: () => getVehicles({ assignable: true, page_size: 100 }),
    enabled: canSwap && canPickCompany && !isPartner && isContractActive && !!editItem && !editItem.deployDate,
    staleTime: 30_000,
  });

  const mutation = useMutation({
    mutationFn: (body: UpdateContractVehicleInput) =>
      updateContractVehicle(contractId, editItem!.id, body),
    onSuccess: () => {
      // workDays đổi → endDate của HĐ đổi theo → tải lại detail + list
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all });
      toast.success("Đã cập nhật lần giao xe");
      onClose();
    },
    onError: (err) => {
      applyApiErrors(
        err,
        setError,
        {
          deployDate: "deployDate",
          returnDate: "returnDate",
          workDays: "workDays",
          note: "note",
          vehicleId: "vehicleId",
          partnerVehicleId: "vehicleId",
        },
        getServiceErrorMessage(err),
      );
      const { code } = getApiError(err);
      // Dữ liệu trên màn hình đã cũ → đồng bộ để ô bị khóa đúng theo trạng thái mới
      if (code === "VEHICLE_NOT_DEPLOYED" || code === "CONTRACT_NOT_ACTIVE") {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.detail(contractId) });
      }
      if (code === "CONTRACT_VEHICLE_NOT_FOUND") {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.detail(contractId) });
        onClose();
      } else if (isConcurrentUpdateError(err)) onClose();
      // Xe vừa chọn không còn gán được → làm mới danh sách để chọn xe khác
      else if (code === "VEHICLE_NOT_ASSIGNABLE" || code === "VEHICLE_ALREADY_IN_CONTRACT") {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.vehicles.all });
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.partnerVehiclesAll });
      }
    },
  });

  const onSubmit = handleSubmit((form) => {
    if (!editItem) return;
    if (quickAddOpen) {
      toast.error(PARTNER_QUICK_ADD_OPEN_MESSAGE);
      return;
    }
    // Bỏ key = giữ nguyên; BE không có cách xóa ngày đã ghi → chỉ gửi giá trị đã đổi
    const body: UpdateContractVehicleInput = {};
    if (!deployDateLocked && form.deployDate && form.deployDate !== toDateOnly(editItem.deployDate)) {
      body.deployDate = form.deployDate;
    }
    if (isPartner && isContractActive && form.returnDate && form.returnDate !== toDateOnly(editItem.returnDate)) {
      if (!form.deployDate) {
        setError("returnDate", { message: "Nhập ngày giao trước khi nhập ngày trả" });
        return;
      }
      if (form.returnDate < form.deployDate) {
        setError("returnDate", { message: "Ngày trả phải sau hoặc bằng ngày giao" });
        return;
      }
      body.returnDate = form.returnDate;
    }
    if (isContractActive && !partnerFramework && form.workDays != null && form.workDays !== editItem.workDays) {
      body.workDays = form.workDays;
    }
    if ((form.note ?? "") !== (editItem.note ?? "")) body.note = form.note ?? "";
    if (isContractActive && canSwap && !editItem.deployDate) {
      const nextId = isPartner ? form.partnerVehicle?.id : form.vehicleId;
      if (!nextId) {
        setError("vehicleId", { message: "Bắt buộc chọn xe" });
        return;
      }
      if (nextId !== editItem.vehicle.id) body[isPartner ? "partnerVehicleId" : "vehicleId"] = nextId;
    }
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }
    mutation.mutate(body);
  });

  return (
    <MobileSheetDialog open={!!editItem} onOpenChange={(v) => !v && onClose()}>
      <MobileSheetContent mobileVariant="sheet" className="sm:!max-h-[90dvh] sm:max-w-md sm:!overflow-y-auto">
        <MobileSheetHeader>
          <MobileSheetTitle>{isContractActive ? "Cập nhật lần giao xe" : "Cập nhật ghi chú lần giao xe"}</MobileSheetTitle>
        </MobileSheetHeader>

        <form onSubmit={onSubmit} noValidate>
          <MobileSheetBody>
            {editItem && (
              <div className="rounded-md bg-bg-page px-3 py-2">
                <p className="text-[length:var(--fs-sm)] text-text-secondary">Xe</p>
                <p className="text-[length:var(--fs-base)] font-medium text-text-primary">
                  {vehicleLabel(editItem.vehicle)}
                </p>
              </div>
            )}

            {canSwap && editItem && !editItem.deployDate && (
              <div className="space-y-1">
                <Label>Đổi xe chưa giao</Label>
                {!partnerFramework && canPickCompany && isContractActive && (
                  <VehicleSourceToggle
                    value={source}
                    onChange={(next) => {
                      setSource(next);
                      clearErrors();
                    }}
                  />
                )}
                {isPartner ? (
                  <Controller
                    control={control}
                    name="partnerVehicle"
                    render={({ field }) => (
                      <PartnerVehiclePicker
                        value={field.value}
                        onQuickAddOpenChange={setQuickAddOpen}
                        disabled={!isContractActive}
                        onChange={(vehicle) => {
                          field.onChange(vehicle);
                          clearErrors("vehicleId");
                        }}
                      />
                    )}
                  />
                ) : (
                <Controller
                  control={control}
                  name="vehicleId"
                  render={({ field }) => (
                    <Select disabled={!isContractActive} value={field.value ?? ""} onValueChange={(v) => { if (!v) return; field.onChange(v); clearErrors("vehicleId"); }}>
                      <SelectTrigger><SelectValue placeholder="Chọn xe" /></SelectTrigger>
                      <SelectContent>
                        {!currentIsPartner && (
                          <SelectItem value={editItem.vehicle.id}>{editItem.vehicle.model} · {editItem.vehicle.serialNumber}</SelectItem>
                        )}
                        {(vehiclesRes?.data ?? []).filter((vehicle) => vehicle.id !== editItem.vehicle.id).map((vehicle) => (
                          <SelectItem key={vehicle.id} value={String(vehicle.id)}>{vehicle.model} · {vehicle.serialNumber}{vehicle.workHeight != null && ` · ${vehicle.workHeight} m`}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                )}
                {errors.vehicleId && (
                  <p className="text-[length:var(--fs-sm)] text-error">{errors.vehicleId.message}</p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>{isPartner ? "Ngày giao" : "Ngày xuất bãi"}</Label>
                <Controller
                  control={control}
                  name="deployDate"
                  render={({ field }) => (
                    <DatePicker
                      value={field.value ?? undefined}
                      onChange={field.onChange}
                      placeholder={isPartner ? "Chưa giao" : "Chưa xuất bãi"}
                      maxDate={(isPartner ? returnDate : toDateOnly(editItem?.returnDate)) ?? todayInVietnam()}
                      disabled={deployDateLocked}
                    />
                  )}
                />
                {errors.deployDate && (
                  <p className="text-[length:var(--fs-sm)] text-error">{errors.deployDate.message}</p>
                )}
              </div>
              {/* Xe công ty: chỉ đọc, BE tự ghi khi xe về bãi. Xe đối tác: nhập tay, sửa lại được khi HĐ còn mở */}
              <div className="space-y-1">
                <Label>Ngày trả xe</Label>
                {isPartner ? (
                  <Controller
                    control={control}
                    name="returnDate"
                    render={({ field }) => (
                      <DatePicker
                        value={field.value ?? undefined}
                        onChange={field.onChange}
                        placeholder="Chưa trả"
                        minDate={deployDate ?? undefined}
                        maxDate={todayInVietnam()}
                        disabled={!isContractActive || !deployDate}
                      />
                    )}
                  />
                ) : (
                  <p className="flex h-9 items-center rounded-md bg-bg-page px-3 text-[length:var(--fs-base)] text-text-primary">
                    {editItem?.returnDate ? formatDate(toDateOnly(editItem.returnDate)) : "Chưa trả"}
                  </p>
                )}
                {errors.returnDate && (
                  <p className="text-[length:var(--fs-sm)] text-error">{errors.returnDate.message}</p>
                )}
              </div>
            </div>
            <p className="-mt-2 text-[length:var(--fs-sm)] text-text-secondary">
              {!isContractActive
                ? "Hợp đồng đã đóng nên không đổi được ngày và số ngày làm, chỉ sửa được ghi chú."
                : isPartner
                  ? "Ngày giao và ngày trả đã ghi không xóa được, chỉ đổi sang ngày khác."
                  : waitingForDeploy
                    ? "Ngày xuất bãi được ghi khi xe chuyển sang đang cho thuê."
                    : "Ngày xuất bãi đã ghi không xóa được, chỉ đổi sang ngày khác."}
              {!isPartner && " Ngày trả được ghi khi đổi trạng thái xe ở trang xe và không sửa được sau đó."}
            </p>

            {!partnerFramework && <div className="space-y-1">
              <Label htmlFor="deployment-work-days">Số ngày làm</Label>
              <Input
                id="deployment-work-days"
                type="number"
                min={0}
                max={3650}
                step={1}
                disabled={!isContractActive}
                {...register("workDays", {
                  setValueAs: (v) => (v === "" || v == null ? null : Number(v)),
                  // Ô đang có sẵn số 0 → gõ tiếp không được ra "030"
                  onChange: (e) => {
                    e.target.value = e.target.value.replace(/^0+(?=\d)/, "");
                  },
                })}
              />
              {errors.workDays && (
                <p className="text-[length:var(--fs-sm)] text-error">{errors.workDays.message}</p>
              )}
              <p className="text-[length:var(--fs-sm)] text-text-secondary">
                {isFramework
                  ? "0 = chưa nhập. Hạn trả của xe tính từ ngày giao, hệ thống nhắc khi đến hạn mà xe chưa trả. "
                  : "0 = chưa nhập. Là số ngày xe này làm: xe thay thế chỉ nhập phần của nó, không cộng dồn " +
                    "với xe được thay. Xe của hợp đồng gốc tính từ ngày bắt đầu hợp đồng, xe của phụ lục tính từ " +
                    "ngày bắt đầu phụ lục. Ngày kết thúc hợp đồng là ngày kết thúc muộn nhất trong các xe/chuỗi xe thay thế. "}
                Không làm đổi tiền — muốn thu thêm, hãy sửa số lượng của dòng dịch vụ (hoặc lập phụ lục).
              </p>
            </div>}

            <div className="space-y-1">
              <Label htmlFor="deployment-note">Ghi chú</Label>
              <Textarea id="deployment-note" rows={2} maxLength={500} {...register("note")} />
              {errors.note && <p className="text-[length:var(--fs-sm)] text-error">{errors.note.message}</p>}
            </div>
          </MobileSheetBody>

          <MobileSheetFooter>
            <Button type="button" variant="outline" onClick={onClose} className="cursor-pointer">
              Hủy
            </Button>
            <Button type="submit" disabled={mutation.isPending} className="cursor-pointer">
              {mutation.isPending ? "Đang lưu..." : "Lưu"}
            </Button>
          </MobileSheetFooter>
        </form>
      </MobileSheetContent>
    </MobileSheetDialog>
  );
}
