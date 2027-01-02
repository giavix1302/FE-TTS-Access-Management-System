import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { getServiceErrorMessage } from "@/constants/serviceErrors";
import { applyApiErrors, getApiError, isConcurrentUpdateError } from "@/utils/apiError";
import { todayInVietnam, toDateOnly } from "@/utils/format";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { ContractVehicle } from "@/types/contract.types";

/**
 * Nhập nhanh ngày giao / ngày trả của xe đối tác (xe đối tác không có trạng thái để đổi). Chưa có ngày giao → nhập
 * ngày giao, có rồi → nhập ngày trả. Sửa lại ngày đã nhập thì dùng form Cập nhật lần giao xe. Mount khi cần mở.
 */
export function PartnerDateDialog({
  contractId,
  cv,
  onClose,
}: {
  contractId: string;
  cv: ContractVehicle;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const field = cv.deployDate ? "returnDate" : "deployDate";
  const label = cv.deployDate ? "Ngày trả" : "Ngày giao";
  const today = todayInVietnam();
  const [date, setDate] = useState(today);
  const [error, setError] = useState("");

  const mutation = useMutation({
    mutationFn: () => updateContractVehicle(contractId, cv.id, { [field]: date }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all });
      toast.success(`Đã ghi ${label.toLowerCase()}`);
      onClose();
    },
    onError: (err) => {
      applyApiErrors(
        err,
        (_name: string, { message }) => setError(message),
        ["deployDate", "returnDate"],
        getServiceErrorMessage(err),
      );
      const { code } = getApiError(err);
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.detail(contractId) });
      if (isConcurrentUpdateError(err) || code === "CONTRACT_NOT_ACTIVE" || code === "CONTRACT_VEHICLE_NOT_FOUND") {
        onClose();
      }
    },
  });

  return (
    <MobileSheetDialog open onOpenChange={(v) => !v && onClose()}>
      <MobileSheetContent mobileVariant="sheet" className="sm:max-w-sm">
        <MobileSheetHeader>
          <MobileSheetTitle>Nhập {label.toLowerCase()}</MobileSheetTitle>
        </MobileSheetHeader>
        <MobileSheetBody>
          <div className="rounded-md bg-bg-page px-3 py-2">
            <p className="text-[length:var(--fs-sm)] text-text-secondary">Xe đối tác: {cv.vehicle.partnerName}</p>
            <p className="text-[length:var(--fs-base)] font-medium text-text-primary">
              {cv.vehicle.model} · {cv.vehicle.serialNumber}
            </p>
          </div>
          <div className="space-y-1">
            <Label>
              {label} <span className="text-error">*</span>
            </Label>
            <DatePicker
              value={date}
              onChange={(v) => {
                setDate(v);
                setError("");
              }}
              minDate={toDateOnly(cv.deployDate)}
              maxDate={today}
            />
            {error && <p className="text-[length:var(--fs-sm)] text-error">{error}</p>}
          </div>
        </MobileSheetBody>
        <MobileSheetFooter>
          <Button type="button" variant="outline" onClick={onClose} className="cursor-pointer">
            Hủy
          </Button>
          <Button type="button" disabled={mutation.isPending} onClick={() => mutation.mutate()} className="cursor-pointer">
            {mutation.isPending ? "Đang lưu..." : "Lưu"}
          </Button>
        </MobileSheetFooter>
      </MobileSheetContent>
    </MobileSheetDialog>
  );
}
