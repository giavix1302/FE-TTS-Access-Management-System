import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  BookOpenText,
  Building2,
  Download,
  Eye,
  FileText,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  ShieldOff,
  Trash2,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DataTable } from "@/components/shared/DataTable";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { PreviewModal } from "@/components/shared/FileCard";
import {
  deleteQuotationTemplate,
  getQuotationTemplates,
  previewQuotationTemplate,
} from "@/api/quotation-templates.api";
import { getServiceErrorMessage } from "@/constants/serviceErrors";
import { usePermission } from "@/hooks/usePermission";
import { downloadFile, getFreshDocumentUrl } from "@/utils/documentFile";
import { formatDateTime } from "@/utils/format";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { QuotationCustomerType, QuotationTemplate } from "@/types/quotation.types";
import { TemplateFormDialog } from "@/pages/quotation-templates/components/TemplateFormDialog";
import { TemplateGuideDialog } from "@/pages/quotation-templates/components/TemplateGuideDialog";

const CUSTOMER_TYPE_PREVIEW_LABEL: Record<QuotationCustomerType, string> = {
  business: "Khách doanh nghiệp",
  individual: "Khách cá nhân",
};

const iconButton =
  "cursor-pointer rounded-md p-1.5 text-text-secondary transition-colors hover:bg-primary-light hover:text-primary disabled:cursor-not-allowed disabled:opacity-50";

export default function QuotationTemplatesPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = usePermission();
  const canManage = hasPermission("quotation_templates.manage");

  const [formOpen, setFormOpen] = useState(false);
  // Mount lại form theo key mỗi lần mở → defaultValues luôn lấy theo mẫu đang chọn
  const [formKey, setFormKey] = useState(0);
  const [editTarget, setEditTarget] = useState<QuotationTemplate | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<QuotationTemplate | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ url: string; fileName: string } | null>(null);

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: QUERY_KEYS.quotationTemplates.list(),
    queryFn: getQuotationTemplates,
    enabled: canManage,
  });
  const templates = data?.data ?? [];

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteQuotationTemplate(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quotationTemplates.all });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quotations.all });
      toast.success("Đã xóa mẫu báo giá");
      setDeleteTarget(null);
    },
    onError: (err) => {
      toast.error(getServiceErrorMessage(err));
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quotationTemplates.all });
    },
  });

  // Sinh file xem thử với dữ liệu mẫu (vài giây) → mở preview bằng sasUrl của file tạm
  async function handlePreview(template: QuotationTemplate, customerType: QuotationCustomerType) {
    if (previewingId !== null) return;
    setPreviewingId(template.id);
    try {
      const doc = await previewQuotationTemplate(template.id, customerType);
      setPreview({ url: doc.sasUrl, fileName: doc.fileName });
    } catch (err) {
      toast.error(getServiceErrorMessage(err));
    } finally {
      setPreviewingId(null);
    }
  }

  async function handleDownload(template: QuotationTemplate) {
    if (!template.document) return;
    setDownloadingId(template.id);
    try {
      const url = await getFreshDocumentUrl(template.document);
      await downloadFile(url, template.document.fileName);
    } catch {
      toast.error("Không lấy được link tải file mẫu");
    } finally {
      setDownloadingId(null);
    }
  }

  function openCreate() {
    setEditTarget(null);
    setFormKey((k) => k + 1);
    setFormOpen(true);
  }

  function openEdit(template: QuotationTemplate) {
    setEditTarget(template);
    setFormKey((k) => k + 1);
    setFormOpen(true);
  }

  function handleCreated(template: QuotationTemplate) {
    toast.info("Nên xem thử file sinh ra để kiểm tra mẫu", {
      action: { label: "Xem thử", onClick: () => handlePreview(template, "business") },
      duration: 8000,
    });
  }

  if (!canManage) {
    return (
      <div className="rounded-lg border border-border bg-bg-card">
        <EmptyState
          icon={<ShieldOff className="h-7 w-7 text-text-secondary" />}
          title="Không có quyền quản lý mẫu báo giá"
          description="Liên hệ quản trị viên nếu bạn cần truy cập."
        />
      </div>
    );
  }

  // ─── Thao tác — dùng chung cho bảng và thẻ mobile ─────────────────────────────
  function renderActions(t: QuotationTemplate) {
    const previewing = previewingId === t.id;
    return (
      <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        <DropdownMenu>
          <AppTooltip content="Xem thử">
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Xem thử"
                disabled={previewingId !== null}
                className={iconButton}
              >
                {previewing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
              </button>
            </DropdownMenuTrigger>
          </AppTooltip>
          <DropdownMenuContent align="end">
            {(["business", "individual"] as const).map((type) => (
              <DropdownMenuItem
                key={type}
                className="cursor-pointer gap-2"
                onClick={() => handlePreview(t, type)}
              >
                {type === "business" ? <Building2 className="h-4 w-4" /> : <User className="h-4 w-4" />}
                {CUSTOMER_TYPE_PREVIEW_LABEL[type]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {/* Mẫu không có file: nút mờ + lý do, không ẩn */}
          <AppTooltip content={t.document ? "Tải file mẫu" : "Mẫu chưa có file"}>
            <button
              type="button"
              aria-label="Tải file mẫu"
              disabled={!t.document || downloadingId === t.id}
              onClick={() => handleDownload(t)}
              className={iconButton}
            >
              {downloadingId === t.id ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
            </button>
          </AppTooltip>
        <AppTooltip content="Sửa">
          <button type="button" aria-label="Sửa mẫu" onClick={() => openEdit(t)} className={iconButton}>
            <Pencil className="h-4 w-4" />
          </button>
        </AppTooltip>
        <AppTooltip content="Xóa">
          <button
            type="button"
            aria-label="Xóa mẫu"
            onClick={() => setDeleteTarget(t)}
            className="cursor-pointer rounded-md p-1.5 text-text-secondary transition-colors hover:bg-error hover:text-white"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </AppTooltip>
      </div>
    );
  }

  function renderPlaceholderCount(t: QuotationTemplate) {
    return (
      <AppTooltip
        content={
          t.placeholders.length > 0 ? (
            <div className="max-w-xs space-y-0.5 font-mono text-[11px]">
              {t.placeholders.map((p) => (
                <div key={p}>{`{{${p}}}`}</div>
              ))}
            </div>
          ) : undefined
        }
      >
        <span className="inline-flex cursor-default items-center rounded-full bg-primary-light px-2.5 py-0.5 text-[length:var(--fs-sm)] font-medium text-primary">
          {t.placeholders.length} biến
        </span>
      </AppTooltip>
    );
  }

  const columns: ColumnDef<QuotationTemplate>[] = [
    {
      id: "name",
      header: "Tên mẫu",
      size: 260,
      cell: ({ row }) => (
        <div className="flex min-w-0 items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-primary" />
          <AppTooltip content={row.original.name} onlyWhenTruncated>
            <span className="truncate font-medium text-text-primary">{row.original.name}</span>
          </AppTooltip>
        </div>
      ),
    },
    {
      id: "description",
      header: "Mô tả",
      cell: ({ row }) =>
        row.original.description ? (
          <AppTooltip content={row.original.description} onlyWhenTruncated>
            <p className="truncate text-text-secondary">{row.original.description}</p>
          </AppTooltip>
        ) : (
          <span className="text-text-disabled">—</span>
        ),
    },
    { id: "placeholders", header: "Số biến", size: 110, cell: ({ row }) => renderPlaceholderCount(row.original) },
    {
      id: "updatedAt",
      header: "Cập nhật lúc",
      size: 160,
      cell: ({ row }) => <span className="text-text-secondary">{formatDateTime(row.original.updatedAt)}</span>,
    },
    {
      id: "createdBy",
      header: "Người tạo",
      size: 170,
      cell: ({ row }) => (
        <span className="text-text-secondary">{row.original.createdBy?.fullName ?? "—"}</span>
      ),
    },
    { id: "actions", header: "", size: 160, cell: ({ row }) => renderActions(row.original) },
  ];

  const addButton = (
    <Button
      onClick={openCreate}
      className="h-auto cursor-pointer rounded-lg border-0 bg-primary px-3 py-1.5 text-[length:var(--fs-sm)] text-white shadow-sm hover:bg-primary-dark sm:px-4 sm:py-2 sm:text-[length:var(--fs-base)]"
    >
      <Plus size={16} />
      Thêm mẫu
    </Button>
  );

  const retryButton = (
    <Button size="sm" variant="outline" className="cursor-pointer" disabled={isFetching} onClick={() => refetch()}>
      <RefreshCw className={`mr-1 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
      Thử lại
    </Button>
  );

  return (
    <div className="flex flex-col gap-3 lg:gap-4">
      <PageHeader
        title="Mẫu báo giá"
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => setGuideOpen(true)}
              className="h-auto cursor-pointer gap-1.5 px-3 py-1.5 text-[length:var(--fs-sm)] hover:bg-primary-light hover:text-primary sm:py-2"
            >
              <BookOpenText size={16} />
              <span className="hidden sm:inline">Hướng dẫn soạn mẫu</span>
              <span className="sm:hidden">Hướng dẫn</span>
            </Button>
            {addButton}
          </>
        }
      />

      <div className="rounded-lg border border-border bg-bg-card p-3 shadow-card">
        <div className="hidden sm:block">
          <DataTable
            columns={columns}
            data={templates}
            loading={isLoading}
            noWrap
            minTableWidth={1000}
            emptyTitle={isError ? "Không tải được danh sách mẫu" : "Chưa có mẫu báo giá"}
            emptyDescription={
              isError
                ? "Đã có lỗi khi tải dữ liệu, vui lòng thử lại"
                : "Tải lên file Word có các biến {{...}} để bắt đầu soạn báo giá"
            }
            emptyAction={isError ? retryButton : addButton}
          />
        </div>

        {/* Thẻ — mobile */}
        <div className="flex flex-col gap-3 sm:hidden">
          {isLoading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="space-y-2 rounded-xl border border-border p-4">
                <div className="h-4 w-2/3 animate-pulse rounded bg-bg-page" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-bg-page" />
              </div>
            ))
          ) : templates.length === 0 ? (
            <EmptyState
              title={isError ? "Không tải được danh sách mẫu" : "Chưa có mẫu báo giá"}
              action={isError ? retryButton : addButton}
            />
          ) : (
            templates.map((t) => (
              <div key={t.id} className="space-y-2 rounded-xl border border-border p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-text-primary">{t.name}</p>
                    {t.description && (
                      <p className="mt-0.5 line-clamp-2 text-[length:var(--fs-sm)] text-text-secondary">
                        {t.description}
                      </p>
                    )}
                  </div>
                  {renderPlaceholderCount(t)}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 truncate text-[length:var(--fs-sm)] text-text-secondary">
                    {formatDateTime(t.updatedAt)}
                    {t.createdBy?.fullName ? ` · ${t.createdBy.fullName}` : ""}
                  </p>
                  {renderActions(t)}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <TemplateFormDialog
        key={formKey}
        open={formOpen}
        onOpenChange={setFormOpen}
        editTarget={editTarget}
        templates={templates}
        onCreated={handleCreated}
      />

      <TemplateGuideDialog open={guideOpen} onOpenChange={setGuideOpen} />

      <ConfirmModal
        open={!!deleteTarget}
        onOpenChange={(v) => !v && setDeleteTarget(null)}
        title="Xóa mẫu báo giá"
        description={
          deleteTarget
            ? `Xóa mẫu “${deleteTarget.name}”? Các báo giá đã tạo vẫn giữ file; khi sinh lại file sẽ phải chọn mẫu khác.`
            : undefined
        }
        confirmLabel="Xóa mẫu"
        variant="danger"
        loading={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
      />

      {preview && (
        <PreviewModal
          open
          onClose={() => setPreview(null)}
          url={preview.url}
          fileName={preview.fileName}
        />
      )}
    </div>
  );
}
