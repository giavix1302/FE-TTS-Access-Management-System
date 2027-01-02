import { useQueryClient } from "@tanstack/react-query";
import { RecordSyncDialog } from "@/components/shared/RecordSyncDialog";
import { formatSyncNumber, makeSyncFormatter } from "@/utils/syncFormat";
import {
  getVehicleProfile,
  syncExtractInspection,
  syncExtractInsurance,
  syncExtractVehicle,
  updateVehicle,
  updateVehicleInspection,
  updateVehicleInsurance,
  upsertVehicleProfile,
} from "@/api/vehicles.api";
import { uploadDocument } from "@/api/documents.api";
import { getVehicleTypeLabel } from "@/constants/vehicleType";
import { usePermission } from "@/hooks/usePermission";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { PDF_ONLY_FILE_TYPES } from "@/utils/fileValidation";
import type { InspectionRecord, InsuranceRecord, VehicleDetail } from "@/types/vehicle.types";

// Thay file bảo hiểm / kiểm định / lý lịch xe → dialog đồng bộ (AI so file với dữ liệu, chọn thay đổi rồi PUT).
// Quyền so sánh: vehicles.update + extract.use (cha đã kiểm tra vehicles.update trước khi cho thay file).

const withUnit = (unit: string) => (v: string | number) => `${formatSyncNumber(v)} ${unit}`;

const ENGINE_LABELS: Record<string, string> = { Electric: "Điện", Fuel: "Xăng/Dầu" };
const RESULT_LABELS: Record<string, string> = { passed: "Đạt", failed: "Không đạt" };

const VEHICLE_FIELD_LABELS: Record<string, string> = {
  serialNumber: "Số chế tạo",
  model: "Mã hiệu xe",
  manufacturer: "Hãng sản xuất",
  vehicleType: "Loại xe",
  engineType: "Loại động cơ",
  manufactureYear: "Năm sản xuất",
  capacity: "Tải trọng",
  occupancy: "Số người",
  platformHeight: "Chiều cao sàn",
  workHeight: "Chiều cao làm việc",
  liftingSpeed: "Tốc độ nâng",
  travelingSpeed: "Tốc độ di chuyển",
};

const vehicleFormat = makeSyncFormatter({
  vehicleType: (v) => getVehicleTypeLabel(String(v)),
  engineType: (v) => ENGINE_LABELS[String(v)] ?? String(v),
  // Năm hiển thị nguyên (không có dấu chấm hàng nghìn)
  manufactureYear: "text",
  capacity: withUnit("kg"),
  occupancy: withUnit("người"),
  platformHeight: withUnit("m"),
  workHeight: withUnit("m"),
  liftingSpeed: withUnit("m/s"),
  travelingSpeed: withUnit("km/h"),
});

interface RecordProps<T> {
  vehicleId: string;
  record: T;
  file: File;
  onClose: () => void;
}

export function InsuranceSyncDialog({ vehicleId, record, file, onClose }: RecordProps<InsuranceRecord>) {
  const queryClient = useQueryClient();
  const { hasPermission } = usePermission();
  return (
    <RecordSyncDialog
      title="Thay thế file bảo hiểm"
      file={file}
      onClose={onClose}
      prepare={async (f) => {
        const doc = await uploadDocument({ file: f, doc_type: "insurance", is_temp: true });
        return { documentId: doc.id, fileName: doc.fileName, sasUrl: doc.sasUrl };
      }}
      compare={(documentId, signal) => syncExtractInsurance(vehicleId, record.id, documentId, signal)}
      update={(body) => updateVehicleInsurance(vehicleId, record.id, body)}
      onApplied={() => {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.vehicles.insurance(vehicleId) });
        // Đổi ngày hết hạn → BE tạo lại nhắc hết hạn (giống dialog sửa tay)
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard.all });
      }}
      canCompare={hasPermission("extract.use")}
      fieldLabels={{
        insuranceNumber: "Số bảo hiểm",
        provider: "Công ty BH",
        issueDate: "Ngày cấp",
        expiryDate: "Ngày hết hạn",
      }}
      formatValue={makeSyncFormatter({ issueDate: "date", expiryDate: "date" })}
      fileLabel="file bảo hiểm"
      hasCurrentFile={!!record.document}
    />
  );
}

export function InspectionSyncDialog({ vehicleId, record, file, onClose }: RecordProps<InspectionRecord>) {
  const queryClient = useQueryClient();
  const { hasPermission } = usePermission();
  return (
    <RecordSyncDialog
      title="Thay thế file kiểm định"
      file={file}
      onClose={onClose}
      prepare={async (f) => {
        const doc = await uploadDocument({ file: f, doc_type: "inspection", is_temp: true });
        return { documentId: doc.id, fileName: doc.fileName, sasUrl: doc.sasUrl };
      }}
      compare={(documentId, signal) => syncExtractInspection(vehicleId, record.id, documentId, signal)}
      update={(body) => updateVehicleInspection(vehicleId, record.id, body)}
      // File kiểm định có thông số xe đang trống → khối "Bổ sung thông tin xe", áp dụng = PUT /vehicles/{id}
      applyVehicleFill={(body) => updateVehicle(vehicleId, body)}
      onApplied={() => {
        // vehicles.all gồm cả kiểm định + chi tiết xe + danh sách (chiều cao làm việc) vừa được bổ sung
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.vehicles.all });
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard.all });
      }}
      canCompare={hasPermission("extract.use")}
      fieldLabels={{
        inspectionNumber: "Số kiểm định",
        inspectionDate: "Ngày kiểm định",
        expiryDate: "Ngày hết hạn",
        result: "Kết quả",
      }}
      formatValue={makeSyncFormatter({
        inspectionDate: "date",
        expiryDate: "date",
        result: (v) => RESULT_LABELS[String(v)] ?? String(v),
      })}
      fileLabel="file kiểm định"
      hasCurrentFile={!!record.document}
    />
  );
}

/**
 * Lý lịch xe khác các loại còn lại: route so sánh chỉ so với lý lịch ĐANG GẮN (không nhận file tạm), nên mở dialog là
 * thay file luôn (`PUT /vehicles/{id}/profile`) rồi mới so sánh. Đóng dialog = giữ file mới, thông tin xe giữ nguyên.
 * Chỉ mở khi có `extract.use` — thiếu quyền thì cha lưu thẳng file như cũ.
 */
export function VehicleProfileSyncDialog({
  vehicle,
  file,
  onClose,
}: {
  vehicle: VehicleDetail;
  file: File;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  return (
    <RecordSyncDialog
      title={`Lý lịch xe ${vehicle.serialNumber}`}
      file={file}
      onClose={onClose}
      fileCommitted
      // Lý lịch chỉ nhận PDF — chặn ngay ở ô chọn lại file (mobile), không để BE từ chối rồi đóng dialog
      acceptedTypes={PDF_ONLY_FILE_TYPES}
      prepare={async (f) => {
        await upsertVehicleProfile(vehicle.id, f);
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.vehicles.profile(vehicle.id) });
        // File đã lưu xong: lỗi khi lấy link xem trước không được báo "tải lên thất bại" + đóng dialog
        try {
          const profile = (await getVehicleProfile(vehicle.id)).data[0];
          return { fileName: profile?.fileName ?? f.name, sasUrl: profile?.sasUrl ?? "" };
        } catch {
          return { fileName: f.name, sasUrl: "" };
        }
      }}
      compare={(_documentId, signal) => syncExtractVehicle(vehicle.id, signal)}
      update={(body) => updateVehicle(vehicle.id, body)}
      onApplied={() => {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.vehicles.all });
        // Serial / model hiện trong dòng xe của HĐ
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all });
      }}
      canCompare
      fieldLabels={VEHICLE_FIELD_LABELS}
      formatValue={vehicleFormat}
      fileLabel="lý lịch xe"
      hasCurrentFile
    />
  );
}
