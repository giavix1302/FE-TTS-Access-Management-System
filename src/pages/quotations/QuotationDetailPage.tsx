import { useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  FilePlus2,
  FileSpreadsheet,
  Pencil,
  RefreshCw,
  ShieldOff,
  Trash2,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shared/EmptyState";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import { FileCard, PreviewModal } from "@/components/shared/FileCard";
import { InfoField, InfoSectionTitle } from "@/components/shared/InfoField";
import { getCustomerById } from "@/api/customers.api";
import { deleteQuotation, getQuotationById } from "@/api/quotations.api";
import { getServiceErrorMessage } from "@/constants/serviceErrors";
import { usePermission } from "@/hooks/usePermission";
import { cn } from "@/lib/utils";
import { HIDDEN_FIELDS, HIDDEN_VALUE_MASK } from "@/constants/hiddenFields";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { useQuotationScope } from "@/hooks/useDataScope";
import { getApiError, getApiErrorStatus } from "@/utils/apiError";
import { formatMoney, formatCurrency, formatDate, formatDateTime, formatIssueDate } from "@/utils/format";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { CustomerDetail } from "@/types/customer.types";
import type { QuotationDetail, QuotationLineItem } from "@/types/quotation.types";
import { QuotationFileChip } from "@/pages/quotations/components/QuotationFileChip";
import { QuotationFormDialog } from "@/pages/quotations/components/QuotationFormDialog";
import { GenerateFileDialog } from "@/pages/quotations/components/GenerateFileDialog";
import { ShareLinkCard } from "@/pages/quotations/components/ShareLinkCard";

const cardHeader = "flex items-center justify-between gap-2 border-b border-border px-5 py-3";
const cardTitle = "text-[length:var(--fs-base)] font-semibold text-text-primary";

function formatNumber(value: number) {
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(value);
}

// ─── Bảng dòng dịch vụ ────────────────────────────────────────────────────────
function LineItemsTable({ lines }: { lines: QuotationLineItem[] }) {
  const sorted = [...lines].sort((a, b) => a.sortOrder - b.sortOrder);
  // Đơn giá / thành tiền dòng bị ẩn theo vai trò (dùng chung key với dòng HĐ) → giữ cột, hiện "******", không hiện 0 ₫
  const { isFieldHidden } = usePermission();
  const priceHidden = isFieldHidden(HIDDEN_FIELDS.lineItems.unitPrice);
  const totalHidden = isFieldHidden(HIDDEN_FIELDS.lineItems.lineTotal);
  const money = (v: number | null | undefined, hidden: boolean) =>
    hidden ? HIDDEN_VALUE_MASK : v != null ? formatCurrency(v) : "—";
  const th = "px-3 py-2 text-left text-[length:var(--fs-sm)] font-medium text-text-secondary";
  return (
    <>
      {/* Desktop */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[620px] border-collapse">
          <thead className="bg-bg-page">
            <tr>
              <th className={`${th} w-10`}>#</th>
              <th className={th}>Dịch vụ</th>
              <th className={`${th} text-right`}>Đơn giá</th>
              <th className={`${th} text-right`}>SL</th>
              <th className={`${th} text-right`}>Thời gian</th>
              <th className={`${th} text-right`}>Thành tiền</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {sorted.map((line, index) => (
              <tr key={line.id} className="align-top text-[length:var(--fs-sm)]">
                <td className="px-3 py-2.5 text-text-secondary">{index + 1}</td>
                <td className="px-3 py-2.5">
                  <p className="font-medium text-text-primary">{line.service.name}</p>
                  {line.note && <p className="mt-0.5 whitespace-pre-line text-text-secondary">{line.note}</p>}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right text-text-primary">
                  {money(line.unitPrice, priceHidden)}
                  <span className="text-text-secondary">/{line.unit}</span>
                </td>
                <td className="px-3 py-2.5 text-right text-text-primary">{formatNumber(line.quantity)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right text-text-primary">
                  {line.duration != null ? `${formatNumber(line.duration)} ${line.unit}` : "—"}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right font-medium text-text-primary">
                  {money(line.lineTotal, totalHidden)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile */}
      <div className="divide-y divide-border md:hidden">
        {sorted.map((line, index) => (
          <div key={line.id} className="space-y-1 py-3 text-[length:var(--fs-sm)]">
            <p className="font-medium text-text-primary">
              {index + 1}. {line.service.name}
            </p>
            {line.note && <p className="whitespace-pre-line text-text-secondary">{line.note}</p>}
            <p className="text-text-secondary">
              {priceHidden
                ? `${HIDDEN_VALUE_MASK}/${line.unit} × `
                : line.unitPrice != null
                  ? `${formatCurrency(line.unitPrice)}/${line.unit} × `
                  : ""}
              {formatNumber(line.quantity)}
              {!priceHidden && line.unitPrice == null ? ` ${line.unit}` : ""}
              {line.duration != null ? ` × ${formatNumber(line.duration)} ${line.unit}` : ""}
            </p>
            {(totalHidden || line.lineTotal != null) && (
              <p className="text-right font-medium text-text-primary">{money(line.lineTotal, totalHidden)}</p>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

// ─── Khách hàng ───────────────────────────────────────────────────────────────
// Cùng bố cục với card "Thông tin hợp đồng" (ContractTab). Báo giá chỉ trả customer brief (tên) → có quyền
// customers.view thì tải thêm chi tiết KH để hiện MST / đại diện / địa chỉ…; không có quyền hoặc lỗi → chỉ hiện tên
function QuotationCustomerInfo({
  brief,
  detail,
  onOpenCustomer,
}: {
  brief: QuotationDetail["customer"];
  detail?: CustomerDetail;
  onOpenCustomer?: () => void;
}) {
  const isBusiness = brief.customerType === "business";
  const Icon = isBusiness ? Building2 : User;
  return (
    <div className="space-y-3">
      <InfoSectionTitle
        icon={<Icon size={13} className="shrink-0" />}
        action={
          onOpenCustomer && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onOpenCustomer}
              className="h-7 cursor-pointer px-2 text-xs text-primary hover:bg-primary-light hover:text-primary"
            >
              Xem khách hàng
            </Button>
          )
        }
      >
        {isBusiness ? "Khách hàng doanh nghiệp" : "Khách hàng cá nhân"}
      </InfoSectionTitle>
      {detail?.customerType === "business" ? (
        <div className="grid grid-cols-2 gap-x-8 gap-y-3">
          <InfoField label="Tên công ty" value={detail.internationalName} wide />
          <InfoField label="Mã số thuế" value={detail.taxCode} />
          <InfoField label="Người đại diện" value={detail.representative} />
          <InfoField label="Địa chỉ" value={detail.officeAddress || detail.taxAddress} wide />
        </div>
      ) : detail?.customerType === "individual" ? (
        <div className="grid grid-cols-2 gap-x-8 gap-y-3">
          <InfoField label="Họ tên" value={detail.fullName} wide />
          <InfoField label="Số CCCD" value={detail.nationalId} hiddenField={HIDDEN_FIELDS.customers.nationalId} />
          <InfoField
            label="Ngày cấp"
            value={formatIssueDate(detail.nationalIdIssueDate)}
            hiddenField={HIDDEN_FIELDS.customers.nationalIdIssueDate}
          />
          <InfoField label="Nơi cấp" value={detail.nationalIdIssuePlace} wide hiddenField={HIDDEN_FIELDS.customers.nationalIdIssuePlace} />
          <InfoField label="Quê quán" value={detail.hometown} wide hiddenField={HIDDEN_FIELDS.customers.hometown} />
          <InfoField
            label="Địa chỉ thường trú"
            value={detail.permanentAddress}
            wide
            hiddenField={HIDDEN_FIELDS.customers.permanentAddress}
          />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-x-8 gap-y-3">
          <InfoField label={isBusiness ? "Tên công ty" : "Họ tên"} value={brief.displayName} wide />
        </div>
      )}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function QuotationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const quotationId = id ?? "";
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { hasPermission, isFieldHidden } = usePermission();
  const totalsHidden = isFieldHidden(HIDDEN_FIELDS.quotations.totals);
  const canView = hasPermission("quotations.view");
  const canUpdate = hasPermission("quotations.update");
  const canDelete = hasPermission("quotations.delete");
  const canViewCustomer = hasPermission("customers.view");

  // Vừa soạn xong (navigate kèm state) → mở preview file vừa sinh
  const [previewOpen, setPreviewOpen] = useState(
    () => !!(location.state as { openPreview?: boolean } | null)?.openPreview,
  );
  const [editOpen, setEditOpen] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  // Mount lại dialog theo key mỗi lần mở → form lấy dữ liệu mới nhất
  const [dialogKey, setDialogKey] = useState(0);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const { data, isLoading, isError, error, isFetching, refetch } = useQuery({
    queryKey: QUERY_KEYS.quotations.detail(quotationId),
    queryFn: () => getQuotationById(quotationId),
    enabled: canView && !!quotationId,
    // Tự hiện lỗi / "không tìm thấy" ngay trong trang
    meta: { silentError: true },
  });
  const quotation = data?.data;
  // Có quyền nhưng báo giá ngoài phạm vi (docs-05122026, tính theo ngày tạo) → nút mờ + tooltip lý do
  const { updateScopeReason, deleteScopeReason } = useQuotationScope(quotation);

  // Chi tiết KH cho khối "Khách hàng" — lỗi thì im lặng, khối tự lùi về chỉ hiện tên
  const customerId = quotation?.customer.id;
  const { data: customerRes } = useQuery({
    queryKey: QUERY_KEYS.customers.detail(customerId ?? ""),
    queryFn: () => getCustomerById(customerId!),
    enabled: canViewCustomer && customerId != null,
    meta: { silentError: true },
  });
  const customerDetail = customerRes?.data;

  const deleteMutation = useMutation({
    mutationFn: () => deleteQuotation(quotationId),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: QUERY_KEYS.quotations.detail(quotationId) });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quotations.lists() });
      toast.success("Đã xóa báo giá");
      setDeleteOpen(false);
      navigate("/quotations");
    },
    onError: (err) => {
      toast.error(getServiceErrorMessage(err));
      setDeleteOpen(false);
    },
  });

  function closePreview() {
    setPreviewOpen(false);
    // Bỏ state để F5 không tự mở lại preview
    if (location.state) navigate(location.pathname, { replace: true, state: null });
  }

  function openEdit() {
    setDialogKey((k) => k + 1);
    setEditOpen(true);
  }

  function openGenerate() {
    setDialogKey((k) => k + 1);
    setGenerateOpen(true);
  }

  const backButton = (
    <button
      onClick={() => navigate("/quotations")}
      className="flex w-fit cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-[length:var(--fs-base)] text-text-secondary transition-colors hover:bg-primary-light hover:text-primary"
    >
      <ArrowLeft className="h-4 w-4" /> Danh sách báo giá
    </button>
  );

  if (!canView) {
    return (
      <div className="rounded-lg border border-border bg-bg-card">
        <EmptyState
          icon={<ShieldOff className="h-7 w-7 text-text-secondary" />}
          title="Không có quyền xem bảng báo giá"
          description="Liên hệ quản trị viên nếu bạn cần truy cập."
        />
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isError || !quotation) {
    const notFound =
      !quotationId ||
      getApiErrorStatus(error) === 404 ||
      getApiError(error).code === "QUOTATION_NOT_FOUND";
    return (
      <div>
        {backButton}
        <div className="mt-2 rounded-lg border border-border bg-bg-card">
          <EmptyState
            title={notFound ? "Không tìm thấy báo giá" : "Không tải được báo giá"}
            description={
              notFound ? "Báo giá không tồn tại hoặc đã bị xóa." : "Đã có lỗi khi tải dữ liệu, vui lòng thử lại."
            }
            action={
              notFound ? undefined : (
                <Button
                  size="sm"
                  variant="outline"
                  className="cursor-pointer"
                  disabled={isFetching}
                  onClick={() => refetch()}
                >
                  <RefreshCw className={`mr-1 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
                  Thử lại
                </Button>
              )
            }
          />
        </div>
      </div>
    );
  }

  const doc = quotation.document;

  return (
    <div>
      {backButton}

      {/* ── Header ── */}
      <div className="mt-2 rounded-lg border border-border bg-bg-card p-[var(--sp-card)] lg:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-primary-light">
              <FileSpreadsheet className="h-8 w-8 text-primary" />
            </div>
            <div className="min-w-0">
              <h1 className="mb-1 break-all text-[length:var(--fs-heading)] font-semibold text-text-primary">
                {quotation.quotationNumber}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-[length:var(--fs-sm)] text-text-secondary">
                <span>Ngày báo giá {formatDate(quotation.quotationDate)}</span>
                <QuotationFileChip hasFile={!!doc} fileOutdated={quotation.fileOutdated} />
              </div>
            </div>
          </div>
          {/* Sửa nằm ở header card "Thông tin báo giá" (giống card "Thông tin hợp đồng") */}
          {canDelete && (
            <div className="flex shrink-0 gap-2">
              <AppTooltip content={deleteScopeReason}>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!!deleteScopeReason}
                  onClick={() => setDeleteOpen(true)}
                  className="flex-1 cursor-pointer gap-1.5 text-error hover:bg-error hover:text-white sm:flex-none"
                >
                  <Trash2 size={14} />
                  Xóa
                </Button>
              </AppTooltip>
            </div>
          )}
        </div>
      </div>

      {/* ── Nội dung: 2 cột từ xl ── */}
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Trái — Thông tin. Cùng bố cục với card "Thông tin hợp đồng" (ContractTab) */}
        <div className="overflow-hidden rounded-lg border border-border bg-bg-card">
          <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
            <span className="font-medium text-text-primary">Thông tin báo giá</span>
            {canUpdate && (
              <AppTooltip content={updateScopeReason}>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!!updateScopeReason}
                  onClick={openEdit}
                  className="cursor-pointer"
                >
                  <Pencil size={14} />
                  Chỉnh sửa
                </Button>
              </AppTooltip>
            )}
          </div>
          <div className="p-5">
            <QuotationCustomerInfo
              brief={quotation.customer}
              detail={customerDetail}
              onOpenCustomer={
                canViewCustomer ? () => navigate(`/customers/${quotation.customer.id}`) : undefined
              }
            />

            <Separator className="my-4" />
            <InfoSectionTitle className="mb-3">Báo giá</InfoSectionTitle>
            <div className="grid grid-cols-2 gap-x-8 gap-y-3">
              <InfoField label="Ngày báo giá" value={formatDate(quotation.quotationDate)} />
              <InfoField label="Người tạo" value={quotation.createdBy?.fullName} hint={formatDateTime(quotation.createdAt)} />
              <InfoField label="Cập nhật lúc" value={formatDateTime(quotation.updatedAt)} />
              <InfoField label="Địa chỉ công trường" value={quotation.siteAddress} wide />
            </div>

            <Separator className="my-4" />
            <InfoSectionTitle className="mb-3">Dịch vụ</InfoSectionTitle>
            <div className="overflow-hidden rounded-lg border border-border px-3 md:px-0">
              <LineItemsTable lines={quotation.lineItems} />
            </div>

            {/* Tiền bị ẩn theo vai trò (quotations.totals) → BE trả null: hiện "******". Không bị ẩn mà null cả 3 thì bỏ khối */}
            {(totalsHidden || quotation.subtotal != null || quotation.taxAmount != null || quotation.totalAmount != null) && (
              <div className="ml-auto mt-4 max-w-sm space-y-1.5 rounded-lg bg-primary-light px-4 py-3 text-[length:var(--fs-sm)]">
                {(totalsHidden || quotation.subtotal != null) && (
                  <div className="flex justify-between text-text-secondary">
                    <span>Tạm tính</span>
                    <span className="font-medium text-text-primary">{totalsHidden ? HIDDEN_VALUE_MASK : formatMoney(quotation.subtotal)}</span>
                  </div>
                )}
                {(totalsHidden || quotation.taxAmount != null) && (
                  <div className="flex justify-between text-text-secondary">
                    <span>VAT{quotation.vatRate != null ? ` ${formatNumber(quotation.vatRate)}%` : ""}</span>
                    <span className="font-medium text-text-primary">{totalsHidden ? HIDDEN_VALUE_MASK : formatMoney(quotation.taxAmount)}</span>
                  </div>
                )}
                {(totalsHidden || quotation.totalAmount != null) && (
                  <div
                    className={cn(
                      "flex items-center justify-between",
                      (totalsHidden || quotation.subtotal != null || quotation.taxAmount != null) && "border-t border-primary/15 pt-1.5",
                    )}
                  >
                    <span className="font-medium text-text-primary">Tổng cộng</span>
                    <span className="text-base font-semibold text-primary">{totalsHidden ? HIDDEN_VALUE_MASK : formatMoney(quotation.totalAmount)}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Phải — File + link công khai */}
        <div className="flex flex-col gap-4">
          <div className="overflow-hidden rounded-lg border border-border bg-bg-card">
            <div className={cardHeader}>
              <h2 className={cardTitle}>File báo giá</h2>
              {canUpdate && doc && (
                <AppTooltip content={updateScopeReason}>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!!updateScopeReason}
                    onClick={openGenerate}
                    className="cursor-pointer gap-1.5 hover:bg-primary-light hover:text-primary"
                  >
                    <RefreshCw size={14} />
                    Sinh lại file
                  </Button>
                </AppTooltip>
              )}
            </div>
            <div className="space-y-3 p-5">
              {quotation.fileOutdated && doc && (
                <div className="flex flex-col gap-2 rounded-lg border border-warning/30 bg-warning-light px-3 py-2.5 text-[length:var(--fs-sm)] text-warning sm:flex-row sm:items-center sm:justify-between">
                  <p className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    Báo giá đã sửa sau lần sinh file gần nhất. File chưa cập nhật.
                  </p>
                  {canUpdate && (
                    <AppTooltip content={updateScopeReason}>
                      <Button
                        size="sm"
                        disabled={!!updateScopeReason}
                        onClick={openGenerate}
                        className="shrink-0 cursor-pointer gap-1.5 bg-warning text-white hover:bg-warning/90"
                      >
                        <RefreshCw size={14} />
                        Sinh lại file
                      </Button>
                    </AppTooltip>
                  )}
                </div>
              )}

              {doc ? (
                <>
                  <FileCard
                    fileName={doc.fileName}
                    url={doc.sasUrl}
                    documentId={doc.id}
                    fileSize={doc.fileSizeKb * 1024}
                  />
                  <p className="flex flex-wrap items-center gap-1.5 text-[length:var(--fs-sm)] text-text-secondary">
                    <span>Sinh lúc {formatDateTime(quotation.fileGeneratedAt)}</span>
                    {quotation.template && (
                      <>
                        <span>· Mẫu: {quotation.template.name}</span>
                        {quotation.template.isDeleted && (
                          <span className="rounded-full bg-error-light px-2 py-0.5 text-[10px] font-medium text-error">
                            Mẫu đã xóa
                          </span>
                        )}
                      </>
                    )}
                  </p>
                </>
              ) : (
                <EmptyState
                  title="Chưa có file"
                  description="Báo giá chưa sinh được file Word."
                  action={
                    canUpdate ? (
                      <AppTooltip content={updateScopeReason}>
                        <Button
                          size="sm"
                          disabled={!!updateScopeReason}
                          onClick={openGenerate}
                          className="cursor-pointer gap-1.5"
                        >
                          <FilePlus2 size={14} />
                          Sinh file
                        </Button>
                      </AppTooltip>
                    ) : undefined
                  }
                />
              )}
            </div>
          </div>

          {doc && (canUpdate || quotation.shareLink) && (
            <ShareLinkCard quotation={quotation} canUpdate={canUpdate} disabledReason={updateScopeReason} />
          )}
        </div>
      </div>

      {canUpdate && (
        <>
          <QuotationFormDialog
            key={`edit-${dialogKey}`}
            open={editOpen}
            onOpenChange={setEditOpen}
            quotation={quotation}
          />
          <GenerateFileDialog
            key={`generate-${dialogKey}`}
            open={generateOpen}
            onOpenChange={setGenerateOpen}
            quotation={quotation}
            onGenerated={(detail: QuotationDetail) => detail.document && setPreviewOpen(true)}
          />
        </>
      )}

      <ConfirmModal
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Xóa báo giá"
        description={`Xóa báo giá ${quotation.quotationNumber}? Báo giá sẽ biến mất khỏi danh sách và link công khai ngừng hoạt động.`}
        confirmLabel="Xóa báo giá"
        variant="danger"
        loading={deleteMutation.isPending}
        onConfirm={() => deleteMutation.mutate()}
      />

      {previewOpen && doc && (
        <PreviewModal open onClose={closePreview} url={doc.sasUrl} fileName={doc.fileName} />
      )}
    </div>
  );
}
