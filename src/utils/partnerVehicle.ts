import { z } from "zod";
import type { ContractVehicle, ContractVehicleBrief, CreatePartnerVehicleInput } from "@/types/contract.types";

/** Có `partnerId` = xe đối tác: không có trang chi tiết xe, không có trạng thái, ngày giao / trả nhập tay */
export const isPartnerVehicle = (vehicle: Pick<ContractVehicleBrief, "partnerId">): boolean => !!vehicle.partnerId;

export const vehicleLabel = (vehicle: { model: string; serialNumber: string; partnerId?: string; partnerName?: string }) =>
  `${vehicle.model} · ${vehicle.serialNumber}${vehicle.partnerId ? ` (xe đối tác: ${vehicle.partnerName ?? "—"})` : ""}`;

/** Tình trạng lần giao của xe đối tác, suy từ ngày */
export function getPartnerDeliveryBadge(cv: Pick<ContractVehicle, "deployDate" | "returnDate">) {
  if (cv.returnDate) return { label: "Đã trả", className: "bg-success-light text-success" };
  if (cv.deployDate) return { label: "Đang thuê", className: "bg-primary-light text-primary" };
  return { label: "Chưa giao", className: "bg-gray-100 text-gray-600" };
}

// Cùng luật với PartnerVehicleRules.cs
export const partnerVehicleSchema = z.object({
  model: z.string({ error: "Bắt buộc nhập mã hiệu xe" }).trim().min(1, "Bắt buộc nhập mã hiệu xe").max(100, "Tối đa 100 ký tự"),
  serialNumber: z
    .string({ error: "Bắt buộc nhập số chế tạo" })
    .trim()
    .min(1, "Bắt buộc nhập số chế tạo")
    .max(100, "Tối đa 100 ký tự"),
  workHeight: z.number({ error: "Phải là số" }).positive("Phải lớn hơn 0").max(1000, "Tối đa 1000 m").optional(),
});

export type PartnerVehicleForm = z.infer<typeof partnerVehicleSchema>;

export const EMPTY_PARTNER_VEHICLE = { model: "", serialNumber: "", workHeight: undefined };

/** BE tự viết hoa serial; gửi sẵn chữ hoa để so "đã đổi" cho đúng */
export const toPartnerVehicleBody = (form: PartnerVehicleForm): CreatePartnerVehicleInput => ({
  model: form.model,
  serialNumber: form.serialNumber.toUpperCase(),
  ...(form.workHeight != null ? { workHeight: form.workHeight } : {}),
});

/** Bấm lưu form cha khi khối "Thêm xe đối tác" còn mở: chặn lại, không thì xe đang nhập bị bỏ qua mà không báo */
export const PARTNER_QUICK_ADD_OPEN_MESSAGE = "Đang thêm xe đối tác: bấm “Lưu và chọn xe” hoặc “Hủy” trước khi lưu";
