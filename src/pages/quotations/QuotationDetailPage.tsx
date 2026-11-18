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
  MapPin,
  Pencil,
  RefreshCw,
  ShieldOff,
  Trash2,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shared/EmptyState";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import { FileCard, PreviewModal } from "@/components/shared/FileCard";
import { deleteQuotation, getQuotationById } from "@/api/quotations.api";
import { getCustomerTypeBadge } from "@/constants/customerType";
import { getServiceErrorMessage } from "@/constants/serviceErrors";
import { usePermission } from "@/hooks/usePermission";
import { getApiError, getApiErrorStatus } from "@/utils/apiError";
import { formatCurrency, formatDate, formatDateTime } from "@/utils/format";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { QuotationDetail, QuotationLineItem } from "@/types/quotation.types";
import { QuotationFileChip } from "./components/QuotationFileChip";
import { QuotationFormDialog } from "./components/QuotationFormDialog";
import { GenerateFileDialog } from "./components/GenerateFileDialog";
import { ShareLinkCard } from "./components/ShareLinkCard";

const cardHeader = "flex items-center justify-between gap-2 border-b border-border px-5 py-3";
const cardTitle = "text-[length:var(--fs-base)] font-semibold text-text-primary";

function formatNumber(value: number) {
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(value);
}

// ─── Bảng dòng dịch vụ ────────────────────────────────────────────────────────
function LineItemsTable({ lines }: { lines: QuotationLineItem[] }) {
  const sorted = [...lines].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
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
                  {formatCurrency(line.unitPrice)}
                  <span className="text-text-secondary">/{line.unit}</span>
                </td>
                <td className="px-3 py-2.5 text-right text-text-primary">{formatNumber(line.quantity)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right text-text-primary">
                  {line.duration != null ? `${formatNumber(line.duration)} ${line.unit}` : "—"}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right font-medium text-text-primary">
                  {formatCurrency(line.lineTotal)}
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
              {formatCurrency(line.unitPrice)}/{line.unit} × {formatNumber(line.quantity)}
              {line.duration != null ? ` × ${formatNumber(line.duration)} ${line.unit}` : ""}
            </p>
            <p className="text-right font-medium text-text-primary">{formatCurrency(line.lineTotal)}</p>
          </div>
        ))}
      </div>
    </>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function QuotationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const quotationId = Number(id);
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { hasPermission } = usePermission();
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
    enabled: canView && Number.isFinite(quotationId),
    // Tự hiện lỗi / "không tìm thấy" ngay trong trang
    meta: { silentError: true },
  });
  const quotation = data?.data;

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
      !Number.isFinite(quotationId) ||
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

  const customerBadge = getCustomerTypeBadge(quotation.customer.customerType);
  const CustomerIcon = quotation.customer.customerType === "business" ? Building2 : User;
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
          {(canUpdate || canDelete) && (
            <div className="flex shrink-0 gap-2">
              {canUpdate && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={openEdit}
                  className="flex-1 cursor-pointer gap-1.5 hover:bg-primary-light hover:text-primary sm:flex-none"
                >
                  <Pencil size={14} />
                  Sửa
                </Button>
              )}
              {canDelete && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setDeleteOpen(true)}
                  className="flex-1 cursor-pointer gap-1.5 text-error hover:bg-error hover:text-white sm:flex-none"
                >
                  <Trash2 size={14} />
                  Xóa
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── Nội dung: 2 cột từ xl ── */}
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Trái — Thông tin */}
        <div className="overflow-hidden rounded-lg border border-border bg-bg-card">
          <div className={cardHeader}>
            <h2 className={cardTitle}>Thông tin báo giá</h2>
          </div>
          <div className="space-y-4 p-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <p className="text-[length:var(--fs-sm)] text-text-secondary">Khách hàng</p>
                <div className="flex flex-wrap items-center gap-2">
                  <CustomerIcon className="h-4 w-4 shrink-0 text-text-secondary" />
                  {canViewCustomer ? (
                    <button
                      type="button"
                      onClick={() => navigate(`/customers/${quotation.customer.id}`)}
                      className="cursor-pointer text-left font-medium text-text-primary hover:text-primary hover:underline"
                    >
                      {quotation.customer.displayName}
                    </button>
                  ) : (
                    <span className="font-medium text-text-primary">{quotation.customer.displayName}</span>
                  )}
                  <span className={`rounded-full px-2 py-0.5 text-[10px] ${customerBadge.className}`}>
                    {customerBadge.label}
                  </span>
                </div>
              </div>
              <div className="space-y-1">
                <p className="text-[length:var(--fs-sm)] text-text-secondary">Địa điểm công trường</p>
                <p className="flex items-start gap-1.5 text-text-primary">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-text-secondary" />
                  <span className="break-words">{quotation.siteAddress}</span>
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-[length:var(--fs-sm)] text-text-secondary">Người tạo</p>
                <p className="text-text-primary">
                  {quotation.createdBy?.fullName ?? "—"}
                  <span className="text-text-secondary"> · {formatDateTime(quotation.createdAt)}</span>
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-[length:var(--fs-sm)] text-text-secondary">Cập nhật lúc</p>
                <p className="text-text-primary">{formatDateTime(quotation.updatedAt)}</p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium uppercase tracking-wide text-text-primary">Dịch vụ</p>
              <div className="overflow-hidden rounded-lg border border-border px-3 md:px-0">
                <LineItemsTable lines={quotation.lineItems} />
              </div>
            </div>

            <div className="ml-auto max-w-sm space-y-1.5 rounded-lg bg-primary-light px-4 py-3 text-[length:var(--fs-sm)]">
              <div className="flex justify-between text-text-secondary">
                <span>Tạm tính</span>
                <span className="font-medium text-text-primary">{formatCurrency(quotation.subtotal)}</span>
              </div>
              <div className="flex justify-between text-text-secondary">
                <span>VAT {formatNumber(quotation.vatRate)}%</span>
                <span className="font-medium text-text-primary">{formatCurrency(quotation.taxAmount)}</span>
              </div>
              <div className="flex items-center justify-between border-t border-primary/15 pt-1.5">
                <span className="font-medium text-text-primary">Tổng cộng</span>
                <span className="text-base font-semibold text-primary">{formatCurrency(quotation.totalAmount)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Phải — File + link công khai */}
        <div className="flex flex-col gap-4">
          <div className="overflow-hidden rounded-lg border border-border bg-bg-card">
            <div className={cardHeader}>
              <h2 className={cardTitle}>File báo giá</h2>
              {canUpdate && doc && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={openGenerate}
                  className="cursor-pointer gap-1.5 hover:bg-primary-light hover:text-primary"
                >
                  <RefreshCw size={14} />
                  Sinh lại file
                </Button>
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
                    <Button
                      size="sm"
                      onClick={openGenerate}
                      className="shrink-0 cursor-pointer gap-1.5 bg-warning text-white hover:bg-warning/90"
                    >
                      <RefreshCw size={14} />
                      Sinh lại file
                    </Button>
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
                      <Button size="sm" onClick={openGenerate} className="cursor-pointer gap-1.5">
                        <FilePlus2 size={14} />
                        Sinh file
                      </Button>
                    ) : undefined
                  }
                />
              )}
            </div>
          </div>

          {doc && (canUpdate || quotation.shareLink) && (
            <ShareLinkCard quotation={quotation} canUpdate={canUpdate} />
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
