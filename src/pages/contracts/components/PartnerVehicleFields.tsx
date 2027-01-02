import type { FieldErrors, UseFormRegister } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PartnerVehicleForm } from "@/utils/partnerVehicle";

/** 3 ô thông tin xe đối tác, dùng chung cho dialog ở HĐ nguyên tắc và khối thêm nhanh lúc gán xe */
export function PartnerVehicleFields({
  register,
  errors,
  onEnter,
}: {
  register: UseFormRegister<PartnerVehicleForm>;
  errors: FieldErrors<PartnerVehicleForm>;
  /** Khối thêm nhanh nằm trong form khác: Enter lưu xe thay vì submit form ngoài */
  onEnter?: () => void;
}) {
  const onKeyDown = onEnter
    ? (e: React.KeyboardEvent) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        onEnter();
      }
    : undefined;
  return (
    <>
      <div className="space-y-1">
        <Label>
          Mã hiệu xe <span className="text-error">*</span>
        </Label>
        <Input {...register("model")} maxLength={100} placeholder="GS-4655" onKeyDown={onKeyDown} />
        {errors.model && <p className="text-xs text-error">{errors.model.message}</p>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label>
            Số chế tạo <span className="text-error">*</span>
          </Label>
          <Input
            {...register("serialNumber")}
            maxLength={100}
            placeholder="GS46-1234"
            className="uppercase placeholder:normal-case"
            onKeyDown={onKeyDown}
          />
          {errors.serialNumber && <p className="text-xs text-error">{errors.serialNumber.message}</p>}
        </div>
        <div className="space-y-1">
          <Label>Chiều cao làm việc (m)</Label>
          <Input
            type="number"
            step="any"
            min={0}
            {...register("workHeight", {
              setValueAs: (v) => (v === "" || v == null ? undefined : Number(v)),
            })}
            onKeyDown={onKeyDown}
          />
          {errors.workHeight && <p className="text-xs text-error">{errors.workHeight.message}</p>}
        </div>
      </div>
    </>
  );
}
