import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { CurrencyInput } from "@/components/shared/CurrencyInput";
import { DatePicker } from "@/components/shared/DatePicker";
import {
  MobileSheetBody,
  MobileSheetContent,
  MobileSheetDialog,
  MobileSheetFooter,
  MobileSheetHeader,
  MobileSheetTitle,
} from "@/components/shared/MobileSheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { createExpense, getExpenseCategories, updateExpense, uploadExpenseFiles } from "@/api/expenses.api";
import {
  EXPENSE_FILE_CONFIG,
  EXPENSE_FILE_FIELDS,
  EXPENSE_MAX_FILES,
  EXPENSE_NAME_MAX,
  EXPENSE_NOTE_MAX,
} from "@/constants/expense";
import { usePermission } from "@/hooks/usePermission";
import { ExpenseFilePicker, type ExpenseFileDraft } from "@/pages/expenses/components/ExpenseFilePicker";
import { applyApiErrors, getApiError, getApiErrorMessage, isConcurrentUpdateError } from "@/utils/apiError";
import { validateUploadFile } from "@/utils/fileValidation";
import { toDateOnly, todayInVietnam } from "@/utils/format";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type {
  CreateExpenseInput,
  ExpenseDetail,
  ExpenseFile,
  ExpenseFileField,
  UpdateExpenseInput,
} from "@/types/expense.types";

const expenseSchema = z.object({
  categoryId: z.string().min(1, "Vui lòng chọn loại chi phí"),
  name: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập tên chi phí")
    .max(EXPENSE_NAME_MAX, `Tối đa ${EXPENSE_NAME_MAX} ký tự`),
  amount: z.number({ error: "Vui lòng nhập số tiền" }).positive("Số tiền phải lớn hơn 0"),
  expenseDate: z
    .string()
    .min(1, "Vui lòng chọn ngày chi")
    .refine((v) => v <= todayInVietnam(), "Ngày chi không được ở tương lai"),
  note: z.string().trim().max(EXPENSE_NOTE_MAX, `Tối đa ${EXPENSE_NOTE_MAX} ký tự`),
});
type ExpenseForm = z.infer<typeof expenseSchema>;

const FORM_FIELDS = ["categoryId", "name", "amount", "expenseDate", "note"];

type FileDrafts = Record<ExpenseFileField, ExpenseFileDraft[]>;

const toDraft = (doc: ExpenseFile): ExpenseFileDraft => ({
  key: doc.id,
  documentId: doc.id,
  fileName: doc.fileName,
  previewUrl: doc.sasUrl,
  status: "done",
});

const initialDrafts = (expense?: ExpenseDetail): FileDrafts => ({
  imageIds: (expense?.images ?? []).map(toDraft),
  invoiceFileIds: (expense?.invoiceFiles ?? []).map(toDraft),
  contractFileIds: (expense?.contractFiles ?? []).map(toDraft),
});

const idsOf = (drafts: ExpenseFileDraft[]) => drafts.flatMap((d) => (d.documentId ? [d.documentId] : []));

/** Thêm / sửa khoản chi. Cha chỉ mount khi mở → đóng là mất hết state, không cần reset tay */
export function ExpenseFormDialog({ expense, onClose }: { expense?: ExpenseDetail; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { hasPermission } = usePermission();
  const canManageCategories = hasPermission("expense_categories.manage");
  const isEdit = !!expense;

  // Giá trị lúc mở form: so với nó để chỉ gửi phần đã đổi (dữ liệu nền có thể tải lại khi form đang mở)
  const [initial] = useState(() => ({
    values: {
      categoryId: expense?.category.id ?? "",
      name: expense?.name ?? "",
      amount: expense?.amount,
      expenseDate: toDateOnly(expense?.expenseDate) ?? todayInVietnam(),
      note: expense?.note ?? "",
    },
    files: initialDrafts(expense),
  }));
  const [files, setFiles] = useState<FileDrafts>(initial.files);
  const [fileErrors, setFileErrors] = useState<Partial<Record<ExpenseFileField, string>>>({});
  const fileSeq = useRef(0);
  const blobUrls = useRef(new Set<string>());

  useEffect(() => {
    const urls = blobUrls.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ExpenseForm>({ resolver: zodResolver(expenseSchema), defaultValues: initial.values });

  const { data: categoriesRes, isError: categoriesError, refetch: refetchCategories } = useQuery({
    queryKey: QUERY_KEYS.expenseCategories.list(),
    queryFn: () => getExpenseCategories(),
  });
  const categories = categoriesRes?.data ?? [];
  // Loại đang gắn có thể đã bị xóa / thành nhạy cảm nên không còn trong danh sách — gửi lại đúng id cũ vẫn hợp lệ
  const current = expense?.category;
  const currentMissing = !!categoriesRes && !!current && !categories.some((c) => c.id === current.id);
  const noCategory = !!categoriesRes && categories.length === 0 && !current;

  // ── File ────────────────────────────────────────────────────────────────────

  const patchDraft = (field: ExpenseFileField, key: string, patch: Partial<ExpenseFileDraft>) =>
    setFiles((prev) => ({ ...prev, [field]: prev[field].map((d) => (d.key === key ? { ...d, ...patch } : d)) }));
  const clearFileError = (field: ExpenseFileField) => setFileErrors((prev) => ({ ...prev, [field]: undefined }));

  // File đã bỏ khỏi form mà request vẫn về → patchDraft không tìm thấy key nên bỏ qua; file tạm BE tự xóa sau ~3 giờ
  const upload = async (field: ExpenseFileField, items: { key: string; file: File }[]) => {
    items.forEach(({ key }) => patchDraft(field, key, { status: "uploading", error: undefined, documentId: undefined }));
    try {
      const docs = await uploadExpenseFiles(
        EXPENSE_FILE_CONFIG[field].docType,
        items.map((i) => i.file),
      );
      // BE trả đúng thứ tự file đã gửi
      items.forEach(({ key }, i) =>
        patchDraft(
          field,
          key,
          docs[i]
            ? { status: "done", documentId: docs[i].id }
            : { status: "error", error: "Không nhận được file đã tải lên" },
        ),
      );
    } catch (err) {
      const error = getApiErrorMessage(err, "Không tải file lên được");
      items.forEach(({ key }) => patchDraft(field, key, { status: "error", error }));
    }
  };

  const addFiles = (field: ExpenseFileField, selected: File[]) => {
    clearFileError(field);
    const slots = Math.max(EXPENSE_MAX_FILES - files[field].length, 0);
    if (selected.length > slots) {
      toast.error(`Tối đa ${EXPENSE_MAX_FILES} file mỗi loại, đã bỏ ${selected.length - slots} file thừa`);
    }
    const added: (ExpenseFileDraft & { file: File })[] = [];
    for (const file of selected.slice(0, slots)) {
      const invalid = validateUploadFile(file, EXPENSE_FILE_CONFIG[field].acceptedTypes);
      if (invalid) {
        toast.error(`${file.name}: ${invalid}`);
        continue;
      }
      let previewUrl: string | undefined;
      if (field === "imageIds") {
        previewUrl = URL.createObjectURL(file);
        blobUrls.current.add(previewUrl);
      }
      added.push({ key: `new-${++fileSeq.current}`, file, fileName: file.name, previewUrl, status: "uploading" });
    }
    if (!added.length) return;
    setFiles((prev) => ({ ...prev, [field]: [...prev[field], ...added] }));
    void upload(field, added);
  };

  const removeFile = (field: ExpenseFileField, draft: ExpenseFileDraft) => {
    if (draft.previewUrl && blobUrls.current.delete(draft.previewUrl)) URL.revokeObjectURL(draft.previewUrl);
    setFiles((prev) => ({ ...prev, [field]: prev[field].filter((d) => d.key !== draft.key) }));
    clearFileError(field);
  };

  const allFiles = EXPENSE_FILE_FIELDS.flatMap((f) => files[f]);
  const blockedReason = allFiles.some((d) => d.status === "uploading")
    ? "Đang tải file lên, chờ một chút"
    : allFiles.some((d) => d.status === "error")
      ? "Còn file chưa tải lên được. Thử lại hoặc bỏ file đó"
      : undefined;
  const removesSavedFile = EXPENSE_FILE_FIELDS.some((f) =>
    initial.files[f].some((old) => !files[f].some((d) => d.key === old.key)),
  );

  // ── Lưu ─────────────────────────────────────────────────────────────────────

  const mutation = useMutation({
    // sentKeys: thứ tự file vừa gửi → map lỗi `imageIds[i]` về đúng file
    mutationFn: ({
      body,
    }: {
      body: CreateExpenseInput | UpdateExpenseInput;
      sentKeys: Record<ExpenseFileField, string[]>;
    }) => (expense ? updateExpense(expense.id, body) : createExpense(body as CreateExpenseInput)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.expenses.all });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard.charts });
      toast.success(isEdit ? "Đã cập nhật khoản chi" : "Đã thêm khoản chi");
      onClose();
    },
    onError: (err, { sentKeys }) => {
      applyApiErrors(
        err,
        (name: string, { message }) => {
          const match = /^(imageIds|invoiceFileIds|contractFileIds)(?:\[(\d+)\])?$/.exec(name);
          if (!match) {
            setError(name as keyof ExpenseForm, { type: "server", message });
            return;
          }
          const field = match[1] as ExpenseFileField;
          const key = match[2] != null ? sentKeys[field][Number(match[2])] : undefined;
          // File tạm để quá ~3 giờ đã bị BE dọn → bấm Thử lại để tải bản mới
          if (key) patchDraft(field, key, { status: "error", documentId: undefined, error: message });
          else setFileErrors((prev) => ({ ...prev, [field]: message }));
        },
        (field) =>
          FORM_FIELDS.includes(field) || /^(imageIds|invoiceFileIds|contractFileIds)(\[\d+\])?$/.test(field)
            ? field
            : undefined,
      );
      const { code } = getApiError(err);
      // Loại vừa bị xóa / thành nhạy cảm → danh sách chọn đã cũ
      if (code === "EXPENSE_CATEGORY_NOT_FOUND") {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.expenseCategories.all });
      }
      if (code === "EXPENSE_NOT_FOUND") queryClient.invalidateQueries({ queryKey: QUERY_KEYS.expenses.all });
      if (code === "EXPENSE_NOT_FOUND" || isConcurrentUpdateError(err)) onClose();
    },
  });
  const pending = mutation.isPending;

  const onSubmit = (values: ExpenseForm) => {
    if (blockedReason) return;
    const sentKeys = {} as Record<ExpenseFileField, string[]>;
    EXPENSE_FILE_FIELDS.forEach((f) => {
      sentKeys[f] = files[f].filter((d) => d.documentId).map((d) => d.key);
    });

    if (!isEdit) {
      const body: CreateExpenseInput = {
        categoryId: values.categoryId,
        name: values.name,
        amount: values.amount,
        expenseDate: values.expenseDate,
        ...(values.note ? { note: values.note } : {}),
      };
      EXPENSE_FILE_FIELDS.forEach((f) => {
        if (files[f].length) body[f] = idsOf(files[f]);
      });
      mutation.mutate({ body, sentKeys });
      return;
    }

    // PUT chỉ gửi phần đã đổi. Danh sách file gửi = thay cả danh sách nên không đổi thì không gửi
    const body: UpdateExpenseInput = {};
    if (values.categoryId !== initial.values.categoryId) body.categoryId = values.categoryId;
    if (values.name !== initial.values.name) body.name = values.name;
    if (values.amount !== initial.values.amount) body.amount = values.amount;
    if (values.expenseDate !== initial.values.expenseDate) body.expenseDate = values.expenseDate;
    if (values.note !== initial.values.note) body.note = values.note;
    EXPENSE_FILE_FIELDS.forEach((f) => {
      const ids = idsOf(files[f]);
      if (ids.join() !== idsOf(initial.files[f]).join()) body[f] = ids;
    });
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }
    mutation.mutate({ body, sentKeys });
  };

  const errorText = (message?: string) =>
    message && <p className="text-[length:var(--fs-sm)] text-error">{message}</p>;

  return (
    // Đang lưu thì Esc / bấm nền không đóng
    <MobileSheetDialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <MobileSheetContent
        mobileVariant="sheet"
        className="sm:!flex sm:!max-h-[90dvh] sm:max-w-xl sm:flex-col sm:!overflow-hidden"
      >
        <MobileSheetHeader>
          <MobileSheetTitle>{isEdit ? "Chỉnh sửa khoản chi" : "Thêm khoản chi"}</MobileSheetTitle>
        </MobileSheetHeader>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="sm:flex sm:min-h-0 sm:flex-col">
          <MobileSheetBody className="sm:min-h-0 sm:overflow-y-auto sm:px-1">
            {noCategory && (
              <div className="rounded-md bg-warning-light px-3 py-2.5 text-[length:var(--fs-sm)] text-text-primary">
                Chưa có loại chi phí nào nên chưa khai được khoản chi.{" "}
                {canManageCategories ? (
                  <Link to="/expense-categories" className="cursor-pointer font-medium text-primary hover:underline">
                    Tạo loại chi phí trước
                  </Link>
                ) : (
                  "Liên hệ quản lý để tạo loại chi phí trước."
                )}
              </div>
            )}

            <div className="space-y-1">
              <Label>
                Loại chi phí <span className="text-error">*</span>
              </Label>
              <Controller
                control={control}
                name="categoryId"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange} disabled={noCategory}>
                    <SelectTrigger className="w-full cursor-pointer border-border">
                      <SelectValue placeholder="Chọn loại chi phí" />
                    </SelectTrigger>
                    <SelectContent>
                      {/* Đang tải / tải lỗi vẫn phải hiện được tên loại hiện tại */}
                      {current && (currentMissing || !categoriesRes) && (
                        <SelectItem value={current.id}>
                          {current.name}
                          {current.isDeleted && <span className="text-text-secondary"> (đã xóa)</span>}
                        </SelectItem>
                      )}
                      {categories.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                          {c.isSensitive && <span className="text-text-secondary"> (nhạy cảm)</span>}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errorText(errors.categoryId?.message)}
              {categoriesError && (
                <p className="text-[length:var(--fs-sm)] text-error">
                  Không tải được loại chi phí.{" "}
                  <button type="button" onClick={() => refetchCategories()} className="cursor-pointer underline">
                    Thử lại
                  </button>
                </p>
              )}
            </div>

            <div className="space-y-1">
              <Label htmlFor="expense-name">
                Tên chi phí <span className="text-error">*</span>
              </Label>
              <Input id="expense-name" placeholder="VD: Đổ dầu" autoComplete="off" {...register("name")} />
              {errorText(errors.name?.message)}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="expense-amount">
                  Số tiền (VNĐ) <span className="text-error">*</span>
                </Label>
                <Controller
                  control={control}
                  name="amount"
                  render={({ field }) => (
                    <CurrencyInput id="expense-amount" value={field.value} onChange={field.onChange} placeholder="0" />
                  )}
                />
                {errorText(errors.amount?.message)}
              </div>
              <div className="space-y-1">
                <Label>
                  Ngày chi <span className="text-error">*</span>
                </Label>
                <Controller
                  control={control}
                  name="expenseDate"
                  render={({ field }) => (
                    <DatePicker value={field.value} onChange={field.onChange} maxDate={todayInVietnam()} />
                  )}
                />
                {errorText(errors.expenseDate?.message)}
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="expense-note">Ghi chú</Label>
              <Textarea id="expense-note" rows={2} className="resize-none" {...register("note")} />
              {errorText(errors.note?.message)}
            </div>

            {EXPENSE_FILE_FIELDS.map((field) => (
              <ExpenseFilePicker
                key={field}
                field={field}
                drafts={files[field]}
                error={fileErrors[field]}
                disabled={pending}
                onAdd={(selected) => addFiles(field, selected)}
                onRemove={(draft) => removeFile(field, draft)}
                onRetry={(draft) => draft.file && void upload(field, [{ key: draft.key, file: draft.file }])}
              />
            ))}

            {removesSavedFile && (
              <p className="rounded-md bg-warning-light px-3 py-2 text-[length:var(--fs-sm)] text-text-primary">
                File cũ bạn vừa bỏ sẽ bị xóa hẳn khi lưu, không lấy lại được.
              </p>
            )}
          </MobileSheetBody>

          <MobileSheetFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={pending} className="cursor-pointer">
              Hủy
            </Button>
            <AppTooltip content={blockedReason}>
              <Button type="submit" disabled={pending || !!blockedReason || noCategory} className="cursor-pointer">
                {pending ? "Đang lưu..." : isEdit ? "Cập nhật" : "Thêm khoản chi"}
              </Button>
            </AppTooltip>
          </MobileSheetFooter>
        </form>
      </MobileSheetContent>
    </MobileSheetDialog>
  );
}
