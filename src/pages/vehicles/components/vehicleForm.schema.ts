import { type UseFormReturn } from "react-hook-form";
import { z } from "zod";
import { applyApiErrors } from "@/utils/apiError";
import { toDateOnly, todayInVietnam } from "@/utils/format";
import { isFieldHiddenNow, omitUntouchedEmpty, type IsFieldHidden } from "@/utils/hiddenFields";
import { HIDDEN_FIELDS, type HiddenFieldKey } from "@/constants/hiddenFields";
import type {
  CreateVehicleBody,
  VehicleDetail,
  VehicleUpsertBody,
} from "@/types/vehicle.types";

// ─── Schema ───────────────────────────────────────────────────────────────────
// Ràng buộc theo docs/docs-be/vehicle_fe.md §4.3

// <input type="number"> rỗng trả "" → coi là chưa nhập (không coerce thành 0)
const emptyToUndefined = (v: unknown) =>
  v === "" || v == null || (typeof v === "number" && Number.isNaN(v)) ? undefined : v;

const optionalNumber = () =>
  z.preprocess(emptyToUndefined, z.coerce.number({ error: "Phải là số" }).optional());

const optionalPositive = (int = false) =>
  z.preprocess(
    emptyToUndefined,
    (int
      ? z.coerce.number({ error: "Phải là số" }).int("Phải là số nguyên")
      : z.coerce.number({ error: "Phải là số" })
    )
      .positive("Phải lớn hơn 0")
      .optional(),
  );

const maxYear = new Date().getFullYear() + 1;

// Ô form → key ẩn field (docs-10122026-hidden-fields-remap). Chỉ còn người sở hữu + giá mua: form vẫn hiện đủ ô, nhưng khi
// SỬA mà field bị ẩn thì GET không trả giá trị → ô trống → không gửi (gửi "" sẽ xóa giá trị cũ mà người dùng không thấy)
export const VEHICLE_HIDDEN_FIELD_MAP = {
  ownerName: HIDDEN_FIELDS.vehicles.ownerName,
  purchasePrice: HIDDEN_FIELDS.vehicles.purchasePrice,
} as const satisfies Record<string, HiddenFieldKey>;

// Mặc định đọc danh sách ẩn lúc validate / submit → schema tạo 1 lần ở module vẫn đúng sau khi danh sách đổi
const currentHidden: IsFieldHidden = isFieldHiddenNow;

// Năm SX / loại động cơ bắt buộc; loại xe bắt buộc khi thêm. Không còn field nào trong 3 ô này bị che được
export const makeVehicleSchema = (mode: "create" | "edit") =>
  z
    .object({
      serialNumber: z.string().trim().max(100, "Tối đa 100 ký tự").optional(),
      model: z.string({ error: "Bắt buộc nhập mã hiệu xe" }).trim().min(1, "Bắt buộc nhập mã hiệu xe").max(100, "Tối đa 100 ký tự"),
      manufacturer: z.string({ error: "Bắt buộc nhập hãng sản xuất" }).trim().min(1, "Bắt buộc nhập hãng sản xuất").max(100, "Tối đa 100 ký tự"),
      manufactureYear: z.preprocess(
        emptyToUndefined,
        z.coerce
          .number({ error: "Phải là số" })
          .int("Phải là số nguyên")
          .min(1900, "Năm không hợp lệ (từ 1900)")
          .max(maxYear, `Năm không hợp lệ (tối đa ${maxYear})`)
          .optional(),
      ),
      engineType: z.enum(["Fuel", "Electric"], { error: "Bắt buộc chọn loại động cơ" }).optional(),
      // Thêm: bắt buộc. Sửa: xe cũ có thể chưa có loại → để trống = giữ nguyên
      vehicleType: z
        .enum(["telescopic_boom", "articulating_boom", "scissor", "vertical_mast", "spider"])
        .optional(),
      capacity: optionalPositive(),
      occupancy: optionalPositive(true),
      platformHeight: optionalNumber(),
      workHeight: optionalPositive(),
      liftingSpeed: optionalNumber(),
      travelingSpeed: optionalNumber(),
      note: z.string().trim().max(1000, "Tối đa 1000 ký tự").optional(),
      ownerName: z.string().trim().max(200, "Người sở hữu tối đa 200 ký tự").optional(),
      purchaseDate: z
        .string()
        .optional()
        .refine((v) => !v || v <= todayInVietnam(), "Ngày mua không được ở tương lai"),
      purchasePrice: z.number().min(0, "Giá mua không hợp lệ (không được âm)").optional(),
      lat: z.preprocess(
        emptyToUndefined,
        z.coerce.number({ error: "Phải là số" }).min(-90, "Từ -90 đến 90").max(90, "Từ -90 đến 90").optional(),
      ),
      lng: z.preprocess(
        emptyToUndefined,
        z.coerce.number({ error: "Phải là số" }).min(-180, "Từ -180 đến 180").max(180, "Từ -180 đến 180").optional(),
      ),
    })
    .superRefine((v, ctx) => {
      // Cả thêm lẫn sửa: PUT gửi serial "" → 400
      if (!v.serialNumber) {
        ctx.addIssue({ code: "custom", path: ["serialNumber"], message: "Bắt buộc nhập số chế tạo" });
      }
      if (v.manufactureYear == null) {
        ctx.addIssue({ code: "custom", path: ["manufactureYear"], message: "Bắt buộc nhập năm sản xuất" });
      }
      if (!v.engineType) {
        ctx.addIssue({ code: "custom", path: ["engineType"], message: "Bắt buộc chọn loại động cơ" });
      }
      if (mode === "create" && !v.vehicleType) {
        ctx.addIssue({ code: "custom", path: ["vehicleType"], message: "Bắt buộc chọn loại xe" });
      }
      // lat/lng đi theo cặp
      if ((v.lat == null) !== (v.lng == null)) {
        const path = v.lat == null ? "lat" : "lng";
        ctx.addIssue({ code: "custom", path: [path], message: "Nhập đủ cả vĩ độ và kinh độ" });
      }
    });

type VehicleSchema = ReturnType<typeof makeVehicleSchema>;
export type VehicleFormInput = z.input<VehicleSchema>;
export type VehicleFormValues = z.output<VehicleSchema>;
export type VehicleFormApi = UseFormReturn<VehicleFormInput, unknown, VehicleFormValues>;

export const EMPTY_VEHICLE_FORM: VehicleFormInput = {
  serialNumber: "",
  model: "",
  manufacturer: "",
  manufactureYear: "",
  engineType: undefined,
  vehicleType: undefined,
  capacity: "",
  occupancy: "",
  platformHeight: "",
  workHeight: "",
  liftingSpeed: "",
  travelingSpeed: "",
  note: "",
  ownerName: "",
  purchaseDate: "",
  purchasePrice: undefined,
  lat: "",
  lng: "",
};

export const vehicleToFormValues = (v: VehicleDetail): VehicleFormInput => ({
  serialNumber: v.serialNumber,
  model: v.model,
  manufacturer: v.manufacturer,
  manufactureYear: v.manufactureYear ?? "",
  engineType: v.engineType,
  vehicleType: v.vehicleType ?? undefined,
  capacity: v.capacity ?? "",
  occupancy: v.occupancy ?? "",
  platformHeight: v.platformHeight ?? "",
  workHeight: v.workHeight ?? "",
  liftingSpeed: v.liftingSpeed ?? "",
  travelingSpeed: v.travelingSpeed ?? "",
  note: v.note ?? "",
  ownerName: v.ownerName ?? "",
  purchaseDate: toDateOnly(v.purchaseDate) ?? "",
  purchasePrice: v.purchasePrice ?? undefined,
  lat: "",
  lng: "",
});

// PUT sửa từng phần: không gửi key (hoặc null) = giữ nguyên → ô số / ngày để trống thì không gửi
// (số / ngày đã có không xóa về trống được — chặn trước bằng blockClearedVehicleFields).
// note / ownerName là chuỗi tùy chọn: PUT gửi "" = xóa; POST để trống thì không gửi.
// vehicleType: không gửi = giữ loại cũ. lat/lng chỉ gửi khi có đủ cặp.
// JSON bỏ key undefined nên các ô trống tự không gửi. Chuỗi trống từ lúc mở form sửa (kể cả field bị ẩn): xem toEditVehicleBody
export const toVehicleBody = (v: VehicleFormValues, mode: "create" | "edit" = "edit"): VehicleUpsertBody => {
  const optionalText = (s?: string) => (mode === "edit" ? (s ?? "") : s || undefined);
  return {
    model: v.model,
    manufacturer: v.manufacturer,
    manufactureYear: v.manufactureYear,
    engineType: v.engineType,
    ...(v.vehicleType ? { vehicleType: v.vehicleType } : {}),
    capacity: v.capacity,
    occupancy: v.occupancy,
    platformHeight: v.platformHeight,
    workHeight: v.workHeight,
    liftingSpeed: v.liftingSpeed,
    travelingSpeed: v.travelingSpeed,
    note: optionalText(v.note),
    ownerName: optionalText(v.ownerName),
    purchaseDate: v.purchaseDate || undefined,
    purchasePrice: v.purchasePrice,
    ...(v.lat != null && v.lng != null ? { lat: v.lat, lng: v.lng } : {}),
  };
};

// Ô số / ngày mà BE không cho xóa về trống khi sửa xe (PUT gửi null hoặc bỏ key = giữ giá trị cũ)
const NON_CLEARABLE_FIELDS = [
  "capacity",
  "occupancy",
  "platformHeight",
  "workHeight",
  "liftingSpeed",
  "travelingSpeed",
  "purchaseDate",
  "purchasePrice",
] as const;

/**
 * Form sửa xe: ô đã có giá trị mà người dùng xóa trống → báo lỗi ngay tại ô, trả `true` để dừng submit.
 * Không chặn thì BE giữ giá trị cũ và FE báo "lưu thành công" sai.
 */
export const blockClearedVehicleFields = (
  vehicle: VehicleDetail,
  values: VehicleFormValues,
  form: VehicleFormApi,
  isHidden: IsFieldHidden = currentHidden,
): boolean => {
  const cleared = NON_CLEARABLE_FIELDS.filter((f) => {
    const hiddenKey = (VEHICLE_HIDDEN_FIELD_MAP as Partial<Record<string, HiddenFieldKey>>)[f];
    if (hiddenKey && isHidden(hiddenKey)) return false;
    const before: unknown = vehicle[f];
    const after: unknown = values[f];
    return before != null && before !== "" && (after == null || after === "");
  });
  cleared.forEach((f, i) =>
    form.setError(
      f,
      { message: "Không xóa trống được, chỉ sửa sang giá trị khác" },
      { shouldFocus: i === 0 },
    ),
  );
  return cleared.length > 0;
};

// BE lưu serial cắt khoảng trắng + IN HOA, kiểm tra trùng theo dạng đó
export const normalizeSerial = (s?: string | null) => (s ?? "").trim().toUpperCase();

/**
 * Body PUT sửa xe: như `toVehicleBody` + `serialNumber` chỉ khi đổi thật (so sau khi chuẩn hóa) — không đổi thì
 * không gửi, tránh BE kiểm tra trùng vô ích. Trùng xe khác → 400/409 SERIAL_NUMBER_ALREADY_EXISTS (field serialNumber)
 */
export const toEditVehicleBody = (v: VehicleFormValues, vehicle: VehicleDetail, initial: VehicleFormInput) => {
  const serial = normalizeSerial(v.serialNumber);
  return {
    ...omitUntouchedEmpty(toVehicleBody(v, "edit"), initial),
    ...(serial !== normalizeSerial(vehicle.serialNumber) ? { serialNumber: serial } : {}),
  };
};

export const toCreateVehicleBody = (v: VehicleFormValues): CreateVehicleBody => ({
  serialNumber: normalizeSerial(v.serialNumber),
  ...toVehicleBody(v, "create"),
  // Schema create đã bắt buộc 3 field này
  manufactureYear: v.manufactureYear!,
  engineType: v.engineType!,
  vehicleType: v.vehicleType!,
});

// Form sửa không hiện vị trí → lỗi các ô này phải ra toast (serial sửa được từ 26/11 → lỗi trùng hiện tại ô)
const HIDDEN_WHEN_EDIT = ["lat", "lng"];

// Map lỗi BE vào ô input, không map được thì toast
export const applyVehicleServerError = (
  err: unknown,
  form: VehicleFormApi,
  mode: "create" | "edit",
) =>
  applyApiErrors(
    err,
    form.setError,
    Object.keys(EMPTY_VEHICLE_FORM).filter((f) => mode === "create" || !HIDDEN_WHEN_EDIT.includes(f)),
  );

// ─── Geolocation ─────────────────────────────────────────────────────────────

export const getCurrentPosition = (): Promise<{ lat: number; lng: number }> =>
  new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Trình duyệt không hỗ trợ định vị"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        }),
      (e) =>
        reject(
          new Error(
            e.code === e.PERMISSION_DENIED
              ? "Bạn chưa cho phép truy cập vị trí"
              : "Không lấy được vị trí hiện tại",
          ),
        ),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  });
