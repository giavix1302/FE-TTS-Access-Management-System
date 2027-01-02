import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Camera, ImagePlus, Loader2, LocateFixed, MapPin, RefreshCw, X } from "lucide-react";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { changeVehicleStatus, uploadMovementPhotos } from "@/api/vehicles.api";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { applyApiErrors, getApiError, getApiErrorMessage, isConcurrentUpdateError } from "@/utils/apiError";
import { todayInVietnam } from "@/utils/format";
import { validateUploadFile } from "@/utils/fileValidation";
import {
  TRANSPORT_PLATE_MESSAGE,
  isValidTransportPlate,
  normalizeTransportPlate,
} from "@/utils/transportPlate";
import { cn } from "@/lib/utils";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { isFrameworkContract } from "@/constants/contractType";
import { DatePicker } from "@/components/shared/DatePicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  MobileSheetBody,
  MobileSheetContent,
  MobileSheetDialog,
  MobileSheetFooter,
  MobileSheetHeader,
  MobileSheetTitle,
} from "@/components/shared/MobileSheet";
import { VEHICLE_STATUS_CONFIG, getVehicleStatusBadge } from "@/constants/vehicleStatus";
import { getContractStatusBadge } from "@/constants/contractStatus";
import { getCurrentPosition } from "@/pages/vehicles/components/vehicleForm.schema";
import type { ChangeVehicleStatusBody, VehicleDetail, VehicleStatus } from "@/types/vehicle.types";

// Đổi trạng thái xe. Lần xe đi làm (→ renting) / về bãi (renting → at_yard) có thêm minh chứng: biển số xe vận chuyển,
// tọa độ, tối đa 5 ảnh (BE không bắt buộc field nào). Ảnh upload ngay khi chọn qua POST /vehicles/{id}/movement-photos
// (quyền vehicles.status), Xác nhận gửi documentIds. Cha chỉ mount khi mở → đóng là mất hết state, không cần reset tay.

const MAX_PHOTOS = 5;
const PHOTO_TYPES: Record<string, string> = { "image/jpeg": "JPEG", "image/png": "PNG" };
const ADD_TILE_CLASS =
  "flex aspect-square flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border text-[length:var(--fs-xs)] text-text-secondary hover:bg-primary-light hover:text-primary cursor-pointer disabled:cursor-not-allowed";

type PhotoDraft = {
  key: string;
  file: File;
  previewUrl: string;
  status: "uploading" | "done" | "error";
  documentId?: string;
  error?: string;
};

type FieldErrors = Partial<Record<"returnDate" | "transportPlate" | "location" | "photos", string>>;

export function VehicleStatusDialog({
  vehicle,
  validNextStatuses,
  canViewContracts,
  onClose,
}: {
  vehicle: VehicleDetail;
  validNextStatuses: VehicleStatus[];
  canViewContracts: boolean;
  onClose: () => void;
}) {
  const vehicleId = vehicle.id;
  const queryClient = useQueryClient();
  const currentContract = vehicle.currentContract;
  const { label: statusLabel, className: statusClass } = getVehicleStatusBadge(vehicle.status);

  const [newStatus, setNewStatus] = useState<VehicleStatus | "">("");
  const [reason, setReason] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [transportPlate, setTransportPlate] = useState("");
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [photos, setPhotos] = useState<PhotoDraft[]>([]);
  const [errors, setErrors] = useState<FieldErrors>({});
  const photoInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  // Màn hình cảm ứng (điện thoại / máy tính bảng) → thêm ô "Chụp ảnh" mở thẳng camera
  const isTouchDevice = useMediaQuery("(pointer: coarse)");
  const photoSeq = useRef(0);
  // Mọi blob URL xem trước đã tạo → thu hồi khi đóng dialog
  const previewUrls = useRef(new Set<string>());

  useEffect(() => {
    const urls = previewUrls.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  // Xe về bãi → BE ghi ngày trả vào lần giao đang chưa trả; chỉ chuyển trạng thái này nhận returnDate
  const recordsReturnDate = vehicle.status === "renting" && newStatus === "at_yard";
  const recordsDeployDate = vehicle.status === "at_yard" && newStatus === "renting";
  // Cùng điều kiện với BE: → renting hoặc renting → at_yard. Lần chuyển khác gửi minh chứng → 400
  const isMovement = newStatus === "renting" || recordsReturnDate;

  const clearError = (field: keyof FieldErrors) => setErrors((prev) => ({ ...prev, [field]: undefined }));
  const updatePhoto = (key: string, patch: Partial<PhotoDraft>) =>
    setPhotos((prev) => prev.map((p) => (p.key === key ? { ...p, ...patch } : p)));

  // ── Ảnh minh chứng ──────────────────────────────────────────────────────────

  // Mỗi ảnh 1 request để ảnh lỗi không kéo theo ảnh khác. Ảnh đã bỏ khỏi form mà request vẫn về → updatePhoto không
  // tìm thấy key nên bỏ qua; ảnh tạm không gắn vào đâu BE tự xóa sau 3 giờ
  const uploadPhoto = (key: string, file: File) => {
    updatePhoto(key, { status: "uploading", error: undefined, documentId: undefined });
    uploadMovementPhotos(vehicleId, [file])
      .then((docs) => {
        const doc = docs[0];
        if (doc) updatePhoto(key, { status: "done", documentId: doc.id });
        else updatePhoto(key, { status: "error", error: "Không nhận được ảnh đã tải lên" });
      })
      .catch((err) => updatePhoto(key, { status: "error", error: getApiErrorMessage(err, "Không tải ảnh lên được") }));
  };

  // Dùng chung cho ô chọn ảnh và ô chụp ảnh; xóa value để chọn / chụp lại cùng file vẫn bắn onChange
  const handlePhotoSelect = (input: HTMLInputElement) => {
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (!files.length) return;
    clearError("photos");

    const slots = MAX_PHOTOS - photos.length;
    if (files.length > slots) toast.error(`Tối đa ${MAX_PHOTOS} ảnh, đã bỏ ${files.length - Math.max(slots, 0)} ảnh thừa`);

    const added: PhotoDraft[] = [];
    for (const file of files.slice(0, Math.max(slots, 0))) {
      const invalid = validateUploadFile(file, PHOTO_TYPES);
      if (invalid) {
        toast.error(`${file.name}: ${invalid}`);
        continue;
      }
      const previewUrl = URL.createObjectURL(file);
      previewUrls.current.add(previewUrl);
      added.push({ key: `photo-${++photoSeq.current}`, file, previewUrl, status: "uploading" });
    }
    if (!added.length) return;
    setPhotos((prev) => [...prev, ...added]);
    added.forEach((p) => uploadPhoto(p.key, p.file));
  };

  const removePhoto = (photo: PhotoDraft) => {
    URL.revokeObjectURL(photo.previewUrl);
    previewUrls.current.delete(photo.previewUrl);
    setPhotos((prev) => prev.filter((p) => p.key !== photo.key));
    clearError("photos");
  };

  // ── Vị trí ──────────────────────────────────────────────────────────────────

  const pickLocation = async () => {
    setLocating(true);
    clearError("location");
    try {
      setLocation(await getCurrentPosition());
    } catch (e) {
      setErrors((prev) => ({ ...prev, location: (e as Error).message }));
    } finally {
      setLocating(false);
    }
  };

  // ── Lưu ─────────────────────────────────────────────────────────────────────

  const statusMutation = useMutation({
    // photoKeys: thứ tự ảnh trong documentIds vừa gửi → map lỗi documentIds[i] về đúng ảnh
    mutationFn: ({ body }: { body: ChangeVehicleStatusBody; photoKeys: string[] }) =>
      changeVehicleStatus(vehicleId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.vehicles.detail(vehicleId) });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.vehicles.all });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.vehicles.statusLogs(vehicleId) });
      // Đổi → renting / renting → at_yard: BE tự ghi ngày xuất / trả xe trong HĐ
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all });
      toast.success("Đổi trạng thái thành công");
      onClose();
    },
    onError: (err: unknown, { photoKeys }) => {
      applyApiErrors(
        err,
        (name: string, { message }) => {
          const photoIndex = /^photo:(\d+)$/.exec(name);
          if (photoIndex) {
            // Ảnh quá 3 giờ đã bị BE xóa, hoặc không còn gắn được → người dùng bấm thử lại để tải lên bản mới
            const key = photoKeys[Number(photoIndex[1])];
            if (key) updatePhoto(key, { status: "error", documentId: undefined, error: message });
            return;
          }
          setErrors((prev) => ({ ...prev, [name]: message }));
        },
        (field) => {
          const photo = /^documentIds\[(\d+)\]$/.exec(field);
          if (photo) return `photo:${photo[1]}`;
          if (field === "returnDate" || field === "transportPlate") return field;
          if (field === "lat" || field === "lng") return "location";
          if (field === "documentIds") return "photos";
          return undefined;
        },
      );
      const { code } = getApiError(err);
      // Xe vừa được gán / đổi trạng thái → tải lại để dropdown đúng, lựa chọn cũ không còn hợp lệ
      if (code === "VEHICLE_ALREADY_IN_CONTRACT" || code === "INVALID_TRANSITION") {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.vehicles.detail(vehicleId) });
        onClose();
      }
      if (isConcurrentUpdateError(err)) onClose();
    },
  });

  const uploadingCount = photos.filter((p) => p.status === "uploading").length;
  const failedCount = photos.filter((p) => p.status === "error").length;
  const submitBlockedReason = !isMovement
    ? undefined
    : locating
      ? "Đang lấy vị trí, chờ một chút"
      : uploadingCount > 0
        ? "Đang tải ảnh lên, chờ một chút"
        : failedCount > 0
          ? "Còn ảnh chưa tải lên được. Thử lại hoặc bỏ ảnh đó"
          : undefined;

  const submit = () => {
    if (!newStatus) return;
    const body: ChangeVehicleStatusBody = {
      newStatus,
      reason: reason.trim() || undefined,
      ...(recordsReturnDate && returnDate ? { returnDate } : {}),
    };
    const sent = isMovement ? photos.filter((p) => p.status === "done" && p.documentId) : [];
    if (isMovement) {
      if (!isValidTransportPlate(transportPlate)) {
        setErrors((prev) => ({ ...prev, transportPlate: TRANSPORT_PLATE_MESSAGE }));
        return;
      }
      const plate = normalizeTransportPlate(transportPlate);
      if (plate) body.transportPlate = plate;
      if (location) Object.assign(body, location);
      if (sent.length) body.documentIds = sent.map((p) => p.documentId as string);
    }
    statusMutation.mutate({ body, photoKeys: sent.map((p) => p.key) });
  };

  const pending = statusMutation.isPending;

  return (
    // Đang lưu thì Esc / bấm nền không đóng
    <MobileSheetDialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <MobileSheetContent
        mobileVariant="sheet"
        className="sm:!flex sm:max-w-lg sm:!max-h-[90dvh] sm:flex-col sm:!overflow-hidden"
      >
        <MobileSheetHeader>
          <MobileSheetTitle>Đổi trạng thái</MobileSheetTitle>
        </MobileSheetHeader>
        <MobileSheetBody className="sm:min-h-0 sm:overflow-y-auto sm:pr-1">
          <div className="flex items-center gap-2">
            <span className="text-[length:var(--fs-base)] text-text-secondary">Hiện tại:</span>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[length:var(--fs-sm)] font-medium ${statusClass}`}
            >
              {statusLabel}
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-[length:var(--fs-base)] font-medium">
              Trạng thái mới <span className="text-error">*</span>
            </Label>
            <Select
              value={newStatus}
              onValueChange={(v) => {
                setNewStatus(v as VehicleStatus);
                clearError("returnDate");
              }}
            >
              <SelectTrigger className="border-border cursor-pointer">
                <SelectValue placeholder="Chọn trạng thái" />
              </SelectTrigger>
              <SelectContent>
                {validNextStatuses.map((s) => (
                  <SelectItem key={s} value={s}>
                    {VEHICLE_STATUS_CONFIG[s].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Đổi trạng thái có thể ghi ngày xuất/trả vào HĐ → cho người dùng đối chiếu trước khi xác nhận */}
          {currentContract ? (
            <div className="flex flex-col gap-1.5 rounded-md bg-primary-light px-3 py-2.5 text-[length:var(--fs-sm)]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-text-secondary">Hợp đồng:</span>
                <span className="font-medium text-text-primary break-all">
                  {currentContract.contractNumber || "Chưa có số HĐ"}
                </span>
                {currentContract.status !== "active" && (
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 font-medium ${getContractStatusBadge(currentContract.status).className}`}
                  >
                    {getContractStatusBadge(currentContract.status).label}
                  </span>
                )}
              </div>
              <p>
                <span className="text-text-secondary">
                  {currentContract.customerIsPartner ? "Cho đối tác thuê: " : "Khách hàng: "}
                </span>
                <span className="text-text-primary">{currentContract.customerName || "—"}</span>
              </p>
              {(currentContract.siteAddress || !isFrameworkContract(currentContract)) && (
                <p>
                  <span className="text-text-secondary">Công trường: </span>
                  <span className="text-text-primary">{currentContract.siteAddress || "—"}</span>
                </p>
              )}
              {recordsDeployDate && (
                <p className="font-medium text-text-primary">Xác nhận sẽ ghi ngày xuất bãi cho hợp đồng này.</p>
              )}
              {recordsReturnDate && (
                <p className="font-medium text-text-primary">Xác nhận sẽ ghi ngày trả xe cho hợp đồng này.</p>
              )}
            </div>
          ) : (
            // Thiếu contracts.view thì BE không trả currentContract → không kết luận được xe chưa gán
            recordsDeployDate &&
            canViewContracts && (
              <p className="rounded-md bg-warning-light px-3 py-2.5 text-[length:var(--fs-sm)] text-text-primary">
                Xe chưa được gán vào hợp đồng nào. Kiểm tra lại trước khi đổi sang Đang cho thuê.
              </p>
            )
          )}

          {recordsReturnDate && (
            <div className="flex flex-col gap-1.5">
              <Label className="text-[length:var(--fs-base)] font-medium">Ngày trả xe (tùy chọn)</Label>
              <DatePicker
                value={returnDate || undefined}
                onChange={(d) => {
                  setReturnDate(d);
                  clearError("returnDate");
                }}
                placeholder="Hôm nay"
                maxDate={todayInVietnam()}
              />
              {errors.returnDate && (
                <p className="text-[length:var(--fs-sm)] text-error">{errors.returnDate}</p>
              )}
              <p className="text-[length:var(--fs-sm)] text-text-secondary">
                Để trống = ghi ngày hôm nay. Cập nhật muộn thì chọn đúng ngày xe về, vì ngày trả đã ghi không sửa được.
                Chỉ đổi khi xe đã thực sự về bãi: xe hỏng còn ở công trường thì ghi sự cố Thay xe ở hợp đồng, xe về rồi
                mới đổi sang Trong bãi, sau đó sang Hỏng nếu cần.
              </p>
            </div>
          )}

          {isMovement && (
            <div className="flex flex-col gap-4 rounded-lg border border-border p-3">
              <div>
                <p className="text-[length:var(--fs-base)] font-medium text-text-primary">
                  Thông tin vận chuyển (tùy chọn)
                </p>
                <p className="text-[length:var(--fs-sm)] text-text-secondary">
                  Ghi vào lịch sử trạng thái làm minh chứng, sau khi lưu không sửa hay xóa được.
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="transport-plate" className="text-[length:var(--fs-base)] font-medium">
                  Biển số xe vận chuyển
                </Label>
                <Input
                  id="transport-plate"
                  value={transportPlate}
                  onChange={(e) => {
                    setTransportPlate(e.target.value);
                    clearError("transportPlate");
                  }}
                  placeholder="VD: 60C-819.96"
                  autoCapitalize="characters"
                  autoComplete="off"
                  maxLength={20}
                  className={cn("border-border uppercase", errors.transportPlate && "border-error")}
                />
                {errors.transportPlate && (
                  <p className="text-[length:var(--fs-sm)] text-error">{errors.transportPlate}</p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label className="text-[length:var(--fs-base)] font-medium">Vị trí</Label>
                {location ? (
                  <div className="flex items-center gap-2 rounded-md bg-bg-page px-3 py-2">
                    <MapPin className="h-4 w-4 shrink-0 text-primary" />
                    <a
                      href={`https://www.google.com/maps?q=${location.lat},${location.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-w-0 flex-1 truncate text-[length:var(--fs-sm)] font-medium text-primary hover:underline cursor-pointer"
                    >
                      {location.lat}, {location.lng}
                    </a>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 cursor-pointer"
                      onClick={pickLocation}
                      disabled={locating}
                    >
                      {locating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Lấy lại"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 cursor-pointer"
                      onClick={() => {
                        setLocation(null);
                        clearError("location");
                      }}
                    >
                      Bỏ
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    className="self-start border-border cursor-pointer"
                    onClick={pickLocation}
                    disabled={locating}
                  >
                    {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
                    Lấy vị trí hiện tại
                  </Button>
                )}
                {errors.location && <p className="text-[length:var(--fs-sm)] text-error">{errors.location}</p>}
                <p className="text-[length:var(--fs-sm)] text-text-secondary">
                  Vị trí này cũng thành vị trí hiện tại của xe, nên chỉ lấy khi đang ở cạnh xe.
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label className="text-[length:var(--fs-base)] font-medium">
                  Ảnh ({photos.length}/{MAX_PHOTOS})
                </Label>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {photos.map((photo, idx) => (
                    <AppTooltip key={photo.key} content={photo.status === "error" ? photo.error : undefined}>
                      <div
                        className={cn(
                          "relative aspect-square overflow-hidden rounded-md border bg-bg-page",
                          photo.status === "error" ? "border-error" : "border-border",
                        )}
                      >
                        <img
                          src={photo.previewUrl}
                          alt={`Ảnh ${idx + 1}`}
                          className={cn("h-full w-full object-cover", photo.status !== "done" && "opacity-40")}
                        />
                        {photo.status === "uploading" && (
                          <div className="absolute inset-0 flex items-center justify-center">
                            <Loader2 className="h-5 w-5 animate-spin text-primary" />
                          </div>
                        )}
                        {photo.status === "error" && (
                          <button
                            type="button"
                            onClick={() => uploadPhoto(photo.key, photo.file)}
                            disabled={pending}
                            aria-label="Tải lại ảnh"
                            className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 text-[length:var(--fs-xs)] font-medium text-error cursor-pointer"
                          >
                            <RefreshCw className="h-4 w-4" />
                            Thử lại
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => removePhoto(photo)}
                          disabled={pending}
                          aria-label="Bỏ ảnh"
                          className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-bg-card/90 text-text-secondary shadow-sm hover:bg-error hover:text-white cursor-pointer disabled:cursor-not-allowed"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </AppTooltip>
                  ))}
                  {photos.length < MAX_PHOTOS && isTouchDevice && (
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      disabled={pending}
                      className={ADD_TILE_CLASS}
                    >
                      <Camera className="h-5 w-5" />
                      Chụp ảnh
                    </button>
                  )}
                  {photos.length < MAX_PHOTOS && (
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      disabled={pending}
                      className={ADD_TILE_CLASS}
                    >
                      <ImagePlus className="h-5 w-5" />
                      {isTouchDevice ? "Chọn ảnh" : "Thêm ảnh"}
                    </button>
                  )}
                </div>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/jpeg,image/png"
                  multiple
                  className="hidden"
                  onChange={(e) => handlePhotoSelect(e.target)}
                />
                {/* capture = mở thẳng camera sau. Không có thì Android mới mở trình chọn ảnh hệ thống (không có nút
                    Camera) nên phải có ô riêng. Mỗi lần chụp 1 ảnh; máy tính bỏ qua capture nên chỉ hiện trên cảm ứng */}
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/jpeg,image/png"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => handlePhotoSelect(e.target)}
                />
                {errors.photos && <p className="text-[length:var(--fs-sm)] text-error">{errors.photos}</p>}
                {failedCount > 0 && (
                  <p className="text-[length:var(--fs-sm)] text-error">
                    {failedCount} ảnh chưa tải lên được. Bấm vào ảnh để thử lại hoặc bỏ ảnh đó.
                  </p>
                )}
                <p className="text-[length:var(--fs-sm)] text-text-secondary">JPEG, PNG, tối đa 20MB mỗi ảnh.</p>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <Label className="text-[length:var(--fs-base)] font-medium">Lý do (tùy chọn)</Label>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Nhập lý do đổi trạng thái..."
              className="border-border resize-none"
              rows={3}
            />
          </div>
        </MobileSheetBody>
        <MobileSheetFooter>
          <Button variant="outline" className="border-border cursor-pointer" onClick={onClose} disabled={pending}>
            Hủy
          </Button>
          <AppTooltip content={submitBlockedReason}>
            <Button
              className="bg-primary hover:bg-primary-dark text-white cursor-pointer"
              onClick={submit}
              disabled={!newStatus || pending || !!submitBlockedReason}
            >
              {pending ? "Đang lưu..." : "Xác nhận"}
            </Button>
          </AppTooltip>
        </MobileSheetFooter>
      </MobileSheetContent>
    </MobileSheetDialog>
  );
}
