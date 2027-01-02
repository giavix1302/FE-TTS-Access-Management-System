import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Loader2, Pencil, RefreshCw, ShieldOff, Trash2, Wallet } from "lucide-react";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import { EmptyState } from "@/components/shared/EmptyState";
import { FileCard, PreviewModal } from "@/components/shared/FileCard";
import { InfoField, InfoSectionTitle } from "@/components/shared/InfoField";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { deleteExpense, getExpenseById } from "@/api/expenses.api";
import { usePermission } from "@/hooks/usePermission";
import { ExpenseCategoryChips } from "@/pages/expenses/components/ExpenseCategoryChips";
import { ExpenseFormDialog } from "@/pages/expenses/components/ExpenseFormDialog";
import { getApiError, getApiErrorMessage, getApiErrorStatus } from "@/utils/apiError";
import { getFreshDocumentUrl, isTempUrlExpired } from "@/utils/documentFile";
import { formatCurrency, formatDate, formatDateTime } from "@/utils/format";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { ExpenseDetail, ExpenseFile } from "@/types/expense.types";

function FileSection({ title, files }: { title: string; files: ExpenseFile[] }) {
  return (
    <div className="space-y-2">
      <InfoSectionTitle>
        {title} ({files.length})
      </InfoSectionTitle>
      {files.length === 0 ? (
        <p className="text-[length:var(--fs-sm)] text-text-secondary">Không có file</p>
      ) : (
        files.map((f) => (
          <FileCard key={f.id} documentId={f.id} fileName={f.fileName} url={f.sasUrl} fileSize={f.fileSizeKb * 1024} />
        ))
      )}
    </div>
  );
}

export default function ExpenseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const expenseId = id ?? "";
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = usePermission();
  const canView = hasPermission("expenses.view");
  // Đã xem được khoản thì sửa / xóa chỉ phụ thuộc quyền
  const canUpdate = hasPermission("expenses.update");
  const canDelete = hasPermission("expenses.delete");

  // Bản vừa tải lại khi bấm Sửa; có = form đang mở
  const [editing, setEditing] = useState<ExpenseDetail | null>(null);
  const [openingEdit, setOpeningEdit] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [preview, setPreview] = useState<{ url: string; fileName: string } | null>(null);

  const { data, isLoading, isError, error, isFetching, refetch } = useQuery({
    queryKey: QUERY_KEYS.expenses.detail(expenseId),
    queryFn: () => getExpenseById(expenseId),
    enabled: canView && !!expenseId,
    // Tự hiện lỗi / "không tìm thấy" ngay trong trang
    meta: { silentError: true },
  });
  const expense = data?.data;

  const deleteMutation = useMutation({
    mutationFn: () => deleteExpense(expenseId),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: QUERY_KEYS.expenses.detail(expenseId) });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.expenses.lists() });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard.charts });
      toast.success("Đã xóa khoản chi");
      navigate("/expenses");
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err));
      setDeleteOpen(false);
      if (getApiError(err).code === "EXPENSE_NOT_FOUND") {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.expenses.all });
      }
    },
  });

  // Tải lại trước khi mở form: danh sách file gửi lên là thay cả danh sách nên phải soạn trên bản mới nhất,
  // và link ảnh (~1 giờ) có thể đã hết hạn
  async function openEdit() {
    setOpeningEdit(true);
    const res = await refetch();
    setOpeningEdit(false);
    if (res.isError || !res.data) toast.error(getApiErrorMessage(res.error, "Không tải được khoản chi"));
    else setEditing(res.data.data);
  }

  async function openImage(file: ExpenseFile) {
    try {
      setPreview({ url: await getFreshDocumentUrl(file), fileName: file.fileName });
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Không lấy được link xem ảnh"));
    }
  }

  const backButton = (
    <button
      type="button"
      onClick={() => navigate("/expenses")}
      className="flex w-fit cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-[length:var(--fs-base)] text-text-secondary transition-colors hover:bg-primary-light hover:text-primary"
    >
      <ArrowLeft className="h-4 w-4" /> Danh sách chi phí
    </button>
  );

  if (!canView) {
    return (
      <div className="rounded-lg border border-border bg-bg-card">
        <EmptyState
          icon={<ShieldOff className="h-7 w-7 text-text-secondary" />}
          title="Không có quyền xem chi phí"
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

  const notFound = getApiErrorStatus(error) === 404;
  // Tải lại nền lỗi mạng thì vẫn giữ dữ liệu đang có; 404 = vừa bị xóa / hết quyền xem → không hiện bản cũ nữa
  if (!expense || (isError && notFound)) {
    return (
      <div>
        {backButton}
        <div className="mt-2 rounded-lg border border-border bg-bg-card">
          <EmptyState
            title={notFound ? "Không tìm thấy khoản chi" : "Không tải được khoản chi"}
            description={
              notFound
                ? "Khoản chi không tồn tại, đã bị xóa hoặc bạn không được xem."
                : "Đã có lỗi khi tải dữ liệu, vui lòng thử lại."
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

  return (
    <div>
      {backButton}

      <div className="mt-2 rounded-lg border border-border bg-bg-card p-[var(--sp-card)] lg:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-primary-light">
              <Wallet className="h-8 w-8 text-primary" />
            </div>
            <div className="min-w-0">
              <h1 className="mb-1 break-words text-[length:var(--fs-heading)] font-semibold text-text-primary">
                {expense.name}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-[length:var(--fs-sm)] text-text-secondary">
                <span className="text-[length:var(--fs-base)] font-semibold text-primary">
                  {formatCurrency(expense.amount)}
                </span>
                <span>Ngày chi {formatDate(expense.expenseDate)}</span>
              </div>
            </div>
          </div>
          {canDelete && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteOpen(true)}
              className="shrink-0 cursor-pointer gap-1.5 text-error hover:bg-error hover:text-white"
            >
              <Trash2 size={14} />
              Xóa
            </Button>
          )}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <div className="rounded-lg border border-border bg-bg-card">
          <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
            <span className="font-medium text-text-primary">Thông tin khoản chi</span>
            {canUpdate && (
              <Button variant="outline" size="sm" disabled={openingEdit} onClick={openEdit} className="cursor-pointer">
                {openingEdit ? <Loader2 size={14} className="animate-spin" /> : <Pencil size={14} />}
                Chỉnh sửa
              </Button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-x-8 gap-y-3 p-5">
            <InfoField
              label="Loại chi phí"
              wide
              value={
                <span className="flex flex-wrap items-center gap-1.5">
                  {expense.category.name}
                  <ExpenseCategoryChips category={expense.category} />
                </span>
              }
            />
            <InfoField label="Số tiền" value={formatCurrency(expense.amount)} />
            <InfoField label="Ngày chi" value={formatDate(expense.expenseDate)} />
            <InfoField
              label="Người khai"
              value={expense.createdBy?.fullName}
              hint={formatDateTime(expense.createdAt)}
            />
            <InfoField label="Cập nhật lúc" value={formatDateTime(expense.updatedAt)} />
            <InfoField
              label="Ghi chú"
              wide
              value={expense.note && <span className="whitespace-pre-line">{expense.note}</span>}
            />
          </div>
        </div>

        <div className="rounded-lg border border-border bg-bg-card">
          <div className="border-b border-border px-5 py-3">
            <span className="font-medium text-text-primary">File đính kèm</span>
          </div>
          <div className="space-y-5 p-5">
            <div className="space-y-2">
              <InfoSectionTitle>Hình ảnh ({expense.images.length})</InfoSectionTitle>
              {expense.images.length === 0 ? (
                <p className="text-[length:var(--fs-sm)] text-text-secondary">Không có ảnh</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {expense.images.map((img) => (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() => void openImage(img)}
                      aria-label={`Xem ảnh ${img.fileName}`}
                      className="h-24 w-24 cursor-pointer overflow-hidden rounded-md border border-border bg-bg-page hover:ring-2 hover:ring-primary"
                    >
                      <img
                        src={img.sasUrl}
                        alt={img.fileName}
                        loading="lazy"
                        className="h-full w-full object-cover"
                        onError={() => {
                          if (isTempUrlExpired(img.sasExpiresAt)) void refetch();
                        }}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
            <FileSection title="Hóa đơn" files={expense.invoiceFiles} />
            <FileSection title="Hợp đồng" files={expense.contractFiles} />
          </div>
        </div>
      </div>

      {editing && <ExpenseFormDialog expense={editing} onClose={() => setEditing(null)} />}
      {preview && (
        <PreviewModal open onClose={() => setPreview(null)} url={preview.url} fileName={preview.fileName} />
      )}
      <ConfirmModal
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Xóa khoản chi?"
        description={`Khoản chi “${expense.name}” (${formatCurrency(expense.amount)}) sẽ bị xóa khỏi danh sách.`}
        confirmLabel="Xóa khoản chi"
        variant="danger"
        loading={deleteMutation.isPending}
        onConfirm={() => deleteMutation.mutate()}
      />
    </div>
  );
}
