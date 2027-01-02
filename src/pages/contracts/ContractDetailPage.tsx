import { useState } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeft, Building2, ChevronDown, FileText, MapPin, User } from "lucide-react";
import type { AxiosError } from "axios";
import { Button } from "@/components/ui/button";
import { CountBadge } from "@/components/shared/CountBadge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  MobileSheetDialog,
  MobileSheetContent,
  MobileSheetHeader,
  MobileSheetTitle,
  MobileSheetBody,
  MobileSheetFooter,
} from "@/components/shared/MobileSheet";
import { DateRange } from "@/components/shared/DateRange";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import { ContractExpiredChip } from "@/pages/contracts/components/ContractExpiredChip";
import { ContractTab } from "@/pages/contracts/components/ContractTab";
import { ServiceLinesTab } from "@/pages/contracts/components/ServiceLinesTab";
import { AddendumsTab } from "@/pages/contracts/components/AddendumsTab";
import { AcceptanceTab } from "@/pages/contracts/components/AcceptanceTab";
import { InvoicesTab } from "@/pages/contracts/components/InvoicesTab";
import { PaymentRequestsTab } from "@/pages/contracts/components/PaymentRequestsTab";
import { PartnerInvoicesTab } from "@/pages/contracts/components/PartnerInvoicesTab";
import { PartnerVehiclesTab } from "@/pages/contracts/components/PartnerVehiclesTab";
import { PartnerCostCard } from "@/pages/contracts/components/PartnerCostCard";
import { FrameworkChip } from "@/pages/contracts/components/FrameworkChip";
import { IncidentsTab } from "@/pages/contracts/components/IncidentsTab";
import { DriveLinksTab } from "@/pages/contracts/components/DriveLinksTab";
import { ContractHistoryTab } from "@/pages/contracts/components/ContractHistoryTab";
import {
  getContractById,
  getContractSummary,
  changeContractStatus,
} from "@/api/contracts.api";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { getContractStatusBadge, isContractOpen } from "@/constants/contractStatus";
import { isFrameworkContract, isPartnerFramework } from "@/constants/contractType";
import { formatMoney, formatDate, formatDateTime } from "@/utils/format";
import { isPartnerVehicle, vehicleLabel } from "@/utils/partnerVehicle";
import { HIDDEN_FIELDS, HIDDEN_VALUE_MASK } from "@/constants/hiddenFields";
import { cn } from "@/lib/utils";
import { getApiErrorStatus, isConcurrentUpdateError } from "@/utils/apiError";
import { usePermission } from "@/hooks/usePermission";
import { useContractScope } from "@/hooks/useDataScope";
import type {
  ContractDetail,
  ContractSummary,
} from "@/types/contract.types";

// HĐ nguyên tắc có 2 chiều hợp tác → chia tab thành 2 nhóm. Tab dùng chung (Tài liệu khác, Lịch sử) có ở cả hai
type FrameworkGroup = "lend" | "hire";
const FRAMEWORK_GROUPS: { value: FrameworkGroup; label: string; firstTab: string }[] = [
  { value: "lend", label: "Cho đối tác thuê xe", firstTab: "contract" },
  { value: "hire", label: "Thuê xe của đối tác", firstTab: "partner-vehicles" },
];
const HIRE_TABS = ["partner-vehicles", "partner-invoices"];
const SHARED_TABS = ["drive", "history"];
/** Tab gọi API cần contracts.finance */
const FINANCE_TABS = ["acceptance", "payment-requests", "invoices", "partner-invoices"];

interface TabItem {
  value: string;
  label: string;
  count?: number;
  disabledReason?: string;
}

// ─── StatusChangeDropdown ─────────────────────────────────────────────────────
// Mục trong menu Đổi trạng thái: không chuyển được → mờ + dòng lý do nhỏ bên dưới (tooltip trên mục menu khó dùng)
function StatusMenuItem({
  label,
  danger,
  disabledReason,
  onSelect,
}: {
  label: string;
  danger?: boolean;
  disabledReason?: string;
  onSelect: () => void;
}) {
  return (
    <DropdownMenuItem
      disabled={!!disabledReason}
      onClick={onSelect}
      className={cn(
        "flex cursor-pointer flex-col items-start gap-0.5",
        danger && "text-error focus:text-error",
      )}
    >
      <span>{label}</span>
      {disabledReason && (
        <span className="text-[length:var(--fs-xs)] font-normal text-text-secondary">{disabledReason}</span>
      )}
    </DropdownMenuItem>
  );
}

function StatusChangeDropdown({
  contract,
  contractId,
  canCancel,
  scopeReason,
  onOutOfScope,
}: {
  contract: ContractDetail;
  contractId: string;
  canCancel: boolean;
  /** HĐ nằm ngoài phạm vi contracts.update (useContractScope) → mọi mục mờ, kể cả Mở lại */
  scopeReason?: string;
  /** Đóng xong HĐ ra khỏi phạm vi xem (GET chi tiết 404) */
  onOutOfScope: () => void;
}) {
  const queryClient = useQueryClient();
  const [confirmType, setConfirmType] = useState<
    "complete" | "cancel" | "reopen" | null
  >(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");

  const mutation = useMutation({
    mutationFn: (body: { status: ContractDetail['status']; reason?: string; reopenReason?: string }) =>
      changeContractStatus(contractId, body),
    onSuccess: async (_data, body) => {
      if (body.status !== "active") {
        // HĐ tạo trước khung contracts.view: vừa đóng là ra khỏi phạm vi xem, GET chi tiết trả 404
        // (docs-05122026 §5). Kiểm tra trước khi invalidate để các tab con không đồng loạt báo "Không tìm thấy"
        try {
          await getContractById(contractId);
        } catch (err) {
          if (getApiErrorStatus(err) === 404) {
            setConfirmType(null);
            setReason("");
            onOutOfScope();
            return;
          }
        }
      }
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all });
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.contracts.detail(contractId),
      });
      queryClient.invalidateQueries({
        queryKey: [...QUERY_KEYS.contracts.detail(contractId), "summary"],
      });
      toast.success("Đã cập nhật trạng thái hợp đồng");
      setConfirmType(null);
      setReason("");
    },
    onError: (error: AxiosError<{ error?: { code: string; message: string } }>) => {
      const code = error.response?.data?.error?.code;
      // Message BE liệt kê số serial các xe chưa trả; HĐ giữ nguyên
      if (code === "VEHICLES_STILL_RENTING") {
        toast.error(error.response?.data?.error?.message ?? "Còn xe chưa trả về bãi");
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.detail(contractId) });
        setConfirmType(null);
        setReason("");
        return;
      }
      const messages: Record<string, string> = {
        CONTRACT_NOT_ACTIVE: "Hợp đồng không ở trạng thái active",
        INVALID_STATUS_TRANSITION: "Không thể chuyển sang trạng thái này",
        REASON_REQUIRED: "Vui lòng nhập lý do hủy",
        REOPEN_REASON_REQUIRED: "Vui lòng nhập lý do mở lại",
      };
      toast.error(
        messages[code ?? ""] ??
          error.response?.data?.error?.message ??
          "Có lỗi xảy ra",
      );
      // Người khác vừa đổi trạng thái → đóng để xem trạng thái mới rồi mới chọn lại.
      // CONCURRENT_UPDATE đã được main.tsx tải lại; INVALID_STATUS_TRANSITION (đọc sau khi bên kia commit) thì chưa
      const isTransitionStale = code === "INVALID_STATUS_TRANSITION";
      if (isTransitionStale) {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.detail(contractId) });
      }
      if (isTransitionStale || isConcurrentUpdateError(error)) {
        setConfirmType(null);
        setReason("");
      }
    },
  });

  // Đóng HĐ: BE tự gỡ các lần giao chưa xuất bãi, mở lại không khôi phục (docs-04112026.md §11)
  const undeployedCount = contract.vehicles.filter((v) => !v.deployDate && !v.returnDate).length;
  const closeWarning =
    undeployedCount > 0
      ? `Có ${undeployedCount} xe chưa giao sẽ bị gỡ khỏi hợp đồng khi đóng. Mở lại hợp đồng không khôi phục, phải gán lại xe.`
      : undefined;

  // Xe đã xuất mà chưa trả (kể cả xe đã có xe thay) → BE trả 409 VEHICLES_STILL_RENTING nên báo và chặn trước.
  // Dữ liệu có thể cũ nên vẫn giữ xử lý 409 ở trên
  const rentingVehicles = contract.vehicles.filter((v) => !!v.deployDate && !v.returnDate);
  const closeBlocked = rentingVehicles.length > 0;

  const openCloseConfirm = (type: "complete" | "cancel") => {
    setConfirmType(type);
    // Tải lại để không chặn nhầm khi xe vừa được trả ở màn khác
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.detail(contractId) });
  };

  const stillRentingWarning = (
    <div className="flex gap-2 rounded-md bg-warning-light px-3 py-2.5 text-[length:var(--fs-sm)] text-text-primary">
      <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warning" />
      <div className="min-w-0">
        <p className="font-medium">Còn {rentingVehicles.length} xe chưa trả:</p>
        <ul className="mt-1 space-y-0.5">
          {rentingVehicles.map((v) => (
            <li key={v.id} className="break-words">
              {vehicleLabel(v.vehicle)}
            </li>
          ))}
        </ul>
        <p className="mt-1">
          Cần trả hết xe rồi mới đóng được hợp đồng.
          {rentingVehicles.some((v) => !isPartnerVehicle(v.vehicle)) &&
            " Xe công ty: đổi trạng thái xe về Trong bãi."}
          {rentingVehicles.some((v) => isPartnerVehicle(v.vehicle)) &&
            " Xe đối tác: nhập ngày trả ở mục Dịch vụ & xe."}
        </p>
      </div>
    </div>
  );

  // Lý do không chuyển được sang từng trạng thái (undefined = được phép). Chưa bắt đầu chỉ được Hủy
  const open = isContractOpen(contract.status);
  const closedLabel = contract.status === "completed" ? "Hợp đồng đã hoàn thành" : "Hợp đồng đã hủy";
  // scopeReason chỉ có ở HĐ đã đóng (HĐ mở luôn trong phạm vi) → chủ yếu khóa Mở lại
  const completeBlockedReason =
    scopeReason ??
    (contract.status === "active"
      ? undefined
      : contract.status === "not_started"
        ? "Hợp đồng chưa bắt đầu, chỉ có thể hủy"
        : closedLabel);
  const cancelBlockedReason = scopeReason ?? (open ? undefined : closedLabel);
  const reopenBlockedReason = scopeReason ?? (open ? "Hợp đồng đang thực hiện, không cần mở lại" : undefined);

  const handleConfirm = () => {
    if (
      (confirmType === "cancel" || (confirmType === "reopen" && contract.status === "completed")) &&
      !reason.trim()
    ) {
      setReasonError("Bắt buộc nhập lý do");
      return;
    }
    const body: { status: ContractDetail['status']; reason?: string; reopenReason?: string } =
      confirmType === "complete"
        ? { status: "completed" }
        : confirmType === "cancel"
          ? { status: "cancelled", reason }
          : { status: "active", reopenReason: reason };
    mutation.mutate(body);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="cursor-pointer flex-1 sm:flex-none"
          >
            <ChevronDown size={14} />
            Đổi trạng thái
          </Button>
        </DropdownMenuTrigger>
        {/* Quy ước: mục chỉ ẩn khi thiếu quyền (Hủy cần canCancel); chuyển trạng thái không hợp lệ → mục mờ + lý do */}
        <DropdownMenuContent align="end" className="min-w-56">
          <StatusMenuItem
            label="Hoàn thành hợp đồng"
            disabledReason={completeBlockedReason}
            onSelect={() => openCloseConfirm("complete")}
          />
          {canCancel && (
            <StatusMenuItem
              label="Hủy hợp đồng"
              danger
              disabledReason={cancelBlockedReason}
              onSelect={() => openCloseConfirm("cancel")}
            />
          )}
          <StatusMenuItem
            label="Mở lại hợp đồng"
            disabledReason={reopenBlockedReason}
            onSelect={() => setConfirmType("reopen")}
          />
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Complete — simple confirm */}
      <ConfirmModal
        open={confirmType === "complete"}
        onOpenChange={(v) => {
          if (!v) setConfirmType(null);
        }}
        title="Hoàn thành hợp đồng"
        description={
          closeBlocked
            ? "Chưa thể hoàn thành hợp đồng này."
            : `Xác nhận đánh dấu hợp đồng này là hoàn thành?${closeWarning ? ` ${closeWarning}` : ""}`
        }
        customContent={closeBlocked ? stillRentingWarning : undefined}
        variant="primary"
        confirmLabel="Hoàn thành"
        loading={mutation.isPending}
        confirmDisabled={closeBlocked}
        onConfirm={handleConfirm}
      />

      {/* Cancel / Reopen — with reason textarea */}
      <MobileSheetDialog
        open={confirmType === "cancel" || confirmType === "reopen"}
        onOpenChange={(v) => {
          if (!v) {
            setConfirmType(null);
            setReason("");
            setReasonError("");
          }
        }}
      >
        <MobileSheetContent mobileVariant="sheet" className="sm:max-w-md">
          <MobileSheetHeader>
            <MobileSheetTitle>
              {confirmType === "cancel" ? "Hủy hợp đồng" : "Mở lại hợp đồng"}
            </MobileSheetTitle>
          </MobileSheetHeader>
          <MobileSheetBody>
            {confirmType === "cancel" && closeBlocked && stillRentingWarning}
            {confirmType === "cancel" && !closeBlocked && closeWarning && (
              <p className="rounded-md bg-warning-light px-3 py-2 text-[length:var(--fs-sm)] text-warning">
                {closeWarning}
              </p>
            )}
            {confirmType === "reopen" && (
              <p className="text-[length:var(--fs-sm)] text-text-secondary">
                Xe bị gỡ tự động khi đóng hợp đồng không được khôi phục, cần gán lại nếu vẫn dùng.
              </p>
            )}
            {!(confirmType === "cancel" && closeBlocked) && (
              <div className="space-y-2">
                <Label>
                  {confirmType === "cancel" ? "Lý do hủy" : "Lý do mở lại"}
                  {(confirmType === "cancel" || contract.status === "completed") && <span className="text-error"> *</span>}
                </Label>
                <Textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    setReasonError("");
                  }}
                  placeholder="Nhập lý do..."
                />
                {reasonError && (
                  <p className="text-xs text-error">{reasonError}</p>
                )}
              </div>
            )}
          </MobileSheetBody>
          <MobileSheetFooter>
            <Button
              variant="outline"
              onClick={() => {
                setConfirmType(null);
                setReason("");
                setReasonError("");
              }}
              className="cursor-pointer"
            >
              Hủy bỏ
            </Button>
            <Button
              variant={confirmType === "cancel" ? "destructive" : "default"}
              onClick={handleConfirm}
              disabled={mutation.isPending || (confirmType === "cancel" && closeBlocked)}
              className="cursor-pointer"
            >
              {mutation.isPending
                ? "Đang xử lý..."
                : confirmType === "cancel"
                  ? "Hủy hợp đồng"
                  : "Mở lại"}
            </Button>
          </MobileSheetFooter>
        </MobileSheetContent>
      </MobileSheetDialog>
    </>
  );
}

// ─── ContractDetailPage ───────────────────────────────────────────────────────
export default function ContractDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const contractId = id ?? "";
  const { hasPermission, isFieldHidden } = usePermission();
  const totalHidden = isFieldHidden(HIDDEN_FIELDS.contracts.totals);

  const canEdit = hasPermission("contracts.update");
  const canCancel = hasPermission("contracts.delete");
  const canFinance = hasPermission("contracts.finance");
  const canViewAudit = hasPermission("audit.view");
  const canViewDrive = hasPermission("drive.view");
  const canViewCustomer = hasPermission("customers.view");

  // Mở từ HĐ khác có thể chỉ định sẵn tab (vd bấm hóa đơn đối tác ở HĐ với khách). RemountOnId mount lại khi đổi HĐ
  const location = useLocation();
  const [activeTab, setActiveTab] = useState<string>(
    () => (location.state as { tab?: string } | null)?.tab ?? "contract",
  );
  const [group, setGroup] = useState<FrameworkGroup>(HIRE_TABS.includes(activeTab) ? "hire" : "lend");

  const { data: contractRes, isLoading } = useQuery({
    queryKey: QUERY_KEYS.contracts.detail(contractId),
    queryFn: () => getContractById(contractId),
    enabled: !!contractId,
  });
  const contract: ContractDetail | undefined = contractRes?.data;
  const { updateScopeReason, financeScopeReason } = useContractScope(contract);
  // canManageFinance = false → không gọi GET summary / BBNT / hóa đơn (BE trả 403 DATA_SCOPE_EXCEEDED).
  // Chờ có chi tiết HĐ để đọc cờ rồi mới gọi summary
  const financeAvailable = canFinance && !!contract && !financeScopeReason;

  const { data: summaryRes } = useQuery({
    queryKey: [...QUERY_KEYS.contracts.detail(contractId), "summary"],
    queryFn: () => getContractSummary(contractId),
    enabled: !!contractId && financeAvailable,
  });

  const summary: ContractSummary | undefined = summaryRes?.data;

  // Vừa đóng HĐ nằm ngoài khung contracts.view → không còn xem được, quay về danh sách
  const handleOutOfScope = () => {
    toast.info("Hợp đồng đã đóng và nằm ngoài phạm vi bạn được xem");
    navigate("/contracts", { replace: true });
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all });
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  }

  if (!contract) {
    return (
      <div className="text-center py-16 text-text-secondary">
        Không tìm thấy hợp đồng
      </div>
    );
  }

  const { label: statusLabel, className: statusClass } = getContractStatusBadge(
    contract.status,
  );
  // GET /contracts/{id} không trả displayName (chỉ list có) → lấy theo loại khách
  const isBusiness = contract.customer.customerType === "business";
  const CustomerIcon = isBusiness ? Building2 : User;
  const customerName =
    (contract.customer.customerType === "business"
      ? contract.customer.internationalName
      : contract.customer.fullName) || "—";

  // Đang ở tab tài chính mà cờ vừa chuyển false (refetch sau DATA_SCOPE_EXCEEDED) → về tab Hợp đồng
  const isFramework = isFrameworkContract(contract);
  // Chỉ HĐ nguyên tắc với đối tác mới có chiều "Thuê xe của đối tác"; với khách cuối các tab như HĐ thuê
  const partnerFramework = isPartnerFramework(contract);
  const currentTab =
    (!financeAvailable && FINANCE_TABS.includes(activeTab)) || (!partnerFramework && HIRE_TABS.includes(activeTab))
      ? partnerFramework && group === "hire"
        ? "partner-vehicles"
        : "contract"
      : activeTab;
  const summaryHidden = isFieldHidden(HIDDEN_FIELDS.contracts.summary);

  const changeGroup = (next: FrameworkGroup) => {
    setGroup(next);
    if (!SHARED_TABS.includes(currentTab)) {
      setActiveTab(FRAMEWORK_GROUPS.find((g) => g.value === next)!.firstTab);
    }
  };

  // Thiếu quyền → ẩn tab; có quyền nhưng HĐ ngoài phạm vi contracts.finance → tab mờ + tooltip lý do
  const financeTab = (value: string, label: string, count?: number): TabItem[] =>
    canFinance ? [{ value, label, count, disabledReason: financeScopeReason }] : [];
  const mainTabs: TabItem[] = [
    { value: "contract", label: "Hợp đồng" },
    { value: "addendums", label: "Phụ lục", count: summary?.addendumCount },
    ...financeTab("acceptance", "BBNT", summary?.acceptanceRecordCount),
    ...financeTab("payment-requests", "Đề nghị thanh toán", summary?.paymentRequestCount),
    ...financeTab("invoices", "Hóa đơn", summary?.invoiceCount),
    { value: "incidents", label: "Sự cố" },
  ];
  const hireTabs: TabItem[] = [
    { value: "partner-vehicles", label: "Xe đối tác" },
    ...financeTab("partner-invoices", "Hóa đơn đối tác", summary?.partnerInvoiceCount),
  ];
  const tabs: TabItem[] = [
    ...(partnerFramework && group === "hire" ? hireTabs : mainTabs),
    ...(canViewDrive ? [{ value: "drive", label: "Tài liệu khác" }] : []),
    ...(canViewAudit ? [{ value: "history", label: "Lịch sử" }] : []),
  ];
  // Tab danh sách / chi tiết: từ xl trang cao vừa màn hình (trừ Topbar + lề), chỉ danh sách cuộn
  const fillHeight = [...FINANCE_TABS, "addendums", "incidents", "partner-vehicles"].includes(currentTab);

  return (
    <div className={cn(fillHeight && "xl:h-[calc(100dvh-4rem-2*var(--sp-page))] xl:flex xl:flex-col")}>
      {/* Back button */}
      <button
        onClick={() => navigate("/contracts")}
        className="flex items-center gap-1.5 text-[length:var(--fs-base)] text-text-secondary hover:text-primary hover:bg-primary-light transition-colors w-fit cursor-pointer px-3 py-1.5 rounded-md"
      >
        <ArrowLeft className="h-4 w-4" /> Danh sách hợp đồng
      </button>

      {/* ── Header card — cùng bố cục với CustomerDetailPage ── */}
      <div className="mt-2 rounded-lg border border-border bg-bg-card p-[var(--sp-card)] lg:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          {/* Left: icon + info */}
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-primary-light">
              <FileText className="h-8 w-8 text-primary" />
            </div>
            <div className="min-w-0">
              <h1 className="mb-1 break-all text-[length:var(--fs-heading)] font-semibold text-text-primary">
                {contract.contractNumber || "Chưa có số HĐ"}
              </h1>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[length:var(--fs-sm)] font-medium ${statusClass}`}
                >
                  {statusLabel}
                </span>
                <FrameworkChip contractType={contract.contractType} />
                <ContractExpiredChip isExpired={contract.isExpired} />
                {canViewCustomer ? (
                  <button
                    type="button"
                    onClick={() => navigate(`/customers/${contract.customer.id}`)}
                    className="flex cursor-pointer items-center gap-1 text-[length:var(--fs-sm)] font-medium text-text-primary hover:text-primary hover:underline"
                  >
                    <CustomerIcon size={12} className="text-text-secondary" />
                    {customerName}
                  </button>
                ) : (
                  <span className="flex items-center gap-1 text-[length:var(--fs-sm)] font-medium text-text-primary">
                    <CustomerIcon size={12} className="text-text-secondary" />
                    {customerName}
                  </span>
                )}
                {contract.siteAddress && (
                  <span className="flex min-w-0 items-center gap-1 text-[length:var(--fs-sm)] text-text-secondary">
                    <MapPin size={12} className="shrink-0" />
                    <AppTooltip content={contract.siteAddress} onlyWhenTruncated>
                      <span className="truncate max-w-[360px]">
                        {contract.siteAddress}
                      </span>
                    </AppTooltip>
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[length:var(--fs-sm)] text-text-secondary">
                {isFramework ? (
                  <span>
                    Bắt đầu:{" "}
                    <span className="font-medium text-text-primary">{formatDate(contract.startDate)}</span>
                  </span>
                ) : (
                  <span>
                    Thời gian:{" "}
                    <span className="font-medium text-text-primary">
                      <DateRange from={contract.startDate} to={contract.endDate} iconSize={14} />
                    </span>
                  </span>
                )}
                {/* Tổng tiền bị ẩn theo vai trò (contracts.totals) → BE trả null, hiện "******" */}
                {/* HĐ nguyên tắc không tính công nợ → chỉ hiện số đã xuất hóa đơn */}
                {isFramework && summary && (
                  <span>
                    Đã xuất hóa đơn:{" "}
                    <span className="font-medium text-text-primary">
                      {summaryHidden ? HIDDEN_VALUE_MASK : formatMoney(summary.amountPaid)}
                    </span>
                  </span>
                )}
                {!isFramework && (totalHidden || contract.totalAmount != null) && (
                  <span>
                    Giá trị HĐ:{" "}
                    <span className="font-medium text-text-primary">
                      {totalHidden ? HIDDEN_VALUE_MASK : formatMoney(contract.totalAmount)}
                    </span>
                  </span>
                )}
                <span>
                  Ngày tạo:{" "}
                  <span className="font-medium text-text-primary">
                    {formatDateTime(contract.createdAt)}
                  </span>
                  {contract.createdBy && ` · ${contract.createdBy.fullName}`}
                </span>
              </div>
            </div>
          </div>

          {/* Right: actions — mobile xuống dưới, border-t phân tách */}
          {/* Chỉ ẩn khi thiếu quyền; mục không dùng được theo trạng thái hiện mờ trong menu */}
          {canEdit && (
            <div className="flex items-center gap-2 border-t border-border pt-3 sm:shrink-0 sm:border-0 sm:pt-0">
              <StatusChangeDropdown
                contract={contract}
                contractId={contractId}
                canCancel={canCancel}
                scopeReason={updateScopeReason}
                onOutOfScope={handleOutOfScope}
              />
            </div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <Tabs
        value={currentTab}
        onValueChange={setActiveTab}
        className={cn("mt-4", fillHeight && "xl:flex xl:min-h-[30rem] xl:flex-1 xl:flex-col")}
      >
        {partnerFramework && (
          <div
            role="group"
            aria-label="Chiều hợp tác"
            className="mb-2 grid w-full shrink-0 grid-cols-2 gap-1 rounded-lg border border-border bg-bg-card p-1 sm:w-fit"
          >
            {FRAMEWORK_GROUPS.map((g) => (
              <button
                key={g.value}
                type="button"
                aria-pressed={group === g.value}
                onClick={() => group !== g.value && changeGroup(g.value)}
                className={cn(
                  "cursor-pointer rounded-md px-4 py-2 text-[length:var(--fs-base)] font-medium transition-colors",
                  group === g.value
                    ? "bg-primary text-white"
                    : "text-text-secondary hover:bg-primary-light hover:text-primary",
                )}
              >
                {g.label}
              </button>
            ))}
          </div>
        )}
        <TabsList className="border-b border-border bg-transparent w-full justify-start rounded-none p-0 h-auto gap-1 overflow-x-auto">
          {tabs.map((tab) => (
            <AppTooltip key={tab.value} content={tab.disabledReason}>
              <TabsTrigger
                value={tab.value}
                disabled={!!tab.disabledReason}
                className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:bg-background data-[state=active]:shadow-sm text-text-secondary px-4 py-2.5 text-[length:var(--fs-base)] font-medium gap-1.5 cursor-pointer disabled:cursor-not-allowed"
              >
                {tab.label}
                {tab.count !== undefined && (
                  <CountBadge count={tab.count} className="bg-primary-light text-primary" />
                )}
              </TabsTrigger>
            </AppTooltip>
          ))}
        </TabsList>

        {/* Tab Hợp đồng: thông tin HĐ + dịch vụ & xe chia 50/50 (xl), xếp chồng ở màn nhỏ */}
        <TabsContent value="contract">
          <div className="mt-4 grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
            <div className="min-w-0 space-y-4">
              <ContractTab
                contract={contract}
                contractId={contractId}
                canEdit={canEdit}
              />
              {!partnerFramework && financeAvailable && summary && summary.partnerInvoiceCount > 0 && (
                <PartnerCostCard contractId={contractId} summary={summary} />
              )}
            </div>
            <div className="min-w-0">
              <ServiceLinesTab
                contract={contract}
                contractId={contractId}
                canEdit={canEdit}
                onGoToIncidents={() => setActiveTab("incidents")}
              />
            </div>
          </div>
        </TabsContent>
        <TabsContent value="addendums" className="mt-4 xl:min-h-0 xl:flex-1">
          <AddendumsTab
            contractId={contractId}
            contract={contract}
            canEdit={canEdit}
            onGoToIncidents={() => setActiveTab("incidents")}
          />
        </TabsContent>
        {financeAvailable && <TabsContent value="acceptance" className="mt-4 xl:min-h-0 xl:flex-1">
          <AcceptanceTab
            contractId={contractId}
            canEdit={canFinance}
          />
        </TabsContent>}
        {financeAvailable && <TabsContent value="invoices" className="mt-4 xl:min-h-0 xl:flex-1">
          <InvoicesTab
            contractId={contractId}
            canEdit={canFinance}
          />
        </TabsContent>}
        {financeAvailable && (
          <TabsContent value="payment-requests" className="mt-4 xl:min-h-0 xl:flex-1">
            <PaymentRequestsTab contractId={contractId} canEdit={canFinance} />
          </TabsContent>
        )}
        {partnerFramework && (
          <TabsContent value="partner-vehicles" className="mt-4 xl:min-h-0 xl:flex-1">
            <PartnerVehiclesTab
              contractId={contractId}
              contractStatus={contract.status}
              canEdit={canEdit}
              scopeReason={updateScopeReason}
            />
          </TabsContent>
        )}
        {partnerFramework && financeAvailable && (
          <TabsContent value="partner-invoices" className="mt-4 xl:min-h-0 xl:flex-1">
            <PartnerInvoicesTab contractId={contractId} canEdit={canFinance} />
          </TabsContent>
        )}
        <TabsContent value="incidents" className="mt-4 xl:min-h-0 xl:flex-1">
          <IncidentsTab
            contractId={contractId}
            contractStatus={contract.status}
            contractVehicles={contract.vehicles}
            canEdit={canEdit}
            scopeReason={updateScopeReason}
          />
        </TabsContent>
        {canViewDrive && (
          <TabsContent value="drive" className="mt-4">
            <DriveLinksTab contractId={contractId} canEdit={canEdit} scopeReason={updateScopeReason} />
          </TabsContent>
        )}
        {canViewAudit && (
          <TabsContent value="history">
            <ContractHistoryTab contractId={contractId} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
