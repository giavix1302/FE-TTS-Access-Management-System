import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { extractDocument, uploadDocument } from "@/api/documents.api";
import { usePermission } from "@/hooks/usePermission";
import { getApiError, getApiErrorMessage } from "@/utils/apiError";
import { getExtractErrorMessage } from "@/utils/extractError";
import { filterExtractWarnings } from "@/utils/extractWarnings";
import type { VehicleFormApi } from "@/pages/vehicles/components/vehicleForm.schema";
import type { VehicleAutofillFields } from "@/types/vehicle.types";

/** Đủ quyền upload file lý lịch tạm + cho AI đọc (xem `useVehicleFileImport`) */
export function useCanImportVehicleFile() {
  const { hasPermission } = usePermission();
  return (
    hasPermission("documents.upload") &&
    hasPermission("extract.use") &&
    hasPermission("vehicles.view") &&
    hasPermission("vehicles.update")
  );
}

/**
 * Luồng "chọn file lý lịch xe → AI điền form" của dialog Thêm xe:
 * chọn file → upload tạm (`vehicle_profile`, `is_temp`, để có `sasUrl` xem trước + có `documentId` cho AI)
 * → bấm "Tự điền bằng AI" → `POST /documents/{id}/extract` `docType: "vehicle"` → `setValue` các ô kỹ thuật.
 *
 * Không điền: người sở hữu, ngày mua, giá mua, vị trí, ghi chú. File gốc (`file`) được cha gửi lại qua
 * `PUT /vehicles/{id}/profile` sau khi tạo xe — lý lịch xe chỉ nhận PDF nên dialog chỉ cho chọn PDF.
 *
 * Quyền: upload `vehicle_profile` cần `documents.upload` + `vehicles.update`, extract cần `extract.use` + `vehicles.view`
 * → thiếu một trong bốn thì `canImport = false` (dialog bỏ qua bước chọn file, nhập tay như cũ).
 */
export function useVehicleFileImport(
  form: VehicleFormApi,
  options?: {
    /** Gọi sau khi AI đọc xong, kèm toàn bộ `fields` BE trả (vd. so serial trong file với xe đang sửa) */
    onExtracted?: (fields: VehicleAutofillFields) => void;
  },
) {
  const canImport = useCanImportVehicleFile();

  const [file, setFile] = useState<File | null>(null);
  const [uploadedDoc, setUploadedDoc] = useState<{ id: string; sasUrl: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  // Tăng mỗi lần chọn file / đóng dialog → bỏ kết quả upload, extract về muộn (tránh điền nhầm file cũ)
  const uploadSeq = useRef(0);
  // Đổi file / đóng dialog thì hủy lần đọc AI đang chạy để BE dừng đọc
  const extractAbort = useRef<AbortController | null>(null);

  const reset = useCallback(() => {
    uploadSeq.current++;
    extractAbort.current?.abort();
    setFile(null);
    setUploadedDoc(null);
    setUploading(false);
    setExtracting(false);
    setUnavailable(false);
    setWarnings([]);
  }, []);

  async function handleFileChange(f: File | null) {
    const seq = ++uploadSeq.current;
    extractAbort.current?.abort();
    setFile(f);
    setUploadedDoc(null);
    setWarnings([]);
    setUnavailable(false);
    setExtracting(false);
    if (!f) {
      setUploading(false);
      return;
    }
    setUploading(true);
    try {
      const doc = await uploadDocument({ file: f, doc_type: "vehicle_profile", is_temp: true });
      if (seq !== uploadSeq.current) return;
      setUploadedDoc({ id: doc.id, sasUrl: doc.sasUrl });
    } catch (err) {
      if (seq !== uploadSeq.current) return;
      toast.error(getApiErrorMessage(err, "Tải file lên thất bại, vui lòng thử lại"));
      setFile(null);
    } finally {
      if (seq === uploadSeq.current) setUploading(false);
    }
  }

  async function handleExtract() {
    if (!uploadedDoc || extracting) return;
    const seq = uploadSeq.current;
    const controller = new AbortController();
    extractAbort.current = controller;
    setExtracting(true);
    try {
      const response = await extractDocument<VehicleAutofillFields>(uploadedDoc.id, "vehicle", {
        signal: controller.signal,
      });
      if (seq !== uploadSeq.current) return;
      const f = response.data.fields;
      options?.onExtracted?.(f);
      // Chỉ ghi đè ô BE đọc được; ô còn lại giữ nguyên giá trị người dùng đã nhập
      const opts = { shouldValidate: true, shouldDirty: true } as const;
      if (f.serialNumber != null) form.setValue("serialNumber", f.serialNumber, opts);
      if (f.model != null) form.setValue("model", f.model, opts);
      if (f.manufacturer != null) form.setValue("manufacturer", f.manufacturer, opts);
      if (f.manufactureYear != null) form.setValue("manufactureYear", f.manufactureYear, opts);
      if (f.vehicleType != null) form.setValue("vehicleType", f.vehicleType, opts);
      if (f.engineType != null) form.setValue("engineType", f.engineType, opts);
      if (f.capacity != null) form.setValue("capacity", f.capacity, opts);
      if (f.occupancy != null) form.setValue("occupancy", f.occupancy, opts);
      if (f.platformHeight != null) form.setValue("platformHeight", f.platformHeight, opts);
      if (f.workHeight != null) form.setValue("workHeight", f.workHeight, opts);
      if (f.liftingSpeed != null) form.setValue("liftingSpeed", f.liftingSpeed, opts);
      if (f.travelingSpeed != null) form.setValue("travelingSpeed", f.travelingSpeed, opts);
      // Bỏ log đọc file theo trang ("Trang 3 dùng OCR vì…") — xem filterExtractWarnings
      setWarnings(filterExtractWarnings(response.data.extraction.warnings));
      toast.success("Đã điền thông tin xe từ file");
    } catch (err) {
      if (seq !== uploadSeq.current) return;
      if (getApiError(err).code === "EXTRACT_DISABLED") setUnavailable(true);
      toast.error(getExtractErrorMessage(err));
    } finally {
      if (seq === uploadSeq.current) setExtracting(false);
    }
  }

  return {
    canImport,
    file,
    uploadedDoc,
    uploading,
    extracting,
    unavailable,
    warnings,
    handleFileChange,
    handleExtract,
    reset,
  };
}
