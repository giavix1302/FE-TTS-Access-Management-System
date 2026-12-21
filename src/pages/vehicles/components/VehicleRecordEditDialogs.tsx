import type { ReactNode } from "react";
import { Controller, useForm, type FieldValues, type Path, type UseFormSetError } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DatePicker } from "@/components/shared/DatePicker";
import {
  MobileSheetBody,
  MobileSheetContent,
  MobileSheetDialog,
  MobileSheetFooter,
  MobileSheetHeader,
  MobileSheetTitle,
} from "@/components/shared/MobileSheet";
import { updateVehicleInspection, updateVehicleInsurance } from "@/api/vehicles.api";
import { applyApiErrors, isConcurrentUpdateError } from "@/utils/apiError";
import { toDateOnly } from "@/utils/format";
import { QUERY_KEYS } from "@/utils/queryKeys";
import {
  inspectionSchema,
  insuranceSchema,
  type InspectionForm,
  type InsuranceForm,
} from "@/pages/vehicles/components/vehicleRecord.schema";
import type { InspectionRecord, InsuranceRecord, UpdateInspectionBody, UpdateInsuranceBody } from "@/types/vehicle.types";

// Sửa tay thông tin bảo hiểm / kiểm định (PUT sửa từng phần). Không có ô file: thay file đi qua nút Thay thế
// trên thẻ file (dialog đồng bộ). Chỉ mount khi đang sửa (`{editing && <… />}`) nên mỗi lần mở là form mới.
// Luật PUT: chỉ gửi field đã đổi; "" xóa số / công ty BH; ngày chỉ đổi được, KHÔNG xóa về trống được.

const CLEAR_DATE_MESSAGE = "Không xóa trống được, chỉ sửa sang ngày khác";

/** Chuỗi tùy chọn: đã đổi thì gửi (kể cả "" = xóa), không đổi thì bỏ key */
const changedText = (before: string | null | undefined, after?: string) => {
  const value = (after ?? "").trim();
  return value === (before ?? "") ? undefined : value;
};

/**
 * Ngày: đã đổi thì gửi; ô đã có ngày mà bị xóa trống → báo lỗi tại ô (BE coi trống = giữ nguyên, không xóa được).
 * Trả `false` khi bị chặn.
 */
function changedDate<T extends FieldValues>(
  before: string | null | undefined,
  after: string | undefined,
  field: Path<T>,
  setError: UseFormSetError<T>,
): string | undefined | false {
  const prev = toDateOnly(before) ?? "";
  if (prev && !after) {
    setError(field, { message: CLEAR_DATE_MESSAGE }, { shouldFocus: true });
    return false;
  }
  return after && after !== prev ? after : undefined;
}

function FormField({ label, required, error, children }: { label: string; required?: boolean; error?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-[length:var(--fs-base)] font-medium">
        {label} {required && <span className="text-error">*</span>}
      </Label>
      {children}
      {error && <p className="text-[length:var(--fs-sm)] text-error">{error}</p>}
    </div>
  );
}

function EditSheet({
  title,
  formId,
  pending,
  onClose,
  children,
}: {
  title: string;
  formId: string;
  pending: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    // Đang lưu thì Esc / bấm nền không đóng (nút Hủy cũng đã khóa)
    <MobileSheetDialog open onOpenChange={(v) => !v && !pending && onClose()}>
      <MobileSheetContent mobileVariant="sheet" className="sm:max-w-lg">
        <MobileSheetHeader>
          <MobileSheetTitle>{title}</MobileSheetTitle>
        </MobileSheetHeader>
        <MobileSheetBody>{children}</MobileSheetBody>
        <MobileSheetFooter>
          <Button type="button" variant="outline" className="border-border cursor-pointer" onClick={onClose} disabled={pending}>
            Hủy
          </Button>
          <Button type="submit" form={formId} className="bg-primary hover:bg-primary-dark text-white cursor-pointer" disabled={pending}>
            {pending ? "Đang lưu..." : "Lưu"}
          </Button>
        </MobileSheetFooter>
      </MobileSheetContent>
    </MobileSheetDialog>
  );
}

// ─── Bảo hiểm ─────────────────────────────────────────────────────────────────

export function InsuranceEditDialog({
  vehicleId,
  record,
  onClose,
}: {
  vehicleId: string;
  record: InsuranceRecord;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const form = useForm<InsuranceForm>({
    resolver: zodResolver(insuranceSchema),
    defaultValues: {
      insuranceNumber: record.insuranceNumber ?? "",
      provider: record.provider ?? "",
      issueDate: toDateOnly(record.issueDate) ?? "",
      expiryDate: toDateOnly(record.expiryDate) ?? "",
    },
  });
  const { register, control, handleSubmit, setError, formState: { errors } } = form;

  const mutation = useMutation({
    mutationFn: (body: UpdateInsuranceBody) => updateVehicleInsurance(vehicleId, record.id, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.vehicles.insurance(vehicleId) });
      // Đổi ngày hết hạn → BE tạo lại nhắc hết hạn
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard.all });
      toast.success("Đã cập nhật bảo hiểm");
      onClose();
    },
    onError: (err) => {
      applyApiErrors(err, setError, ["insuranceNumber", "provider", "issueDate", "expiryDate"]);
      if (isConcurrentUpdateError(err)) onClose();
    },
  });

  const submit = handleSubmit((v) => {
    const issueDate = changedDate(record.issueDate, v.issueDate, "issueDate", setError);
    const expiryDate = changedDate(record.expiryDate, v.expiryDate, "expiryDate", setError);
    if (issueDate === false || expiryDate === false) return;
    const body: UpdateInsuranceBody = {
      insuranceNumber: changedText(record.insuranceNumber, v.insuranceNumber),
      provider: changedText(record.provider, v.provider),
      issueDate,
      expiryDate,
    };
    // JSON bỏ key undefined; không đổi gì thì đóng luôn
    if (Object.values(body).every((x) => x === undefined)) return onClose();
    mutation.mutate(body);
  });

  return (
    <EditSheet title="Sửa bảo hiểm" formId="insurance-edit-form" pending={mutation.isPending} onClose={onClose}>
      <form id="insurance-edit-form" onSubmit={submit} className="flex flex-col gap-4">
        <FormField label="Số bảo hiểm" error={errors.insuranceNumber?.message}>
          <Input {...register("insuranceNumber")} placeholder="VD: BH-2024-001" className="border-border" />
        </FormField>
        <FormField label="Công ty BH" error={errors.provider?.message}>
          <Input {...register("provider")} placeholder="VD: Bảo Việt" className="border-border" />
        </FormField>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Ngày cấp" error={errors.issueDate?.message}>
            <Controller
              control={control}
              name="issueDate"
              render={({ field }) => <DatePicker value={field.value || undefined} onChange={field.onChange} />}
            />
          </FormField>
          <FormField label="Ngày hết hạn" required error={errors.expiryDate?.message}>
            <Controller
              control={control}
              name="expiryDate"
              render={({ field }) => <DatePicker value={field.value || undefined} onChange={field.onChange} />}
            />
          </FormField>
        </div>
      </form>
    </EditSheet>
  );
}

// ─── Kiểm định ────────────────────────────────────────────────────────────────

export function InspectionEditDialog({
  vehicleId,
  record,
  onClose,
}: {
  vehicleId: string;
  record: InspectionRecord;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const form = useForm<InspectionForm>({
    resolver: zodResolver(inspectionSchema),
    defaultValues: {
      inspectionNumber: record.inspectionNumber ?? "",
      inspectionDate: toDateOnly(record.inspectionDate) ?? "",
      expiryDate: toDateOnly(record.expiryDate) ?? "",
      result: record.result ?? undefined,
    },
  });
  const { register, control, handleSubmit, setError, formState: { errors } } = form;

  const mutation = useMutation({
    mutationFn: (body: UpdateInspectionBody) => updateVehicleInspection(vehicleId, record.id, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.vehicles.inspection(vehicleId) });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard.all });
      toast.success("Đã cập nhật kiểm định");
      onClose();
    },
    onError: (err) => {
      applyApiErrors(err, setError, ["inspectionNumber", "inspectionDate", "expiryDate", "result"]);
      if (isConcurrentUpdateError(err)) onClose();
    },
  });

  const submit = handleSubmit((v) => {
    const inspectionDate = changedDate(record.inspectionDate, v.inspectionDate, "inspectionDate", setError);
    const expiryDate = changedDate(record.expiryDate, v.expiryDate, "expiryDate", setError);
    if (inspectionDate === false || expiryDate === false) return;
    const body: UpdateInspectionBody = {
      inspectionNumber: changedText(record.inspectionNumber, v.inspectionNumber),
      inspectionDate,
      expiryDate,
      result: v.result && v.result !== record.result ? v.result : undefined,
    };
    if (Object.values(body).every((x) => x === undefined)) return onClose();
    mutation.mutate(body);
  });

  return (
    <EditSheet title="Sửa kiểm định" formId="inspection-edit-form" pending={mutation.isPending} onClose={onClose}>
      <form id="inspection-edit-form" onSubmit={submit} className="flex flex-col gap-4">
        <FormField label="Số kiểm định" error={errors.inspectionNumber?.message}>
          <Input {...register("inspectionNumber")} placeholder="VD: KD-2024-001" className="border-border" />
        </FormField>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Ngày kiểm định" error={errors.inspectionDate?.message}>
            <Controller
              control={control}
              name="inspectionDate"
              render={({ field }) => <DatePicker value={field.value || undefined} onChange={field.onChange} />}
            />
          </FormField>
          <FormField label="Ngày hết hạn" required error={errors.expiryDate?.message}>
            <Controller
              control={control}
              name="expiryDate"
              render={({ field }) => <DatePicker value={field.value || undefined} onChange={field.onChange} />}
            />
          </FormField>
        </div>
        <FormField label="Kết quả" error={errors.result?.message}>
          <Controller
            control={control}
            name="result"
            render={({ field }) => (
              // Đã có kết quả thì không bỏ trống lại được (BE không xóa) → chỉ cho chọn Đạt / Không đạt
              <Select value={field.value ?? ""} onValueChange={field.onChange}>
                <SelectTrigger className="border-border cursor-pointer">
                  <SelectValue placeholder="Chưa có kết quả" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="passed">Đạt</SelectItem>
                  <SelectItem value="failed">Không đạt</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
        </FormField>
      </form>
    </EditSheet>
  );
}
