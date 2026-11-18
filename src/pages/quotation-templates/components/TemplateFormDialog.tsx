import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertCircle, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  MobileSheetDialog,
  MobileSheetContent,
  MobileSheetHeader,
  MobileSheetTitle,
  MobileSheetBody,
  MobileSheetFooter,
} from "@/components/shared/MobileSheet";
import { FileUpload } from "@/components/shared/FileUpload";
import {
  createQuotationTemplate,
  updateQuotationTemplate,
} from "@/api/quotation-templates.api";
import { getServiceErrorMessage } from "@/constants/serviceErrors";
import { getApiError, isConcurrentUpdateError } from "@/utils/apiError";
import { collapseSpaces } from "@/utils/serviceCatalog";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { cn } from "@/lib/utils";
import type { QuotationTemplate, QuotationTemplateInput } from "@/types/quotation.types";

const NAME_MAX = 200;
const DESCRIPTION_MAX = 500;
const DOCX_ONLY = {
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX",
};

const templateSchema = z.object({
  name: z
    .string({ error: "Vui lòng nhập tên mẫu" })
    .trim()
    .min(1, "Vui lòng nhập tên mẫu")
    .max(NAME_MAX, `Tối đa ${NAME_MAX} ký tự`),
  description: z.string().trim().max(DESCRIPTION_MAX, `Tối đa ${DESCRIPTION_MAX} ký tự`),
});

type TemplateForm = z.infer<typeof templateSchema>;

const lowerFirst = (field: string) => field.charAt(0).toLowerCase() + field.slice(1);

interface TemplateFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = thêm mới */
  editTarget: QuotationTemplate | null;
  /** Mẫu đang có — chặn trùng tên trước khi gửi (BE cũng chặn, không phân biệt hoa/thường) */
  templates: QuotationTemplate[];
  /** Thêm thành công → trang gợi ý bấm Xem thử */
  onCreated?: (template: QuotationTemplate) => void;
}

// Dialog mount lại theo `key` mỗi lần mở (xem QuotationTemplatesPage) → defaultValues luôn mới
export function TemplateFormDialog({
  open,
  onOpenChange,
  editTarget,
  templates,
  onCreated,
}: TemplateFormDialogProps) {
  const queryClient = useQueryClient();
  const isEdit = !!editTarget;
  const [file, setFile] = useState<File | null>(null);
  // TEMPLATE_INVALID: BE trả nhiều lỗi cùng field "file" → hiện cả danh sách
  const [fileErrors, setFileErrors] = useState<string[]>([]);

  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors },
  } = useForm<TemplateForm>({
    resolver: zodResolver(templateSchema),
    defaultValues: {
      name: editTarget?.name ?? "",
      description: editTarget?.description ?? "",
    },
  });

  const name = watch("name") ?? "";
  const description = watch("description") ?? "";

  const duplicate = useMemo(() => {
    const key = collapseSpaces(name).toLocaleLowerCase("vi");
    if (!key) return undefined;
    return templates.find(
      (t) => t.id !== editTarget?.id && collapseSpaces(t.name).toLocaleLowerCase("vi") === key,
    );
  }, [templates, name, editTarget]);

  const nameError = duplicate ? `Đã có mẫu “${duplicate.name}”` : errors.name?.message;

  const handleServerError = (err: unknown) => {
    const { code, message, details = [] } = getApiError(err);
    if (isConcurrentUpdateError(err)) {
      toast.error(message ?? "Mẫu vừa được người khác sửa, vui lòng mở lại");
      onOpenChange(false);
      return;
    }

    let handled = false;
    let nameMapped = false;
    const fileMessages = details.filter((d) => lowerFirst(d.field) === "file").map((d) => d.message);
    if (code === "TEMPLATE_INVALID" || fileMessages.length > 0) {
      setFileErrors(fileMessages.length > 0 ? fileMessages : [message ?? "File mẫu không hợp lệ"]);
      handled = true;
    }
    details
      .filter((d) => lowerFirst(d.field) !== "file")
      .forEach((d) => {
        const field = lowerFirst(d.field);
        if (field === "name" || field === "description") {
          setError(field, { message: d.message });
          if (field === "name") nameMapped = true;
        } else toast.error(d.message);
        handled = true;
      });
    if (code === "TEMPLATE_NAME_EXISTS" && !nameMapped) {
      setError("name", { message: message ?? "Tên mẫu đã tồn tại" });
      handled = true;
    }
    if (!handled) toast.error(getServiceErrorMessage(err));
    if (code === "TEMPLATE_NOT_FOUND") {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quotationTemplates.all });
      onOpenChange(false);
    }
  };

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quotationTemplates.all });
    // Chi tiết báo giá hiển thị tên mẫu / "Mẫu đã xóa"
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quotations.all });
  };

  const createMutation = useMutation({
    mutationFn: createQuotationTemplate,
    onSuccess: (res) => {
      invalidate();
      toast.success("Đã thêm mẫu báo giá");
      onOpenChange(false);
      if (res?.data) onCreated?.(res.data);
    },
    onError: handleServerError,
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, input }: { id: number; input: QuotationTemplateInput }) =>
      updateQuotationTemplate(id, input),
    onSuccess: () => {
      invalidate();
      toast.success("Đã cập nhật mẫu báo giá");
      onOpenChange(false);
    },
    onError: handleServerError,
  });

  const isPending = createMutation.isPending || updateMutation.isPending;

  const onSubmit = (values: TemplateForm) => {
    if (duplicate) return;
    const nextName = collapseSpaces(values.name);
    const nextDescription = values.description.trim();

    if (!editTarget) {
      if (!file) {
        setFileErrors(["Vui lòng chọn file mẫu .docx"]);
        return;
      }
      createMutation.mutate({
        name: nextName,
        ...(nextDescription ? { description: nextDescription } : {}),
        file,
      });
      return;
    }

    // PUT chỉ gửi field đã đổi
    const input: QuotationTemplateInput = {};
    if (nextName !== editTarget.name) input.name = nextName;
    if (nextDescription !== (editTarget.description ?? "")) input.description = nextDescription;
    if (file) input.file = file;
    if (Object.keys(input).length === 0) {
      onOpenChange(false);
      return;
    }
    updateMutation.mutate({ id: editTarget.id, input });
  };

  return (
    <MobileSheetDialog open={open} onOpenChange={(v) => !isPending && onOpenChange(v)}>
      <MobileSheetContent
        mobileVariant="sheet"
        className="sm:max-w-lg"
        title={isEdit ? "Sửa mẫu báo giá" : "Thêm mẫu báo giá"}
      >
        <MobileSheetHeader>
          <MobileSheetTitle>{isEdit ? "Sửa mẫu báo giá" : "Thêm mẫu báo giá"}</MobileSheetTitle>
        </MobileSheetHeader>

        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <MobileSheetBody className="space-y-4">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="template-name">
                  Tên mẫu <span className="text-error">*</span>
                </Label>
                <span
                  className={cn(
                    "text-[length:var(--fs-sm)]",
                    name.length > NAME_MAX ? "text-error" : "text-text-secondary",
                  )}
                >
                  {name.length}/{NAME_MAX}
                </span>
              </div>
              <Input
                id="template-name"
                placeholder="VD: Báo giá thuê xe chuẩn"
                autoComplete="off"
                aria-invalid={!!nameError}
                className={nameError ? "border-error" : ""}
                {...register("name")}
              />
              {nameError && <p className="text-[length:var(--fs-sm)] text-error">{nameError}</p>}
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="template-description">Mô tả</Label>
                <span
                  className={cn(
                    "text-[length:var(--fs-sm)]",
                    description.length > DESCRIPTION_MAX ? "text-error" : "text-text-secondary",
                  )}
                >
                  {description.length}/{DESCRIPTION_MAX}
                </span>
              </div>
              <Textarea
                id="template-description"
                rows={3}
                className="resize-none"
                placeholder="Dùng cho trường hợp nào (không bắt buộc)"
                {...register("description")}
              />
              {errors.description && (
                <p className="text-[length:var(--fs-sm)] text-error">{errors.description.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>
                File mẫu (.docx) {!isEdit && <span className="text-error">*</span>}
              </Label>
              {isEdit && editTarget?.document && !file && (
                <div className="flex items-center gap-2 rounded-md bg-bg-page px-3 py-2 text-[length:var(--fs-sm)] text-text-secondary">
                  <FileText className="h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0 truncate">File hiện tại: {editTarget.document.fileName}</span>
                </div>
              )}
              <FileUpload
                value={file}
                onChange={(f) => {
                  setFile(f);
                  setFileErrors([]);
                }}
                acceptedTypes={DOCX_ONLY}
                accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                label={isEdit ? "Chọn file mới để thay (không bắt buộc)" : "Kéo thả hoặc nhấp để chọn file .docx"}
                disabled={isPending}
              />
              {isEdit && (
                <p className="text-[length:var(--fs-sm)] text-text-secondary">
                  Thay file sẽ áp dụng cho các lần sinh file sau, file báo giá đã sinh không đổi.
                </p>
              )}
              {fileErrors.length > 0 && (
                <div className="rounded-lg bg-error-light px-3 py-2 text-[length:var(--fs-sm)] text-error">
                  <p className="flex items-center gap-1.5 font-medium">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    {fileErrors.length > 1 ? `File mẫu có ${fileErrors.length} lỗi:` : "File mẫu chưa hợp lệ:"}
                  </p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-6">
                    {fileErrors.map((message, index) => (
                      <li key={`${index}-${message}`} className="break-words">
                        {message}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1.5 text-text-secondary">Sửa file Word rồi chọn lại file.</p>
                </div>
              )}
            </div>
          </MobileSheetBody>

          <MobileSheetFooter className="sm:mt-4">
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => onOpenChange(false)}
              className="cursor-pointer"
            >
              Hủy
            </Button>
            <Button type="submit" disabled={isPending || !!duplicate} className="cursor-pointer">
              {isPending ? "Đang kiểm tra mẫu..." : isEdit ? "Cập nhật" : "Thêm mẫu"}
            </Button>
          </MobileSheetFooter>
        </form>
      </MobileSheetContent>
    </MobileSheetDialog>
  );
}
