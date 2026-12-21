import { useState, useRef } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import QRCode from "react-qr-code";
import { differenceInCalendarDays, parseISO } from "date-fns";
import { formatCurrency, formatDate, formatDateTime, shortId, toDateOnly, todayInVietnam } from "@/utils/format";
import {
  applyApiErrors,
  getApiError,
  getApiErrorMessage,
  isConcurrentUpdateError,
} from "@/utils/apiError";
import {
  Pencil,
  RefreshCw,
  Trash2,
  Plus,
  Truck,
  ArrowLeft,
  ArrowRight,
  Barcode,
  Star,
  FileText,
  History,
  Loader2,
  ImagePlus,
  ZoomIn,
  X,
  ChevronLeft,
  ChevronRight,
  MapPin,
  LocateFixed,
  Copy,
  ArrowUpToLine,
  CalendarDays,
  Factory,
  Building2,
  ChevronsUp,
  Fuel,
  Gauge,
  Layers,
  Users,
  Weight,
  Zap,
} from "lucide-react";
import {
  getVehicleById,
  updateVehicle,
  deleteVehicle,
  changeVehicleStatus,
  getVehicleStatusLogs,
  getVehicleInsurance,
  createVehicleInsurance,
  deleteVehicleInsurance,
  getVehicleInspection,
  createVehicleInspection,
  deleteVehicleInspection,
  getVehicleImages,
  setPrimaryImage,
  deleteDocument,
  uploadDocuments,
  getVehicleProfile,
  upsertVehicleProfile,
  deleteVehicleProfile,
  updateVehicleLocation,
  regenerateVehicleQrCode,
} from "@/api/vehicles.api";
import { getAuditLogs } from "@/api/audit-logs.api";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { PDF_ONLY_FILE_TYPES, validateUploadFile } from "@/utils/fileValidation";
import { cn } from "@/lib/utils";
import { usePermission } from "@/hooks/usePermission";
import { EmptyState } from "@/components/shared/EmptyState";
import { Badge } from "@/components/ui/badge";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import { DatePicker } from "@/components/shared/DatePicker";
import { MobileTwoColDialog } from "@/components/shared/MobileTwoColDialog";
import { FileCard } from "@/components/shared/FileCard";
import { DocumentExtractButton } from "@/components/shared/DocumentExtractButton";
import { uploadDocument } from "@/api/documents.api";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { InfoField, InfoSectionTitle } from "@/components/shared/InfoField";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  MobileSheetDialog,
  MobileSheetContent,
  MobileSheetHeader,
  MobileSheetTitle,
  MobileSheetBody,
  MobileSheetFooter,
  MobileSheetFullscreenHeader,
} from "@/components/shared/MobileSheet";
import {
  VEHICLE_STATUS_CONFIG,
  getVehicleStatusBadge,
} from "@/constants/vehicleStatus";
import { getContractStatusBadge } from "@/constants/contractStatus";
import { HIDDEN_FIELDS } from "@/constants/hiddenFields";
import type {
  InspectionRecord,
  InsuranceRecord,
  VehicleStatus,
  VehicleStatusLogsResponse,
} from "@/types/vehicle.types";
import { VehicleFormFields } from "@/pages/vehicles/components/VehicleForm";
import {
  insuranceSchema,
  inspectionSchema,
  type InsuranceForm,
  type InsuranceAutofillFields,
  type InspectionForm,
  type InspectionAutofillFields,
} from "@/pages/vehicles/components/vehicleRecord.schema";
import {
  InspectionEditDialog,
  InsuranceEditDialog,
} from "@/pages/vehicles/components/VehicleRecordEditDialogs";
import {
  InspectionSyncDialog,
  InsuranceSyncDialog,
  VehicleProfileSyncDialog,
} from "@/pages/vehicles/components/VehicleSyncDialogs";
import { VehicleTypeChip } from "@/pages/vehicles/components/VehicleTypeChip";
import {
  applyVehicleServerError,
  getCurrentPosition,
  makeVehicleSchema,
  toEditVehicleBody,
  blockClearedVehicleFields,
  vehicleToFormValues,
  type VehicleFormInput,
  type VehicleFormValues,
} from "@/pages/vehicles/components/vehicleForm.schema";

// ─── Helpers ─────────────────────────────────────────────────────────────────

// expiryDate là DateOnly (yyyy-MM-dd) → parseISO ra 00:00 giờ local, so theo ngày lịch
function getExpiryBadge(expiryDate: string) {
  const days = differenceInCalendarDays(parseISO(expiryDate), new Date());
  if (days < 0)
    return { label: "Đã hết hạn", className: "bg-error-light text-error" };
  if (days <= 7)
    return {
      label: `Còn ${days} ngày`,
      className: "bg-error-light text-error",
    };
  if (days <= 30)
    return {
      label: `Còn ${days} ngày`,
      className: "bg-warning-light text-warning",
    };
  return {
    label: `Còn ${days} ngày`,
    className: "bg-success-light text-success",
  };
}

// docs-04112026.md §1 — đổi sai luồng BE trả 400 INVALID_TRANSITION
const VALID_TRANSITIONS: Record<VehicleStatus, VehicleStatus[]> = {
  at_yard: ["renting", "maintenance", "broken", "sold"],
  renting: ["at_yard"],
  maintenance: ["at_yard"],
  broken: ["at_yard", "maintenance"],
  sold: [],
};

// Đích cần thêm quyền vehicles.status_all (thiếu → 403)
const STATUS_ALL_TARGETS: VehicleStatus[] = ["maintenance", "sold"];

const DOT_COLOR: Record<VehicleStatus, string> = {
  at_yard: "ring-success bg-success",
  renting: "ring-primary bg-primary",
  maintenance: "ring-warning bg-warning",
  broken: "ring-error bg-error",
  sold: "ring-text-secondary bg-text-secondary",
};

// ─── Zod schemas ─────────────────────────────────────────────────────────────

const editVehicleSchema = makeVehicleSchema("edit");

// ─── Ô thông số kỹ thuật ─────────────────────────────────────────────────────
// Giá trị đậm + đơn vị nhỏ (nếu có), icon theo loại thông số. Dùng cho cả số (tải trọng…) lẫn chữ (hãng, động cơ).
// `highlight` = thông số chính của xe nâng người (chiều cao làm việc). Không có giá trị → "—" (BE bỏ key khi null)
function SpecTile({
  icon: Icon,
  label,
  value,
  unit,
  highlight,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value?: number | string | null;
  unit?: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-lg border px-3 py-2.5",
        highlight ? "border-primary/30 bg-primary-light/60" : "border-border bg-bg-page/60",
      )}
    >
      <div
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-md",
          highlight ? "bg-primary text-white" : "bg-bg-card text-text-secondary",
        )}
      >
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-text-secondary">{label}</p>
        {value != null && value !== "" ? (
          <p
            className={cn(
              "break-words font-semibold tabular-nums leading-tight",
              highlight ? "text-[length:var(--fs-title)] text-primary" : "text-[length:var(--fs-nav)] text-text-primary",
            )}
          >
            {value}
            {unit && <span className="ml-1 text-xs font-normal text-text-secondary">{unit}</span>}
          </p>
        ) : (
          <p className="text-[length:var(--fs-nav)] font-semibold text-text-secondary">—</p>
        )}
      </div>
    </div>
  );
}

function StatusHistoryCard({
  isLoading,
  response,
  page,
  onPrevious,
  onNext,
}: {
  isLoading: boolean;
  response?: VehicleStatusLogsResponse;
  page: number;
  onPrevious: () => void;
  onNext: () => void;
}) {
  return (
    <div className="h-full overflow-hidden rounded-lg border border-border bg-bg-card">
      <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3">
        <span className="font-medium text-text-primary">Lịch sử trạng thái</span>
      </div>
      <div className="p-5">
      {isLoading ? (
        <div className="flex flex-col gap-2">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14 w-full rounded-lg" />
          ))}
        </div>
      ) : !response?.data?.length ? (
        <div className="flex flex-col items-center justify-center py-8 gap-2 rounded-lg bg-bg-page border border-dashed border-border">
          <History className="h-8 w-8 text-text-secondary" />
          <p className="text-[length:var(--fs-base)] text-text-secondary">
            Chưa có lịch sử thay đổi
          </p>
        </div>
      ) : (
        <div className="relative">
          <div className="absolute left-[9px] top-2 bottom-2 w-px bg-border" />

          <div className="flex flex-col gap-0">
            {response.data.map((log, idx) => {
              const newCfg = VEHICLE_STATUS_CONFIG[log.toStatus];
              const oldCfg = VEHICLE_STATUS_CONFIG[log.fromStatus];
              const dotColor = DOT_COLOR[log.toStatus];
              return (
                <div
                  key={log.id}
                  className={`relative flex gap-3 ${idx !== response.data.length - 1 ? "pb-3" : ""}`}
                >
                  <div
                    className={`relative z-10 mt-1 h-4.5 w-4.5 rounded-full ring-2 ring-offset-2 shrink-0 ${dotColor}`}
                    style={{ width: "18px", height: "18px", marginTop: "2px" }}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${oldCfg?.className ?? "bg-bg-page text-text-secondary"}`}
                      >
                        {oldCfg?.label ?? log.fromStatus}
                      </span>
                      <ArrowRight size={14} className="shrink-0 text-text-secondary" aria-label="chuyển sang" />
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${newCfg?.className ?? "bg-bg-page text-text-secondary"}`}
                      >
                        {newCfg?.label ?? log.toStatus}
                      </span>
                    </div>
                    {log.reason && (
                      <p className="text-[length:var(--fs-sm)] text-text-primary">{log.reason}</p>
                    )}
                    <p className="text-[length:var(--fs-sm)] text-text-secondary mt-0.5">
                      {formatDateTime(log.changedAt)}
                      {log.changedByName ? ` · ${log.changedByName}` : ""}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {response.meta.totalPages > 1 && (
            <div className="flex items-center justify-between mt-3 pt-3 border-t border-border">
              <p className="text-[length:var(--fs-sm)] text-text-secondary">
                Trang {response.meta.page} / {response.meta.totalPages}
              </p>
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  className="border-border h-8 px-3"
                  disabled={page <= 1}
                  onClick={onPrevious}
                >
                  Trước
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="border-border h-8 px-3"
                  disabled={page >= response.meta.totalPages}
                  onClick={onNext}
                >
                  Tiếp
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
      </div>
    </div>
  );
}

// ─── RecordFileCard (bảo hiểm / kiểm định) ────────────────────────────────────
// Thay file → cha mở dialog đồng bộ (InsuranceSyncDialog / InspectionSyncDialog): upload tạm, AI so với bản ghi,
// áp dụng bằng PUT kèm documentId (giữ nguyên bản ghi, không tạo bản mới).

function RecordFileCard({
  document,
  onReplace,
}: {
  document: InsuranceRecord["document"];
  onReplace?: (file: File) => void;
}) {
  if (!document)
    return (
      <span className="text-xs text-text-disabled">Chưa có file đính kèm</span>
    );
  return (
    <FileCard
      fileName={document.fileName}
      url={document.sasUrl}
      documentId={document.id}
      onReplace={onReplace}
    />
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function VehicleDetailPage() {
  const { id } = useParams<{ id: string }>();
  const vehicleId = id ?? "";
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = usePermission();

  // Spec §6
  const canUpdate = hasPermission("vehicles.update");
  const canDelete = hasPermission("vehicles.delete");
  const canChangeStatus = hasPermission("vehicles.status");
  const canStatusAll = hasPermission("vehicles.status_all");
  const canUploadFile = canUpdate && hasPermission("documents.upload");
  const canDeleteFile = canUpdate && hasPermission("documents.delete");
  const canViewAudit = hasPermission("audit.view");
  const canViewContracts = hasPermission("contracts.view");

  const [activeTab, setActiveTab] = useState("info");

  // Edit modal
  const [editOpen, setEditOpen] = useState(false);
  // Status modal
  const [statusOpen, setStatusOpen] = useState(false);
  const [newStatus, setNewStatus] = useState<VehicleStatus | "">("");
  const [statusReason, setStatusReason] = useState("");
  const [statusReturnDate, setStatusReturnDate] = useState("");
  const [statusReturnDateError, setStatusReturnDateError] = useState("");
  // Mọi đường đóng dialog (Hủy, bấm nền, Esc, thành công, lỗi) đều xóa sạch: ngày trả đã ghi vào HĐ thì không sửa được nữa
  const closeStatusDialog = () => {
    setStatusOpen(false);
    setNewStatus("");
    setStatusReason("");
    setStatusReturnDate("");
    setStatusReturnDateError("");
  };
  // Delete confirm
  const [deleteOpen, setDeleteOpen] = useState(false);
  // QR
  const [regenQrOpen, setRegenQrOpen] = useState(false);
  // Images (shown in the technical information tab)
  const [imgModalOpen, setImgModalOpen] = useState(false);
  const [imgFiles, setImgFiles] = useState<File[]>([]);
  const [imgUploading, setImgUploading] = useState(false);
  const [deleteImgId, setDeleteImgId] = useState<string | null>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);
  // Lightbox
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  // Profile (shown in the technical information tab)
  const [profileUploading, setProfileUploading] = useState(false);
  // PDF vừa chọn để làm lý lịch → dialog đồng bộ (lưu file ngay rồi AI so với thông tin xe)
  const [pendingProfileFile, setPendingProfileFile] = useState<File | null>(null);
  const canSyncProfile = canUpdate && hasPermission("extract.use");
  const [deleteProfileOpen, setDeleteProfileOpen] = useState(false);
  const profileInputRef = useRef<HTMLInputElement>(null);
  // Status logs (shown in the technical information tab)
  const [statusLogsPage, setStatusLogsPage] = useState(1);

  // Insurance modal
  const [insOpen, setInsOpen] = useState(false);
  const [insFile, setInsFile] = useState<File | null>(null);
  const [insUploadedDoc, setInsUploadedDoc] = useState<{ id: string; fileName: string; sasUrl: string } | null>(null);
  const [insUploading, setInsUploading] = useState(false);
  const [insExtracting, setInsExtracting] = useState(false);
  const [deleteInsId, setDeleteInsId] = useState<string | null>(null);
  // Thay file bảo hiểm → dialog đồng bộ (upload tạm + AI so sánh, PUT bản ghi kèm documentId)
  const [insSync, setInsSync] = useState<{ record: InsuranceRecord; file: File } | null>(null);
  // Sửa tay thông tin bảo hiểm (PUT, không đổi file)
  const [editIns, setEditIns] = useState<InsuranceRecord | null>(null);
  // Inspection modal
  const [inspecOpen, setInspecOpen] = useState(false);
  const [inspecFile, setInspecFile] = useState<File | null>(null);
  const [inspecUploadedDoc, setInspecUploadedDoc] = useState<{ id: string; fileName: string; sasUrl: string } | null>(null);
  const [inspecUploading, setInspecUploading] = useState(false);
  const [inspecExtracting, setInspecExtracting] = useState(false);
  const [deleteInspecId, setDeleteInspecId] = useState<string | null>(null);
  // Thay file kiểm định → dialog đồng bộ
  const [inspecSync, setInspecSync] = useState<{ record: InspectionRecord; file: File } | null>(null);
  const [editInspec, setEditInspec] = useState<InspectionRecord | null>(null);

  // ── Queries ──────────────────────────────────────────────────────────────

  const vehicleQuery = useQuery({
    queryKey: QUERY_KEYS.vehicles.detail(vehicleId),
    queryFn: () => getVehicleById(vehicleId).then((r) => r.data),
    enabled: !!vehicleId,
  });

  const insuranceQuery = useQuery({
    queryKey: QUERY_KEYS.vehicles.insurance(vehicleId),
    queryFn: () => getVehicleInsurance(vehicleId).then((r) => r.data),
    enabled: activeTab === "insurance",
  });

  const inspectionQuery = useQuery({
    queryKey: QUERY_KEYS.vehicles.inspection(vehicleId),
    queryFn: () => getVehicleInspection(vehicleId).then((r) => r.data),
    enabled: activeTab === "inspection",
  });

  const imagesQuery = useQuery({
    queryKey: QUERY_KEYS.vehicles.images(vehicleId),
    queryFn: () => getVehicleImages(vehicleId).then((r) => r.data),
    enabled: activeTab === "info",
  });

  const profileQuery = useQuery({
    queryKey: QUERY_KEYS.vehicles.profile(vehicleId),
    queryFn: () => getVehicleProfile(vehicleId).then((r) => r.data),
    enabled: activeTab === "info",
  });

  const statusLogsQuery = useQuery({
    queryKey: [...QUERY_KEYS.vehicles.statusLogs(vehicleId), statusLogsPage],
    queryFn: () =>
      getVehicleStatusLogs(vehicleId, { page: statusLogsPage, page_size: 20 }),
    enabled: activeTab === "info",
  });

  const lastVehicleUpdateQuery = useQuery({
    queryKey: [
      ...QUERY_KEYS.auditLogs.all,
      { entityType: "vehicles", entityId: String(vehicleId), page: 1, pageSize: 1 },
    ],
    queryFn: () =>
      getAuditLogs({
        entityType: "vehicles",
        entityId: String(vehicleId),
        page: 1,
        page_size: 1,
      }),
    enabled: activeTab === "info" && canViewAudit,
  });

  const vehicle = vehicleQuery.data;

  // ── Edit mutation ────────────────────────────────────────────────────────

  const editForm = useForm<VehicleFormInput, unknown, VehicleFormValues>({
    resolver: zodResolver(editVehicleSchema),
  });

  // Giá trị điền vào form lúc mở — `vehicle` có thể được tải lại trong khi form đang mở
  const editInitialRef = useRef<VehicleFormInput | null>(null);

  const editMutation = useMutation({
    // Không gửi lat/lng → BE giữ vị trí cũ; serial chỉ gửi khi đổi
    mutationFn: (values: VehicleFormValues) =>
      updateVehicle(vehicleId, toEditVehicleBody(values, vehicle!, editInitialRef.current!)),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.vehicles.detail(vehicleId),
      });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.vehicles.all });
      // Serial / model hiện ở dòng xe của HĐ
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all });
      toast.success("Cập nhật xe thành công");
      setEditOpen(false);
    },
    onError: (err: unknown) => {
      applyVehicleServerError(err, editForm, "edit");
      if (isConcurrentUpdateError(err)) setEditOpen(false);
    },
  });

  const openEdit = () => {
    if (!vehicle) return;
    editInitialRef.current = vehicleToFormValues(vehicle);
    editForm.reset(editInitialRef.current);
    setEditOpen(true);
  };

  const submitEdit = editForm.handleSubmit((values) => {
    // BE giữ giá trị cũ khi ô số / ngày trống → báo rõ thay vì lưu "thành công" mà giá trị vẫn còn
    if (vehicle && blockClearedVehicleFields(vehicle, values, editForm)) return;
    editMutation.mutate(values);
  });

  // ── Status mutation ──────────────────────────────────────────────────────

  // Xe về bãi → BE ghi ngày trả vào lần giao đang chưa trả; chỉ chuyển trạng thái này nhận returnDate
  const recordsReturnDate = vehicle?.status === "renting" && newStatus === "at_yard";
  const recordsDeployDate = vehicle?.status === "at_yard" && newStatus === "renting";

  const statusMutation = useMutation({
    mutationFn: () =>
      changeVehicleStatus(vehicleId, {
        newStatus: newStatus as VehicleStatus,
        reason: statusReason.trim() || undefined,
        ...(recordsReturnDate && statusReturnDate ? { returnDate: statusReturnDate } : {}),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.vehicles.detail(vehicleId),
      });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.vehicles.all });
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.vehicles.statusLogs(vehicleId),
      });
      // Đổi → renting / renting → at_yard: BE tự ghi ngày xuất / trả xe trong HĐ
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all });
      toast.success("Đổi trạng thái thành công");
      closeStatusDialog();
    },
    onError: (err: unknown) => {
      applyApiErrors(err, (_name: string, { message }) => setStatusReturnDateError(message), ["returnDate"]);
      const { code } = getApiError(err);
      // Xe vừa được gán / đổi trạng thái → tải lại để dropdown đúng, lựa chọn cũ không còn hợp lệ
      if (code === "VEHICLE_ALREADY_IN_CONTRACT" || code === "INVALID_TRANSITION") {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.vehicles.detail(vehicleId) });
        closeStatusDialog();
      }
      if (isConcurrentUpdateError(err)) closeStatusDialog();
    },
  });

  // ── Location + QR mutations ───────────────────────────────────────────────

  const [locating, setLocating] = useState(false);

  const locationMutation = useMutation({
    mutationFn: (pos: { lat: number; lng: number }) => updateVehicleLocation(vehicleId, pos),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.vehicles.detail(vehicleId),
      });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.vehicles.all });
      toast.success("Đã cập nhật vị trí xe");
    },
    onError: (err: unknown) => toast.error(getApiErrorMessage(err)),
  });

  const updateLocationFromDevice = async () => {
    setLocating(true);
    try {
      locationMutation.mutate(await getCurrentPosition());
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLocating(false);
    }
  };

  const regenQrMutation = useMutation({
    mutationFn: () => regenerateVehicleQrCode(vehicleId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.vehicles.detail(vehicleId),
      });
      toast.success("Đã sinh mã QR mới — nhớ in lại tem");
      setRegenQrOpen(false);
    },
    onError: (err: unknown) => toast.error(getApiErrorMessage(err)),
  });

  const copyQrLink = async (code: string) => {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/vehicles/qr/${encodeURIComponent(code)}`,
      );
      toast.success("Đã sao chép link QR");
    } catch {
      toast.error("Không sao chép được");
    }
  };

  // ── Delete mutation ──────────────────────────────────────────────────────

  const deleteMutation = useMutation({
    mutationFn: () => deleteVehicle(vehicleId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.vehicles.all });
      toast.success("Đã xóa xe");
      navigate("/vehicles");
    },
    onError: (err: unknown) => {
      toast.error(getApiErrorMessage(err));
      const { code } = getApiError(err);
      if (code === "VEHICLE_ALREADY_IN_CONTRACT" || code === "VEHICLE_STILL_RENTING") {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.vehicles.detail(vehicleId) });
        setDeleteOpen(false);
      }
    },
  });

  // ── Insurance mutations ──────────────────────────────────────────────────

  const insForm = useForm<InsuranceForm>({
    resolver: zodResolver(insuranceSchema),
  });

  const uploadInsFile = async (file: File) => {
    setInsUploading(true);
    try {
      const doc = await uploadDocument({ file, doc_type: "insurance", is_temp: true });
      setInsUploadedDoc({ id: doc.id, fileName: doc.fileName, sasUrl: doc.sasUrl });
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Upload file thất bại"));
      setInsFile(null);
    } finally {
      setInsUploading(false);
    }
  };

  // Mọi đường đóng modal (Hủy, bấm nền, Esc, thành công) đều reset sạch
  const closeInsDialog = () => {
    setInsOpen(false);
    insForm.reset();
    setInsFile(null);
    setInsUploadedDoc(null);
  };

  const addInsMutation = useMutation({
    mutationFn: (body: InsuranceForm) =>
      createVehicleInsurance(vehicleId, {
        insuranceNumber: body.insuranceNumber || undefined,
        provider: body.provider || undefined,
        issueDate: body.issueDate || undefined,
        expiryDate: body.expiryDate,
        documentId: insUploadedDoc?.id ?? undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.vehicles.insurance(vehicleId),
      });
      toast.success("Thêm bảo hiểm thành công");
      closeInsDialog();
    },
    onError: (err: unknown) => {
      applyApiErrors(err, insForm.setError, ["insuranceNumber", "provider", "expiryDate"]);
    },
  });

  const deleteInsMutation = useMutation({
    mutationFn: (insId: string) => deleteVehicleInsurance(vehicleId, insId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.vehicles.insurance(vehicleId),
      });
      toast.success("Đã xóa bảo hiểm");
      setDeleteInsId(null);
    },
    onError: (err: unknown) => {
      toast.error(getApiErrorMessage(err, "Xóa bảo hiểm thất bại"));
    },
  });

  // ── Inspection mutations ─────────────────────────────────────────────────

  const inspecForm = useForm<InspectionForm>({
    resolver: zodResolver(inspectionSchema),
  });

  const uploadInspecFile = async (file: File) => {
    setInspecUploading(true);
    try {
      const doc = await uploadDocument({ file, doc_type: "inspection", is_temp: true });
      setInspecUploadedDoc({ id: doc.id, fileName: doc.fileName, sasUrl: doc.sasUrl });
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Upload file thất bại"));
      setInspecFile(null);
    } finally {
      setInspecUploading(false);
    }
  };

  const closeInspecDialog = () => {
    setInspecOpen(false);
    inspecForm.reset();
    setInspecFile(null);
    setInspecUploadedDoc(null);
  };

  const addInspecMutation = useMutation({
    mutationFn: (body: InspectionForm) =>
      createVehicleInspection(vehicleId, {
        inspectionNumber: body.inspectionNumber || undefined,
        inspectionDate: body.inspectionDate || undefined,
        expiryDate: body.expiryDate,
        result: body.result,
        documentId: inspecUploadedDoc?.id ?? undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.vehicles.inspection(vehicleId),
      });
      toast.success("Thêm kiểm định thành công");
      closeInspecDialog();
    },
    onError: (err: unknown) => {
      applyApiErrors(err, inspecForm.setError, ["inspectionNumber", "expiryDate"]);
    },
  });

  const deleteInspecMutation = useMutation({
    mutationFn: (inspecId: string) =>
      deleteVehicleInspection(vehicleId, inspecId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.vehicles.inspection(vehicleId),
      });
      toast.success("Đã xóa kiểm định");
      setDeleteInspecId(null);
    },
    onError: (err: unknown) => {
      toast.error(getApiErrorMessage(err, "Xóa kiểm định thất bại"));
    },
  });

  // ── Tab 4: Images mutations ──────────────────────────────────────────────

  const uploadImagesMutation = useMutation({
    mutationFn: async (files: File[]) => {
      setImgUploading(true);
      const fd = new FormData();
      files.forEach((f) => fd.append("files[]", f));
      fd.append("doc_type", "vehicle_image");
      fd.append("vehicle_id", String(vehicleId));
      return uploadDocuments(fd);
    },
    onSuccess: (_, files) => {
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.vehicles.images(vehicleId),
      });
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.vehicles.detail(vehicleId),
      });
      toast.success(`Đã thêm ${files.length} ảnh`);
      setImgModalOpen(false);
      setImgFiles([]);
    },
    onError: (err: unknown) => {
      toast.error(getApiErrorMessage(err, "Tải ảnh lên thất bại"));
    },
    onSettled: () => setImgUploading(false),
  });

  const setPrimaryMutation = useMutation({
    mutationFn: (docId: string) => setPrimaryImage(vehicleId, docId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.vehicles.images(vehicleId),
      });
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.vehicles.detail(vehicleId),
      });
      toast.success("Đã đặt ảnh đại diện");
    },
    onError: (err: unknown) => {
      toast.error(getApiErrorMessage(err, "Đặt ảnh chính thất bại"));
    },
  });

  const deleteImageMutation = useMutation({
    mutationFn: (docId: string) => deleteDocument(docId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.vehicles.images(vehicleId),
      });
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.vehicles.detail(vehicleId),
      });
      toast.success("Đã xóa ảnh");
      setDeleteImgId(null);
    },
    // Lỗi → ảnh vẫn còn trên màn hình (DB giữ nguyên); 409 thì dữ liệu đang tải lại nên đóng xác nhận
    onError: (err: unknown) => {
      toast.error(getApiErrorMessage(err));
      if (isConcurrentUpdateError(err)) setDeleteImgId(null);
    },
  });

  // ── Tab 4: Profile mutations ─────────────────────────────────────────────

  const uploadProfile = async (file: File) => {
    setProfileUploading(true);
    try {
      await upsertVehicleProfile(vehicleId, file);
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.vehicles.profile(vehicleId),
      });
      toast.success("Đã cập nhật lý lịch xe");
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, "Lưu lý lịch xe thất bại"));
    } finally {
      setProfileUploading(false);
    }
  };

  // Có quyền AI → dialog đồng bộ (lưu file trước, rồi so sánh với thông tin xe); thiếu quyền → lưu thẳng file
  const pickProfileFile = (file: File) => {
    // Lý lịch chỉ nhận PDF ≤ 20MB — chặn trước khi lưu file (dialog đồng bộ lưu file ngay khi mở)
    const error = validateUploadFile(file, PDF_ONLY_FILE_TYPES);
    if (error) {
      toast.error(error);
      return;
    }
    if (canSyncProfile) setPendingProfileFile(file);
    else void uploadProfile(file);
  };

  const deleteProfileMutation = useMutation({
    mutationFn: () => deleteVehicleProfile(vehicleId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.vehicles.profile(vehicleId),
      });
      toast.success("Đã xóa lý lịch xe");
      setDeleteProfileOpen(false);
    },
    onError: (err: unknown) => {
      toast.error(getApiErrorMessage(err, "Xóa lý lịch xe thất bại"));
    },
  });

  // ── Loading / Error ───────────────────────────────────────────────────────

  if (vehicleQuery.isLoading) {
    return (
      <div className="flex flex-col gap-[var(--sp-section)]">
        <Skeleton className="h-8 w-48 rounded" />
        <Skeleton className="h-40 w-full rounded-lg" />
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
    );
  }

  if (!vehicle) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3">
        <Truck className="h-12 w-12 text-text-secondary" />
        <p className="text-[length:var(--fs-title)] text-text-secondary">
          {getApiError(vehicleQuery.error).code === "VEHICLE_NOT_FOUND" || !vehicleQuery.error
            ? "Xe không tồn tại hoặc đã bị xóa"
            : getApiErrorMessage(vehicleQuery.error, "Không tải được thông tin xe")}
        </p>
        <Button variant="outline" onClick={() => navigate("/vehicles")}>
          <ArrowLeft className="h-4 w-4 mr-1" /> Quay lại
        </Button>
      </div>
    );
  }

  const { label: statusLabel, className: statusClass } = getVehicleStatusBadge(
    vehicle.status,
  );
  const currentContract = vehicle.currentContract;
  // Xe at_yard còn lần giao chưa trả chỉ được renting. Thiếu quyền contracts.view thì không có
  // currentContract nên không lọc được ở đây, BE trả 409 VEHICLE_ALREADY_IN_CONTRACT
  const validNextStatuses = (VALID_TRANSITIONS[vehicle.status] ?? []).filter(
    (s) =>
      (canStatusAll || !STATUS_ALL_TARGETS.includes(s)) &&
      (vehicle.status !== "at_yard" || !currentContract || s === "renting"),
  );
  // Có quyền đổi trạng thái nhưng không còn đích nào (xe đã bán…) → nút mờ + lý do, không ẩn
  const statusBlockedReason =
    validNextStatuses.length > 0
      ? undefined
      : vehicle.status === "sold"
        ? "Xe đã bán, không đổi trạng thái được"
        : "Không có trạng thái nào chuyển được từ trạng thái hiện tại";
  const hasLocation = vehicle.lat != null && vehicle.lng != null;
  const qrUrl = `${window.location.origin}/vehicles/qr/${encodeURIComponent(vehicle.qrCode)}`;
  const lastVehicleUpdate = lastVehicleUpdateQuery.data?.data[0];
  const lastUpdatedBy = lastVehicleUpdate
    ? lastVehicleUpdate.userName ??
      (lastVehicleUpdate.userId ? `Người dùng #${shortId(lastVehicleUpdate.userId)}` : "Hệ thống")
    : "—";

  return (
    <div className="flex flex-col gap-3 lg:gap-4">
      {/* Back */}
      <button
        onClick={() => navigate("/vehicles")}
        className="flex items-center gap-1.5 text-[length:var(--fs-base)] text-text-secondary hover:text-primary hover:bg-primary-light transition-colors w-fit cursor-pointer px-3 py-1.5 rounded-md"
      >
        <ArrowLeft className="h-4 w-4" /> Danh sách xe
      </button>

      {/* ── Header card — cùng bố cục với ContractDetailPage: icon/ảnh + tên + chip + số liệu chính | thao tác ── */}
      <div className="bg-bg-card rounded-lg border border-border p-[var(--sp-card)] lg:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          {/* Left: ảnh chính (hoặc icon) + info */}
          <div className="flex min-w-0 items-center gap-4">
            {vehicle.primaryImageUrl ? (
              <img
                src={vehicle.primaryImageUrl}
                alt={vehicle.model}
                className="h-16 w-16 shrink-0 rounded-2xl border border-border object-cover"
              />
            ) : (
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-primary-light">
                <Truck className="h-8 w-8 text-primary" />
              </div>
            )}
            <div className="min-w-0">
              {/* Hàng 1: tên xe + chip trạng thái + loại xe cùng hàng */}
              <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <h1 className="break-all text-[length:var(--fs-heading)] font-semibold text-text-primary">
                  {vehicle.model}
                </h1>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[length:var(--fs-sm)] font-medium ${statusClass}`}
                >
                  {statusLabel}
                </span>
                {vehicle.vehicleType && <VehicleTypeChip type={vehicle.vehicleType} />}
              </div>
              {/* Hàng 2: số chế tạo */}
              <p className="flex items-center gap-1.5 text-[length:var(--fs-sm)] text-text-secondary">
                Số chế tạo:
                <span className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 font-mono text-text-primary">
                  <Barcode className="h-3.5 w-3.5 shrink-0 text-text-secondary" />
                  {vehicle.serialNumber}
                </span>
              </p>
              {/* Hàng 3: số liệu chính */}
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[length:var(--fs-sm)] text-text-secondary">
                <span>
                  Chiều cao làm việc:{" "}
                  <span className="font-medium text-text-primary">
                    {vehicle.workHeight != null ? `${vehicle.workHeight} m` : "—"}
                  </span>
                </span>
                {currentContract && (
                  <span>
                    Đang thuê:{" "}
                    <Link
                      to={`/contracts/${currentContract.id}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {currentContract.contractNumber || "Chưa có số HĐ"}
                    </Link>
                  </span>
                )}
                <span>
                  Ngày tạo: <span className="font-medium text-text-primary">{formatDate(vehicle.createdAt)}</span>
                </span>
              </div>
            </div>
          </div>

          {/* Right: thao tác — mobile xuống dưới, border-t phân tách */}
          {(canUpdate || canDelete || canChangeStatus) && (
            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 sm:shrink-0 sm:border-0 sm:pt-0">
              {canUpdate && (
                <Button
                  size="sm"
                  variant="outline"
                  className="flex-1 cursor-pointer sm:flex-none"
                  onClick={openEdit}
                >
                  <Pencil size={14} /> Chỉnh sửa
                </Button>
              )}
              {canChangeStatus && (
                <AppTooltip content={statusBlockedReason}>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!!statusBlockedReason}
                    className="flex-1 cursor-pointer sm:flex-none"
                    onClick={() => setStatusOpen(true)}
                  >
                    <RefreshCw size={14} /> Đổi trạng thái
                  </Button>
                </AppTooltip>
              )}
              {canDelete && (
                <Button
                  size="sm"
                  variant="outline"
                  className="flex-1 cursor-pointer text-error hover:bg-error hover:text-white sm:flex-none"
                  onClick={() => setDeleteOpen(true)}
                >
                  <Trash2 size={14} /> Xóa
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── Tabs ── */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="border-b border-border bg-transparent w-full justify-start rounded-none p-0 h-auto gap-1 overflow-x-auto">
          {[
            { value: "info", label: "Thông tin kỹ thuật" },
            { value: "insurance", label: "Bảo hiểm" },
            { value: "inspection", label: "Kiểm định" },
          ].map((tab) => (
            <TabsTrigger
              key={tab.value}
              value={tab.value}
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:bg-white text-text-secondary px-4 py-2.5 text-[length:var(--fs-base)] font-medium cursor-pointer"
            >
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>

        {/* ─── TAB 1: Thông tin kỹ thuật ─── */}
        <TabsContent value="info" className="mt-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-6 gap-4">
            {/* Card thông số — header cùng kiểu card "Thông tin hợp đồng"; số liệu dạng ô (số to + đơn vị nhỏ) */}
            <div className="overflow-hidden rounded-lg border border-border bg-bg-card xl:col-span-2">
              <div className="border-b border-border px-5 py-3">
                <span className="font-medium text-text-primary">Thông số kỹ thuật</span>
              </div>
              <div className="space-y-2.5 p-5">
                <SpecTile icon={ArrowUpToLine} label="Chiều cao làm việc" value={vehicle.workHeight} unit="m" highlight />
                {/* 8 ô 2 cột: hãng / năm / động cơ trước, rồi thông số vận hành. */}
                <div className="grid grid-cols-2 gap-2.5">
                  <SpecTile icon={Factory} label="Hãng sản xuất" value={vehicle.manufacturer} />
                  <SpecTile icon={CalendarDays} label="Năm sản xuất" value={vehicle.manufactureYear} />
                  <SpecTile
                    icon={vehicle.engineType === "Electric" ? Zap : Fuel}
                    label="Động cơ"
                    value={vehicle.engineType ? (vehicle.engineType === "Electric" ? "Điện" : "Xăng/Dầu") : undefined}
                  />
                  <SpecTile icon={Layers} label="Chiều cao sàn" value={vehicle.platformHeight} unit="m" />
                  <SpecTile icon={Weight} label="Tải trọng" value={vehicle.capacity} unit="kg" />
                  <SpecTile icon={Users} label="Số người" value={vehicle.occupancy} unit="người" />
                  <SpecTile icon={ChevronsUp} label="Tốc độ nâng" value={vehicle.liftingSpeed} unit="m/s" />
                  <SpecTile icon={Gauge} label="Tốc độ di chuyển" value={vehicle.travelingSpeed} unit="km/h" />
                </div>
              </div>
            </div>

            {/* Card quản lý — chia mục như card "Thông tin hợp đồng" (InfoField / InfoSectionTitle dùng chung) */}
            <div className="overflow-hidden rounded-lg border border-border bg-bg-card xl:col-span-2">
              <div className="border-b border-border px-5 py-3">
                <span className="font-medium text-text-primary">Thông tin quản lý</span>
              </div>
              <div className="p-5">
                {/* Hợp đồng hiện tại: thiếu contracts.view thì BE không trả currentContract → bỏ hẳn mục
                    (không kết luận được xe đang rảnh) */}
                {canViewContracts && (
                  <>
                    <InfoSectionTitle icon={<FileText size={13} className="shrink-0" />} className="mb-3">
                      Hợp đồng hiện tại
                    </InfoSectionTitle>
                    {currentContract ? (
                      <div className="space-y-2 rounded-lg border border-primary/20 bg-primary-light/40 px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/contracts/${currentContract.id}`}
                            className="break-all text-sm font-semibold text-primary hover:underline"
                          >
                            {currentContract.contractNumber || "Chưa có số HĐ"}
                          </Link>
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[length:var(--fs-xs)] font-medium ${getContractStatusBadge(currentContract.status).className}`}
                          >
                            {getContractStatusBadge(currentContract.status).label}
                          </span>
                        </div>
                        <p className="flex items-start gap-1.5 text-sm text-text-primary">
                          <Building2 size={14} className="mt-0.5 shrink-0 text-text-secondary" />
                          <span className="break-words">{currentContract.customerName || "—"}</span>
                        </p>
                        <p className="flex items-start gap-1.5 text-sm text-text-secondary">
                          <MapPin size={14} className="mt-0.5 shrink-0" />
                          <span className="break-words">{currentContract.siteAddress || "—"}</span>
                        </p>
                      </div>
                    ) : (
                      <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-sm text-text-secondary">
                        Xe chưa thuộc hợp đồng nào
                      </p>
                    )}
                    <Separator className="my-4" />
                  </>
                )}

                {/* Người sở hữu / giá mua có thể bị che theo vai trò (BE trả null) → InfoField hiện ****** */}
                <InfoSectionTitle className="mb-3">Mua &amp; sở hữu</InfoSectionTitle>
                <div className="grid grid-cols-2 gap-x-8 gap-y-3">
                  <InfoField
                    label="Người sở hữu"
                    value={vehicle.ownerName}
                    wide
                    hiddenField={HIDDEN_FIELDS.vehicles.ownerName}
                  />
                  <InfoField
                    label="Ngày mua"
                    value={vehicle.purchaseDate ? formatDate(toDateOnly(vehicle.purchaseDate)) : undefined}
                  />
                  <InfoField
                    label="Giá mua"
                    value={vehicle.purchasePrice != null ? formatCurrency(vehicle.purchasePrice) : undefined}
                    hiddenField={HIDDEN_FIELDS.vehicles.purchasePrice}
                  />
                </div>
                <Separator className="my-4" />

                <InfoSectionTitle className="mb-3">Theo dõi</InfoSectionTitle>
                <div className="grid grid-cols-2 gap-x-8 gap-y-3">
                  <InfoField label="Ngày tạo" value={formatDate(vehicle.createdAt)} />
                  <InfoField label="Cập nhật lần cuối" value={formatDateTime(vehicle.updatedAt)} />
                  <InfoField label="Người cập nhật" value={lastUpdatedBy} />
                </div>

                <Separator className="my-4" />
                <InfoSectionTitle className="mb-2">Ghi chú</InfoSectionTitle>
                {vehicle.note ? (
                  <p className="whitespace-pre-line break-words text-sm text-text-primary">{vehicle.note}</p>
                ) : (
                  <p className="text-sm text-text-secondary">Không có ghi chú</p>
                )}
              </div>
            </div>

            <div className="h-full xl:col-span-2 xl:row-span-2">
              <StatusHistoryCard
                isLoading={statusLogsQuery.isLoading}
                response={statusLogsQuery.data}
                page={statusLogsPage}
                onPrevious={() => setStatusLogsPage((page) => page - 1)}
                onNext={() => setStatusLogsPage((page) => page + 1)}
              />
            </div>

            {/* Card mã QR */}
            <div className="overflow-hidden rounded-lg border border-border bg-bg-card xl:col-span-2">
              <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3">
                <span className="font-medium text-text-primary">Mã QR (tem xe)</span>
                {canUpdate && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="cursor-pointer"
                    onClick={() => setRegenQrOpen(true)}
                  >
                    <RefreshCw size={14} /> Sinh lại mã
                  </Button>
                )}
              </div>
              <div className="flex flex-col items-center gap-4 p-5 sm:flex-row sm:items-center">
                <div className="shrink-0 rounded-lg border border-border bg-white p-2">
                  <QRCode
                    value={qrUrl}
                    size={180}
                    bgColor="#FFFFFF"
                    fgColor="#000000"
                    level="M"
                    aria-label={`Mã QR xe ${vehicle.serialNumber}`}
                  />
                </div>
                <div className="min-w-0 flex-1 self-stretch sm:self-center">
                  <p className="font-mono text-[length:var(--fs-base)] font-semibold tracking-wider text-text-primary break-all">
                    {vehicle.qrCode}
                  </p>
                  <p className="text-[length:var(--fs-sm)] text-text-secondary break-all">
                    {qrUrl}
                  </p>
                </div>
                <AppTooltip content="Sao chép link QR">
                  <button
                    type="button"
                    onClick={() => copyQrLink(vehicle.qrCode)}
                    aria-label="Sao chép link QR"
                    className="p-1.5 rounded-md text-text-secondary hover:bg-primary-light hover:text-primary cursor-pointer transition-colors shrink-0"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                </AppTooltip>
              </div>
            </div>

            {/* Card vị trí */}
            <div className="overflow-hidden rounded-lg border border-border bg-bg-card xl:col-span-2">
            <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3">
              <span className="font-medium text-text-primary">Vị trí</span>
              {canChangeStatus && (
                <Button
                  size="sm"
                  variant="outline"
                  className="cursor-pointer"
                  onClick={updateLocationFromDevice}
                  disabled={locating || locationMutation.isPending}
                >
                  {locating || locationMutation.isPending ? (
                    <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                  ) : (
                    <LocateFixed className="h-4 w-4 mr-1" />
                  )}
                  Lấy vị trí hiện tại
                </Button>
              )}
            </div>
            <div className="p-5">
            {hasLocation ? (
              <div className="flex items-center gap-3">
                <MapPin className="h-8 w-8 text-primary shrink-0" />
                <div className="min-w-0 flex-1">
                  <a
                    href={`https://www.google.com/maps?q=${vehicle.lat},${vehicle.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[length:var(--fs-base)] font-medium text-primary hover:underline cursor-pointer"
                  >
                    {vehicle.lat}, {vehicle.lng}
                  </a>
                  <p className="text-[length:var(--fs-sm)] text-text-secondary">
                    Cập nhật: {formatDateTime(vehicle.locationUpdatedAt)}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-[length:var(--fs-base)] text-text-secondary">
                Chưa có vị trí
              </p>
            )}
            </div>
            </div>
          </div>
        </TabsContent>

        {/* ─── TAB 2: Bảo hiểm — cùng bố cục tab Hóa đơn / BBNT của HĐ ─── */}
        <TabsContent value="insurance" className="mt-4">
          <div className="rounded-lg border border-border bg-bg-card p-5">
            {canUploadFile && (
              <div className="mb-4 flex items-center justify-end">
                <Button variant="outline" size="sm" onClick={() => setInsOpen(true)} className="cursor-pointer">
                  <Plus size={14} />
                  Thêm bảo hiểm
                </Button>
              </div>
            )}

            {insuranceQuery.isLoading ? (
              <div className="space-y-3">
                {[1, 2].map((i) => (
                  <Skeleton key={i} className="h-24 rounded-lg" />
                ))}
              </div>
            ) : !insuranceQuery.data?.length ? (
              <EmptyState description="Chưa có hồ sơ bảo hiểm" />
            ) : (
              <div className="space-y-3">
                {insuranceQuery.data.map((ins) => {
                  const expiry = getExpiryBadge(ins.expiryDate);
                  return (
                    <div key={ins.id} className="overflow-hidden rounded-lg border border-border bg-bg-card">
                      {/* Header: định danh + tình trạng hiệu lực + thao tác */}
                      <div className="flex items-center justify-between gap-3 border-b border-border bg-primary-light px-4 py-2.5">
                        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                          {ins.insuranceNumber ? (
                            <p className="min-w-0 break-words font-semibold text-text-primary">
                              Bảo hiểm số {ins.insuranceNumber}
                            </p>
                          ) : (
                            <Badge variant="outline" className="border-warning text-warning">
                              Chưa có số bảo hiểm
                            </Badge>
                          )}
                          {ins.provider && <span className="text-sm text-text-secondary">{ins.provider}</span>}
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${expiry.className}`}>
                            {expiry.label}
                          </span>
                        </div>
                        {canUpdate && (
                          <div className="flex flex-none items-center gap-0.5">
                            <AppTooltip content="Chỉnh sửa bảo hiểm">
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label="Chỉnh sửa bảo hiểm"
                                onClick={() => setEditIns(ins)}
                                className="h-8 w-8 cursor-pointer p-0"
                              >
                                <Pencil size={14} />
                              </Button>
                            </AppTooltip>
                            <AppTooltip content="Xóa bảo hiểm">
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label="Xóa bảo hiểm"
                                onClick={() => setDeleteInsId(ins.id)}
                                className="h-8 w-8 cursor-pointer p-0 hover:bg-error hover:text-white"
                              >
                                <Trash2 size={14} />
                              </Button>
                            </AppTooltip>
                          </div>
                        )}
                      </div>

                      {/* Thân card chia đôi: thông tin | file */}
                      <div className="grid grid-cols-1 md:grid-cols-2">
                        <div className="min-w-0 p-4">
                          <dl className="grid grid-cols-2 gap-3">
                            <div className="min-w-0">
                              <dt className="text-xs text-text-secondary">Ngày cấp</dt>
                              <dd className="mt-0.5 text-sm text-text-primary">{formatDate(ins.issueDate)}</dd>
                            </div>
                            <div className="min-w-0">
                              <dt className="text-xs text-text-secondary">Ngày hết hạn</dt>
                              <dd className="mt-0.5 text-sm font-semibold text-primary">{formatDate(ins.expiryDate)}</dd>
                            </div>
                          </dl>
                          {ins.createdByName && (
                            <div className="mt-3 border-t border-border pt-3">
                              <p className="text-xs text-text-secondary">Người tạo</p>
                              <p className="mt-0.5 text-sm text-text-primary">
                                {ins.createdByName}
                                <span className="text-text-secondary"> · {formatDateTime(ins.createdAt)}</span>
                              </p>
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 border-t border-border p-4 md:border-l md:border-t-0">
                          <p className="mb-2 text-xs text-text-secondary">File bảo hiểm</p>
                          <RecordFileCard
                            document={ins.document}
                            onReplace={canUploadFile ? (file) => setInsSync({ record: ins, file }) : undefined}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </TabsContent>

        {/* ─── TAB 3: Kiểm định — cùng bố cục tab Hóa đơn / BBNT của HĐ ─── */}
        <TabsContent value="inspection" className="mt-4">
          <div className="rounded-lg border border-border bg-bg-card p-5">
            {canUploadFile && (
              <div className="mb-4 flex items-center justify-end">
                <Button variant="outline" size="sm" onClick={() => setInspecOpen(true)} className="cursor-pointer">
                  <Plus size={14} />
                  Thêm kiểm định
                </Button>
              </div>
            )}

            {inspectionQuery.isLoading ? (
              <div className="space-y-3">
                {[1, 2].map((i) => (
                  <Skeleton key={i} className="h-24 rounded-lg" />
                ))}
              </div>
            ) : !inspectionQuery.data?.length ? (
              <EmptyState description="Chưa có hồ sơ kiểm định" />
            ) : (
              <div className="space-y-3">
                {inspectionQuery.data.map((ins) => {
                  const expiry = getExpiryBadge(ins.expiryDate);
                  return (
                    <div key={ins.id} className="overflow-hidden rounded-lg border border-border bg-bg-card">
                      {/* Header: định danh + tình trạng hiệu lực + thao tác */}
                      <div className="flex items-center justify-between gap-3 border-b border-border bg-primary-light px-4 py-2.5">
                        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                          {ins.inspectionNumber ? (
                            <p className="min-w-0 break-words font-semibold text-text-primary">
                              Kiểm định số {ins.inspectionNumber}
                            </p>
                          ) : (
                            <Badge variant="outline" className="border-warning text-warning">
                              Chưa có số kiểm định
                            </Badge>
                          )}
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${expiry.className}`}>
                            {expiry.label}
                          </span>
                        </div>
                        {canUpdate && (
                          <div className="flex flex-none items-center gap-0.5">
                            <AppTooltip content="Chỉnh sửa kiểm định">
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label="Chỉnh sửa kiểm định"
                                onClick={() => setEditInspec(ins)}
                                className="h-8 w-8 cursor-pointer p-0"
                              >
                                <Pencil size={14} />
                              </Button>
                            </AppTooltip>
                            <AppTooltip content="Xóa kiểm định">
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label="Xóa kiểm định"
                                onClick={() => setDeleteInspecId(ins.id)}
                                className="h-8 w-8 cursor-pointer p-0 hover:bg-error hover:text-white"
                              >
                                <Trash2 size={14} />
                              </Button>
                            </AppTooltip>
                          </div>
                        )}
                      </div>

                      {/* Thân card chia đôi: thông tin | file */}
                      <div className="grid grid-cols-1 md:grid-cols-2">
                        <div className="min-w-0 p-4">
                          <dl className="grid grid-cols-3 gap-3">
                            <div className="min-w-0">
                              <dt className="text-xs text-text-secondary">Ngày kiểm định</dt>
                              <dd className="mt-0.5 text-sm text-text-primary">{formatDate(ins.inspectionDate)}</dd>
                            </div>
                            <div className="min-w-0">
                              <dt className="text-xs text-text-secondary">Ngày hết hạn</dt>
                              <dd className="mt-0.5 text-sm font-semibold text-primary">{formatDate(ins.expiryDate)}</dd>
                            </div>
                            <div className="min-w-0">
                              <dt className="text-xs text-text-secondary">Kết quả</dt>
                              <dd className="mt-0.5 text-sm">
                                {ins.result ? (
                                  <span
                                    className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${ins.result === "passed" ? "bg-success-light text-success" : "bg-error-light text-error"}`}
                                  >
                                    {ins.result === "passed" ? "Đạt" : "Không đạt"}
                                  </span>
                                ) : (
                                  <span className="text-text-secondary">—</span>
                                )}
                              </dd>
                            </div>
                          </dl>
                          {ins.createdByName && (
                            <div className="mt-3 border-t border-border pt-3">
                              <p className="text-xs text-text-secondary">Người tạo</p>
                              <p className="mt-0.5 text-sm text-text-primary">
                                {ins.createdByName}
                                <span className="text-text-secondary"> · {formatDateTime(ins.createdAt)}</span>
                              </p>
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 border-t border-border p-4 md:border-l md:border-t-0">
                          <p className="mb-2 text-xs text-text-secondary">File kiểm định</p>
                          <RecordFileCard
                            document={ins.document}
                            onReplace={canUploadFile ? (file) => setInspecSync({ record: ins, file }) : undefined}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </TabsContent>

        {/* ─── Hồ sơ & lịch sử — gộp vào tab Thông tin kỹ thuật ─── */}
        {activeTab === "info" && <div className="mt-4">
          <div className="flex flex-col gap-4">
            {/* ── Section 1: Thư viện ảnh ── */}
            <div className="overflow-hidden rounded-lg border border-border bg-bg-card">
              <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3">
                <span className="font-medium text-text-primary">Thư viện ảnh</span>
                {canUploadFile && (
                  // Đủ số ảnh tối đa → nút mờ + lý do (quy ước: chỉ ẩn khi thiếu quyền)
                  <AppTooltip
                    content={
                      (imagesQuery.data?.remainingSlots ?? 1) <= 0
                        ? `Đã đủ ${imagesQuery.data?.total ?? 0} ảnh, xóa bớt ảnh để thêm`
                        : undefined
                    }
                  >
                    <Button
                      size="sm"
                      className="bg-primary hover:bg-primary-dark text-white cursor-pointer"
                      onClick={() => {
                        setImgFiles([]);
                        setImgModalOpen(true);
                      }}
                      disabled={
                        imagesQuery.isLoading ||
                        (imagesQuery.data?.remainingSlots ?? 1) <= 0
                      }
                    >
                      <ImagePlus size={14} /> Thêm ảnh
                    </Button>
                  </AppTooltip>
                )}
              </div>
              <div className="p-5">
              {imagesQuery.isLoading ? (
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Skeleton key={i} className="aspect-square rounded-lg" />
                  ))}
                </div>
              ) : !imagesQuery.data?.images?.length ? (
                <div className="flex flex-col items-center justify-center py-10 gap-2 rounded-lg bg-bg-page border border-dashed border-border">
                  <ImagePlus className="h-8 w-8 text-text-secondary" />
                  <p className="text-[length:var(--fs-base)] text-text-secondary">
                    Chưa có ảnh nào
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
                  {imagesQuery.data.images.map((img, idx) => (
                    <div key={img.id} className="relative group aspect-square">
                      <img
                        src={img.sasUrl}
                        alt={img.fileName}
                        className={`w-full h-full object-cover rounded-lg border-2 transition-colors ${
                          img.isPrimary ? "border-primary" : "border-border"
                        }`}
                      />
                      {img.isPrimary && (
                        <span className="absolute top-1 left-1 flex items-center gap-0.5 bg-primary text-white text-[10px] font-semibold px-1.5 py-0.5 rounded-full">
                          <Star className="h-2.5 w-2.5 fill-white" /> Chính
                        </span>
                      )}
                      <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity rounded-lg flex items-center justify-center gap-2">
                        <AppTooltip content="Xem ảnh">
                          <button
                            onClick={() => setLightboxIndex(idx)}
                            aria-label="Xem ảnh"
                            className="p-1.5 bg-white rounded-full text-text-primary hover:bg-primary hover:text-white transition-colors cursor-pointer"
                          >
                            <ZoomIn className="h-3.5 w-3.5" />
                          </button>
                        </AppTooltip>
                        {canUpdate && (
                          <AppTooltip content={img.isPrimary ? "Đang là ảnh chính" : "Đặt làm ảnh chính"}>
                            <button
                              onClick={() => setPrimaryMutation.mutate(img.id)}
                              disabled={img.isPrimary || setPrimaryMutation.isPending}
                              aria-label="Đặt làm ảnh chính"
                              className="p-1.5 bg-white rounded-full text-primary hover:bg-primary hover:text-white transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-white disabled:hover:text-primary"
                            >
                              <Star className="h-3.5 w-3.5" />
                            </button>
                          </AppTooltip>
                        )}
                        {canDeleteFile && (
                          <AppTooltip content="Xóa ảnh">
                            <button
                              onClick={() => setDeleteImgId(img.id)}
                              aria-label="Xóa ảnh"
                              className="p-1.5 bg-white rounded-full text-error hover:bg-error hover:text-white transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </AppTooltip>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {imagesQuery.data && (
                <p className="mt-3 text-[length:var(--fs-sm)] text-text-secondary">
                  {imagesQuery.data.total} ảnh · còn{" "}
                  {imagesQuery.data.remainingSlots} slot trống
                </p>
              )}
              </div>
            </div>

            {/* ── Section 2: Lý lịch xe (PDF) ── */}
            <div className="overflow-hidden rounded-lg border border-border bg-bg-card">
              <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3">
                <span className="font-medium text-text-primary">Lý lịch xe</span>
              </div>
              <div className="p-5">
              {profileQuery.isLoading ? (
                <Skeleton className="h-14 w-full rounded-lg" />
              ) : !profileQuery.data?.length ? (
                <div className="flex flex-col items-center justify-center py-10 gap-3 rounded-lg bg-bg-page border border-dashed border-border">
                  <FileText className="h-8 w-8 text-text-secondary" />
                  <p className="text-[length:var(--fs-base)] text-text-secondary">
                    Chưa có lý lịch xe
                  </p>
                  {canUpdate && (
                    <>
                      <input
                        ref={profileInputRef}
                        type="file"
                        accept=".pdf"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) pickProfileFile(f);
                          e.target.value = "";
                        }}
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-border"
                        disabled={profileUploading}
                        onClick={() => profileInputRef.current?.click()}
                      >
                        {profileUploading ? (
                          <>
                            <Loader2 className="h-4 w-4 mr-1 animate-spin" />{" "}
                            Đang upload...
                          </>
                        ) : (
                          <>
                            <Plus className="h-4 w-4 mr-1" /> Tải lên lý lịch
                            (PDF)
                          </>
                        )}
                      </Button>
                    </>
                  )}
                </div>
              ) : (
                profileQuery.data.map((profile) => (
                  <FileCard
                    key={profile.id}
                    fileName={profile.fileName}
                    url={profile.sasUrl}
                    documentId={profile.id}
                    fileSize={profile.fileSizeKb * 1024}
                    createdAt={profile.uploadedAt}
                    createdBy={profile.uploadedByName ?? undefined}
                    accept=".pdf"
                    acceptedTypes={PDF_ONLY_FILE_TYPES}
                    onReplace={canUpdate ? pickProfileFile : undefined}
                    isReplacing={profileUploading}
                    onDelete={
                      canUpdate ? () => setDeleteProfileOpen(true) : undefined
                    }
                  />
                ))
              )}
              </div>
            </div>

          </div>
        </div>}
      </Tabs>

      {/* ══ MODALS ══════════════════════════════════════════════════════════════ */}

      {/* Modal Chỉnh sửa */}
      <MobileSheetDialog open={editOpen} onOpenChange={setEditOpen}>
        <MobileSheetContent mobileVariant="fullscreen" className="sm:max-w-2xl">
          <MobileSheetFullscreenHeader title="Chỉnh sửa xe" />
          <MobileSheetHeader className="hidden sm:flex">
            <MobileSheetTitle>Chỉnh sửa xe</MobileSheetTitle>
          </MobileSheetHeader>
          <form onSubmit={submitEdit}>
            <MobileSheetBody>
              <VehicleFormFields form={editForm} mode="edit" />
            </MobileSheetBody>
            <MobileSheetFooter>
              <Button
                type="button"
                variant="outline"
                className="border-border cursor-pointer"
                onClick={() => setEditOpen(false)}
                disabled={editMutation.isPending}
              >
                Hủy
              </Button>
              <Button
                type="submit"
                className="bg-primary hover:bg-primary-dark text-white cursor-pointer"
                disabled={editMutation.isPending}
              >
                {editMutation.isPending ? "Đang lưu..." : "Lưu"}
              </Button>
            </MobileSheetFooter>
          </form>
        </MobileSheetContent>
      </MobileSheetDialog>

      {/* Đồng bộ từ file: lý lịch xe / bảo hiểm / kiểm định — chỉ mount khi đã chọn file */}
      {pendingProfileFile && (
        <VehicleProfileSyncDialog
          vehicle={vehicle}
          file={pendingProfileFile}
          onClose={() => setPendingProfileFile(null)}
        />
      )}
      {insSync && (
        <InsuranceSyncDialog
          vehicleId={vehicleId}
          record={insSync.record}
          file={insSync.file}
          onClose={() => setInsSync(null)}
        />
      )}
      {inspecSync && (
        <InspectionSyncDialog
          vehicleId={vehicleId}
          record={inspecSync.record}
          file={inspecSync.file}
          onClose={() => setInspecSync(null)}
        />
      )}
      {editIns && (
        <InsuranceEditDialog vehicleId={vehicleId} record={editIns} onClose={() => setEditIns(null)} />
      )}
      {editInspec && (
        <InspectionEditDialog vehicleId={vehicleId} record={editInspec} onClose={() => setEditInspec(null)} />
      )}

      {/* Modal Đổi trạng thái */}
      <MobileSheetDialog
        open={statusOpen}
        onOpenChange={(o) => {
          if (o) setStatusOpen(true);
          else closeStatusDialog();
        }}
      >
        <MobileSheetContent mobileVariant="sheet" className="sm:max-w-lg">
          <MobileSheetHeader>
            <MobileSheetTitle>Đổi trạng thái</MobileSheetTitle>
          </MobileSheetHeader>
          <MobileSheetBody>
            <div className="flex items-center gap-2">
              <span className="text-[length:var(--fs-base)] text-text-secondary">
                Hiện tại:
              </span>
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
                  setStatusReturnDateError("");
                }}
              >
                <SelectTrigger className="border-border cursor-pointer">
                  <SelectValue placeholder="Chọn trạng thái" />
                </SelectTrigger>
                <SelectContent>
                  {validNextStatuses.map((s) => {
                    const cfg = VEHICLE_STATUS_CONFIG[s];
                    return (
                      <SelectItem key={s} value={s}>
                        {cfg.label}
                      </SelectItem>
                    );
                  })}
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
                  <span className="text-text-secondary">Khách hàng: </span>
                  <span className="text-text-primary">{currentContract.customerName || "—"}</span>
                </p>
                <p>
                  <span className="text-text-secondary">Công trường: </span>
                  <span className="text-text-primary">{currentContract.siteAddress || "—"}</span>
                </p>
                {recordsDeployDate && (
                  <p className="font-medium text-text-primary">
                    Xác nhận sẽ ghi ngày xuất bãi cho hợp đồng này.
                  </p>
                )}
                {recordsReturnDate && (
                  <p className="font-medium text-text-primary">
                    Xác nhận sẽ ghi ngày trả xe cho hợp đồng này.
                  </p>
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
                <Label className="text-[length:var(--fs-base)] font-medium">
                  Ngày trả xe (tùy chọn)
                </Label>
                <DatePicker
                  value={statusReturnDate || undefined}
                  onChange={(d) => {
                    setStatusReturnDate(d);
                    setStatusReturnDateError("");
                  }}
                  placeholder="Hôm nay"
                  maxDate={todayInVietnam()}
                />
                {statusReturnDateError && (
                  <p className="text-[length:var(--fs-sm)] text-error">{statusReturnDateError}</p>
                )}
                <p className="text-[length:var(--fs-sm)] text-text-secondary">
                  Để trống = ghi ngày hôm nay. Cập nhật muộn thì chọn đúng ngày xe về, vì ngày trả đã ghi không sửa được.
                  Chỉ đổi khi xe đã thực sự về bãi: xe hỏng còn ở công trường thì ghi sự cố Thay xe ở hợp đồng, xe về rồi mới đổi sang Trong bãi, sau đó sang Hỏng nếu cần.
                </p>
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <Label className="text-[length:var(--fs-base)] font-medium">
                Lý do (tùy chọn)
              </Label>
              <Textarea
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                placeholder="Nhập lý do đổi trạng thái..."
                className="border-border resize-none"
                rows={3}
              />
            </div>
          </MobileSheetBody>
          <MobileSheetFooter>
            <Button
              variant="outline"
              className="border-border cursor-pointer"
              onClick={closeStatusDialog}
              disabled={statusMutation.isPending}
            >
              Hủy
            </Button>
            <Button
              className="bg-primary hover:bg-primary-dark text-white cursor-pointer"
              onClick={() => statusMutation.mutate()}
              disabled={!newStatus || statusMutation.isPending}
            >
              {statusMutation.isPending ? "Đang lưu..." : "Xác nhận"}
            </Button>
          </MobileSheetFooter>
        </MobileSheetContent>
      </MobileSheetDialog>

      {/* Modal Thêm bảo hiểm */}
      <MobileTwoColDialog
        open={insOpen}
        onOpenChange={(o) => {
          if (!o) closeInsDialog();
        }}
        title="Thêm bảo hiểm"
        file={insUploadedDoc ? null : insFile}
        onFileChange={(f) => {
          setInsFile(f);
          setInsUploadedDoc(null);
          if (f) uploadInsFile(f);
        }}
        isEdit={!!insUploadedDoc}
        existingFileName={insUploadedDoc?.fileName}
        existingFileUrl={insUploadedDoc?.sasUrl}
        uploadLabel="Kéo thả hoặc chọn file bảo hiểm (PDF, JPEG, PNG)"
      >
        <form
          id="insurance-form"
          onSubmit={insForm.handleSubmit((v) => addInsMutation.mutate(v))}
          // Desktop bỏ padding trái để thẳng hàng với tiêu đề dialog; mobile giữ px-5
          className="flex flex-col gap-4 px-5 sm:pl-0 py-4 flex-1"
        >
          <DocumentExtractButton<InsuranceAutofillFields>
            title="Thông tin bảo hiểm"
            documentId={insUploadedDoc?.id}
            docType="insurance"
            disabled={insUploading}
            onBusyChange={setInsExtracting}
            onExtract={(fields) => {
              if (fields.insuranceNumber !== undefined) insForm.setValue("insuranceNumber", fields.insuranceNumber)
              if (fields.provider !== undefined) insForm.setValue("provider", fields.provider)
              if (fields.issueDate !== undefined) insForm.setValue("issueDate", fields.issueDate)
              if (fields.expiryDate !== undefined) insForm.setValue("expiryDate", fields.expiryDate)
            }}
          />
          <div className="flex flex-col gap-1.5">
            <Label className="text-[length:var(--fs-base)] font-medium">
              Số bảo hiểm
            </Label>
            <Input
              {...insForm.register("insuranceNumber")}
              placeholder="VD: BH-2024-001"
              className="border-border"
            />
            {insForm.formState.errors.insuranceNumber && (
              <p className="text-[length:var(--fs-sm)] text-error">
                {insForm.formState.errors.insuranceNumber.message}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-[length:var(--fs-base)] font-medium">
              Công ty BH
            </Label>
            <Input
              {...insForm.register("provider")}
              placeholder="VD: Bảo Việt"
              className="border-border"
            />
            {insForm.formState.errors.provider && (
              <p className="text-[length:var(--fs-sm)] text-error">
                {insForm.formState.errors.provider.message}
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label className="text-[length:var(--fs-base)] font-medium">
                Ngày cấp
              </Label>
              <Controller
                control={insForm.control}
                name="issueDate"
                render={({ field }) => (
                  <DatePicker
                    value={field.value ?? undefined}
                    onChange={field.onChange}
                  />
                )}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label className="text-[length:var(--fs-base)] font-medium">
                Ngày hết hạn <span className="text-error">*</span>
              </Label>
              <Controller
                control={insForm.control}
                name="expiryDate"
                render={({ field }) => (
                  <DatePicker
                    value={field.value ?? undefined}
                    onChange={field.onChange}
                  />
                )}
              />
              {insForm.formState.errors.expiryDate && (
                <p className="text-[length:var(--fs-sm)] text-error">
                  {insForm.formState.errors.expiryDate.message}
                </p>
              )}
            </div>
          </div>
          {insUploading && (
            <p className="text-[length:var(--fs-sm)] text-text-secondary">
              Đang upload...
            </p>
          )}
        </form>
        <div className="px-5 py-4 border-t border-border flex justify-end gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            className="border-border cursor-pointer"
            onClick={closeInsDialog}
            disabled={addInsMutation.isPending}
          >
            Hủy
          </Button>
          <Button
            type="submit"
            form="insurance-form"
            className="bg-primary hover:bg-primary-dark text-white cursor-pointer"
            disabled={
              addInsMutation.isPending || insUploading || insExtracting || !insUploadedDoc
            }
          >
            {addInsMutation.isPending ? "Đang lưu..." : insUploading ? "Đang tải file..." : "Lưu"}
          </Button>
        </div>
      </MobileTwoColDialog>

      {/* Modal Thêm kiểm định */}
      <MobileTwoColDialog
        open={inspecOpen}
        onOpenChange={(o) => {
          if (!o) closeInspecDialog();
        }}
        title="Thêm kiểm định"
        file={inspecUploadedDoc ? null : inspecFile}
        onFileChange={(f) => {
          setInspecFile(f);
          setInspecUploadedDoc(null);
          if (f) uploadInspecFile(f);
        }}
        isEdit={!!inspecUploadedDoc}
        existingFileName={inspecUploadedDoc?.fileName}
        existingFileUrl={inspecUploadedDoc?.sasUrl}
        uploadLabel="Kéo thả hoặc chọn file kiểm định (PDF, JPEG, PNG)"
      >
        <form
          id="inspection-form"
          onSubmit={inspecForm.handleSubmit((v) => addInspecMutation.mutate(v))}
          // Desktop bỏ padding trái để thẳng hàng với tiêu đề dialog; mobile giữ px-5
          className="flex flex-col gap-4 px-5 sm:pl-0 py-4 flex-1"
        >
          <DocumentExtractButton<InspectionAutofillFields>
            title="Thông tin kiểm định"
            documentId={inspecUploadedDoc?.id}
            docType="inspection"
            disabled={inspecUploading}
            onBusyChange={setInspecExtracting}
            onExtract={(fields) => {
              if (fields.inspectionNumber !== undefined) inspecForm.setValue("inspectionNumber", fields.inspectionNumber)
              if (fields.inspectionDate !== undefined) inspecForm.setValue("inspectionDate", fields.inspectionDate)
              if (fields.expiryDate !== undefined) inspecForm.setValue("expiryDate", fields.expiryDate)
              if (fields.result !== undefined) inspecForm.setValue("result", fields.result)
            }}
          />
          <div className="flex flex-col gap-1.5">
            <Label className="text-[length:var(--fs-base)] font-medium">
              Số kiểm định
            </Label>
            <Input
              {...inspecForm.register("inspectionNumber")}
              placeholder="VD: KD-2024-001"
              className="border-border"
            />
            {inspecForm.formState.errors.inspectionNumber && (
              <p className="text-[length:var(--fs-sm)] text-error">
                {inspecForm.formState.errors.inspectionNumber.message}
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label className="text-[length:var(--fs-base)] font-medium">
                Ngày kiểm
              </Label>
              <Controller
                control={inspecForm.control}
                name="inspectionDate"
                render={({ field }) => (
                  <DatePicker
                    value={field.value ?? undefined}
                    onChange={field.onChange}
                  />
                )}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label className="text-[length:var(--fs-base)] font-medium">
                Ngày hết hạn <span className="text-error">*</span>
              </Label>
              <Controller
                control={inspecForm.control}
                name="expiryDate"
                render={({ field }) => (
                  <DatePicker
                    value={field.value ?? undefined}
                    onChange={field.onChange}
                  />
                )}
              />
              {inspecForm.formState.errors.expiryDate && (
                <p className="text-[length:var(--fs-sm)] text-error">
                  {inspecForm.formState.errors.expiryDate.message}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-[length:var(--fs-base)] font-medium">
              Kết quả
            </Label>
            <Controller
              control={inspecForm.control}
              name="result"
              render={({ field }) => (
                <Select
                  value={field.value ?? "_none"}
                  onValueChange={(v) =>
                    field.onChange(v === "_none" ? undefined : v)
                  }
                >
                  <SelectTrigger className="border-border cursor-pointer">
                    <SelectValue placeholder="Chọn kết quả" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="_none">Chưa có</SelectItem>
                    <SelectItem value="passed">Đạt</SelectItem>
                    <SelectItem value="failed">Không đạt</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </div>
          {inspecUploading && (
            <p className="text-[length:var(--fs-sm)] text-text-secondary">
              Đang upload...
            </p>
          )}
        </form>
        <div className="px-5 py-4 border-t border-border flex justify-end gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            className="border-border cursor-pointer"
            onClick={closeInspecDialog}
            disabled={addInspecMutation.isPending}
          >
            Hủy
          </Button>
          <Button
            type="submit"
            form="inspection-form"
            className="bg-primary hover:bg-primary-dark text-white cursor-pointer"
            disabled={
              addInspecMutation.isPending ||
              inspecUploading ||
              inspecExtracting ||
              !inspecUploadedDoc
            }
          >
            {addInspecMutation.isPending ? "Đang lưu..." : inspecUploading ? "Đang tải file..." : "Lưu"}
          </Button>
        </div>
      </MobileTwoColDialog>

      {/* Confirm xóa xe */}
      <ConfirmModal
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Xóa xe này?"
        description={`Xe ${vehicle.model} (${vehicle.serialNumber}) sẽ bị ẩn khỏi hệ thống. Xe còn lần giao chưa trả thì không xóa được, cần gỡ hoặc đổi xe khỏi hợp đồng trước.`}
        variant="danger"
        confirmLabel="Xóa"
        loading={deleteMutation.isPending}
        onConfirm={() => deleteMutation.mutate()}
      />

      {/* Confirm sinh lại QR */}
      <ConfirmModal
        open={regenQrOpen}
        onOpenChange={setRegenQrOpen}
        title="Sinh lại mã QR?"
        description="Tem cũ sẽ không dùng được nữa. Cần in và dán lại tem mới cho xe."
        variant="danger"
        confirmLabel="Sinh lại"
        loading={regenQrMutation.isPending}
        onConfirm={() => regenQrMutation.mutate()}
      />

      {/* Confirm xóa bảo hiểm */}
      <ConfirmModal
        open={deleteInsId !== null}
        onOpenChange={(o) => {
          if (!o) setDeleteInsId(null);
        }}
        title="Xóa bảo hiểm này?"
        description="Nhắc hạn liên quan cũng bị xóa. Nếu nhập sai, xóa rồi tạo lại."
        variant="danger"
        confirmLabel="Xóa"
        loading={deleteInsMutation.isPending}
        onConfirm={() =>
          deleteInsId !== null && deleteInsMutation.mutate(deleteInsId)
        }
      />

      {/* Confirm xóa kiểm định */}
      <ConfirmModal
        open={deleteInspecId !== null}
        onOpenChange={(o) => {
          if (!o) setDeleteInspecId(null);
        }}
        title="Xóa kiểm định này?"
        variant="danger"
        confirmLabel="Xóa"
        loading={deleteInspecMutation.isPending}
        onConfirm={() =>
          deleteInspecId !== null && deleteInspecMutation.mutate(deleteInspecId)
        }
      />

      {/* Confirm xóa ảnh */}
      <ConfirmModal
        open={deleteImgId !== null}
        onOpenChange={(o) => {
          if (!o) setDeleteImgId(null);
        }}
        title="Xóa ảnh này?"
        description="Ảnh sẽ bị xóa vĩnh viễn và không thể khôi phục."
        variant="danger"
        confirmLabel="Xóa"
        loading={deleteImageMutation.isPending}
        onConfirm={() =>
          deleteImgId !== null && deleteImageMutation.mutate(deleteImgId)
        }
      />

      {/* Confirm xóa lý lịch xe */}
      <ConfirmModal
        open={deleteProfileOpen}
        onOpenChange={setDeleteProfileOpen}
        title="Xóa lý lịch xe?"
        description="File lý lịch sẽ bị xóa vĩnh viễn."
        variant="danger"
        confirmLabel="Xóa"
        loading={deleteProfileMutation.isPending}
        onConfirm={() => deleteProfileMutation.mutate()}
      />

      {/* Lightbox */}
      {lightboxIndex !== null && imagesQuery.data?.images && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center"
          onClick={() => setLightboxIndex(null)}
        >
          <button
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            onClick={() => setLightboxIndex(null)}
          >
            <X className="h-5 w-5" />
          </button>

          {lightboxIndex > 0 && (
            <button
              className="absolute left-4 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
              onClick={(e) => { e.stopPropagation(); setLightboxIndex(lightboxIndex - 1); }}
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
          )}

          <img
            src={imagesQuery.data.images[lightboxIndex].sasUrl}
            alt={imagesQuery.data.images[lightboxIndex].fileName}
            className="max-h-[90vh] max-w-[90vw] object-contain rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />

          {lightboxIndex < imagesQuery.data.images.length - 1 && (
            <button
              className="absolute right-4 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
              onClick={(e) => { e.stopPropagation(); setLightboxIndex(lightboxIndex + 1); }}
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          )}

          <span className="absolute bottom-4 left-1/2 -translate-x-1/2 text-white/60 text-sm">
            {lightboxIndex + 1} / {imagesQuery.data.images.length}
          </span>
        </div>
      )}

      {/* Modal thêm ảnh */}
      <MobileSheetDialog
        open={imgModalOpen}
        onOpenChange={(o) => {
          setImgModalOpen(o);
          if (!o) setImgFiles([]);
        }}
      >
        <MobileSheetContent mobileVariant="sheet" className="sm:max-w-lg">
          <MobileSheetHeader>
            <MobileSheetTitle>Thêm ảnh xe</MobileSheetTitle>
          </MobileSheetHeader>
          <MobileSheetBody>
            <input
              ref={imgInputRef}
              type="file"
              accept="image/jpeg,image/png"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                setImgFiles((prev) => {
                  const merged = [...prev, ...files];
                  const maxSlots = imagesQuery.data?.remainingSlots ?? 10;
                  return merged.slice(0, maxSlots);
                });
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => imgInputRef.current?.click()}
              className="flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border p-8 text-text-secondary hover:border-primary hover:text-primary transition-colors cursor-pointer"
            >
              <ImagePlus className="h-8 w-8" />
              <span className="text-[length:var(--fs-base)]">
                Chọn ảnh (JPEG, PNG)
              </span>
              <span className="text-[length:var(--fs-sm)]">
                Tối đa {imagesQuery.data?.remainingSlots ?? 10} ảnh
              </span>
            </button>

            {imgFiles.length > 0 && (
              <div className="grid grid-cols-4 gap-2">
                {imgFiles.map((f, i) => (
                  <div key={i} className="relative aspect-square group">
                    <img
                      src={URL.createObjectURL(f)}
                      alt={f.name}
                      className="w-full h-full object-cover rounded-lg border border-border"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setImgFiles((prev) =>
                          prev.filter((_, idx) => idx !== i),
                        )
                      }
                      className="absolute top-0.5 right-0.5 bg-black/60 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </MobileSheetBody>
          <MobileSheetFooter>
            <Button
              variant="outline"
              className="border-border cursor-pointer"
              onClick={() => {
                setImgModalOpen(false);
                setImgFiles([]);
              }}
              disabled={imgUploading}
            >
              Hủy
            </Button>
            <Button
              className="bg-primary hover:bg-primary-dark text-white cursor-pointer"
              disabled={imgFiles.length === 0 || imgUploading}
              onClick={() => uploadImagesMutation.mutate(imgFiles)}
            >
              {imgUploading ? (
                <>
                  <Loader2 className="h-4 w-4 mr-1 animate-spin" /> Đang
                  upload...
                </>
              ) : (
                `Tải lên ${imgFiles.length > 0 ? `(${imgFiles.length})` : ""}`
              )}
            </Button>
          </MobileSheetFooter>
        </MobileSheetContent>
      </MobileSheetDialog>
    </div>
  );
}
