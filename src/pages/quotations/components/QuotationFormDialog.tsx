import { useState } from "react";
import { isAxiosError } from "axios";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
  MobileSheetFullscreenHeader,
  MobileSheetTitle,
  MobileSheetBody,
  MobileSheetFooter,
} from "@/components/shared/MobileSheet";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import { DraftLineItems } from "@/pages/contracts/components/DraftLineItems";
import { HIDDEN_FIELDS } from "@/constants/hiddenFields";
import { CustomerPicker, type CustomerOption } from "@/pages/contracts/components/CustomerPicker";
import { CreateCustomerModal } from "@/pages/contracts/components/CreateCustomerModal";
import { getQuotationTemplates } from "@/api/quotation-templates.api";
import { createQuotation, updateQuotation } from "@/api/quotations.api";
import { getServiceErrorMessage } from "@/constants/serviceErrors";
import { usePermission } from "@/hooks/usePermission";
import { getApiError, isConcurrentUpdateError } from "@/utils/apiError";
import {
  applyLineItemApiErrors,
  buildQuotationLinesPayload,
  draftsFromQuotationLines,
  validateLineDrafts,
  validateLineLimits,
  type LineErrors,
  type LineItemDraft,
} from "@/utils/draftLineItems";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { cn } from "@/lib/utils";
import type { QuotationDetail } from "@/types/quotation.types";

const SITE_ADDRESS_MAX = 500;

// templateId chỉ bắt buộc khi soạn mới — kiểm tra trong onSubmit (form sửa không có ô Mẫu)
const quotationSchema = z.object({
  templateId: z.string().optional(),
  customerId: z.string({ error: "Bắt buộc chọn khách hàng" }).min(1, "Bắt buộc chọn khách hàng"),
  siteAddress: z
    .string({ error: "Bắt buộc nhập địa điểm công trường" })
    .trim()
    .min(1, "Bắt buộc nhập địa điểm công trường")
    .max(SITE_ADDRESS_MAX, `Tối đa ${SITE_ADDRESS_MAX} ký tự`),
});

type QuotationForm = z.infer<typeof quotationSchema>;

// Field BE trùng tên ô form; lỗi `lineItems[i].…` gắn vào đúng dòng (applyLineItemApiErrors)
const FORM_FIELDS = ["templateId", "customerId", "siteAddress"] as const;

interface QuotationFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Có = sửa báo giá (bỏ ô Mẫu). Component được mount lại theo `key` mỗi lần mở */
  quotation?: QuotationDetail;
}

export function QuotationFormDialog({ open, onOpenChange, quotation }: QuotationFormDialogProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission, isFieldHidden } = usePermission();
  const canManageTemplates = hasPermission("quotation_templates.manage");
  const canCreateCustomer = hasPermission("customers.create");
  const isEdit = !!quotation;
  const title = isEdit ? "Sửa báo giá" : "Soạn báo giá";

  const [lineItems, setLineItems] = useState<LineItemDraft[]>(() =>
    quotation ? draftsFromQuotationLines(quotation.lineItems) : [],
  );
  const [lineErrors, setLineErrors] = useState<LineErrors>({});
  const [showCreateCustomer, setShowCreateCustomer] = useState(false);
  const [pendingUpdate, setPendingUpdate] = useState<Parameters<typeof updateQuotation>[1] | null>(null);

  const { data: templatesRes, isLoading: templatesLoading } = useQuery({
    queryKey: QUERY_KEYS.quotationTemplates.list(),
    queryFn: getQuotationTemplates,
    enabled: open && !isEdit,
  });
  const templates = templatesRes?.data ?? [];
  // Chỉ có 1 mẫu → chọn sẵn
  const autoTemplateId = templates.length === 1 ? templates[0].id : undefined;
  const noTemplate = !isEdit && !!templatesRes && templates.length === 0;

  // Sửa báo giá của KH đã ngừng hoạt động → picker vẫn hiện tên KH hiện tại dù không nằm trong danh sách đang hoạt động
  const customerFallback: CustomerOption[] | undefined = quotation ? [quotation.customer] : undefined;

  const {
    register,
    handleSubmit,
    control,
    setError,
    setValue,
    clearErrors,
    watch,
    formState: { errors },
  } = useForm<QuotationForm>({
    resolver: zodResolver(quotationSchema),
    defaultValues: quotation
      ? { customerId: quotation.customer.id, siteAddress: quotation.siteAddress }
      : { siteAddress: "" },
  });
  const siteAddress = watch("siteAddress") ?? "";

  const setFormError = (name: string, error: { type: string; message: string }) =>
    setError(name as keyof QuotationForm, error);

  function handleError(err: unknown) {
    // Không nhận được phản hồi (hết 60s chờ / rớt mạng) ≠ thất bại: BE có thể vẫn đang tạo + sinh file rồi commit.
    // Đóng form để không bấm Lưu lại tạo trùng báo giá (số khác nhau). Sửa báo giá thì gửi lại không sinh bản mới
    if (!isEdit && isAxiosError(err) && !err.response) {
      toast.error("Hệ thống xử lý quá lâu hoặc mất kết nối. Báo giá có thể đã được tạo — kiểm tra danh sách trước khi tạo lại.", {
        duration: 10000,
      });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quotations.lists() });
      onOpenChange(false);
      return;
    }
    const { code, message } = getApiError(err);
    if (isConcurrentUpdateError(err)) {
      toast.error(message ?? "Báo giá vừa được người khác sửa, vui lòng mở lại");
      onOpenChange(false);
      return;
    }
    if (code === "QUOTATION_NOT_FOUND") {
      toast.error(getServiceErrorMessage(err));
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quotations.all });
      onOpenChange(false);
      return;
    }
    // BE rollback → báo giá KHÔNG được tạo, giữ form để chọn mẫu khác
    if (code === "TEMPLATE_RENDER_FAILED" || code === "QUOTATION_NUMBER_EXISTS") {
      toast.error(getServiceErrorMessage(err));
      return;
    }
    if (code === "TEMPLATE_DELETED" || code === "TEMPLATE_NOT_FOUND") {
      setFormError("templateId", { type: "server", message: getServiceErrorMessage(err) });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quotationTemplates.all });
      return;
    }
    if (code === "CUSTOMER_NOT_FOUND" || code === "CUSTOMER_INACTIVE") {
      setFormError("customerId", { type: "server", message: getServiceErrorMessage(err) });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.customers.all });
      return;
    }
    const { lineErrors: nextLineErrors, mapped } = applyLineItemApiErrors(
      err,
      lineItems,
      setFormError,
      FORM_FIELDS,
      queryClient,
    );
    setLineErrors(nextLineErrors);
    if (mapped) toast.error("Vui lòng kiểm tra các ô báo đỏ");
  }

  const createMutation = useMutation({
    mutationFn: createQuotation,
    onSuccess: (res) => {
      const created = res?.data;
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quotations.lists() });
      toast.success("Đã tạo báo giá và sinh file");
      onOpenChange(false);
      if (created?.id) {
        queryClient.setQueryData(QUERY_KEYS.quotations.detail(created.id), res);
        // Chi tiết tự mở preview file vừa sinh
        navigate(`/quotations/${created.id}`, { state: { openPreview: true } });
      }
    },
    onError: handleError,
  });

  const updateMutation = useMutation({
    mutationFn: (body: Parameters<typeof updateQuotation>[1]) => updateQuotation(quotation!.id, body),
    onSuccess: (res) => {
      if (res?.data) queryClient.setQueryData(QUERY_KEYS.quotations.detail(quotation!.id), res);
      else queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quotations.detail(quotation!.id) });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quotations.lists() });
      // Sửa không sinh lại file → fileOutdated = true nếu đã có file
      toast.success(quotation?.document ? "Đã lưu. Bấm Sinh lại file để cập nhật file." : "Đã lưu báo giá");
      onOpenChange(false);
    },
    onError: handleError,
  });

  const isPending = createMutation.isPending || updateMutation.isPending;

  const onSubmit = (values: QuotationForm) => {
    const templateId = values.templateId ?? autoTemplateId;
    if (!isEdit && !templateId) {
      setError("templateId", { message: "Bắt buộc chọn mẫu báo giá" });
      return;
    }
    if (lineItems.length === 0) {
      toast.error("Thêm ít nhất 1 dịch vụ");
      return;
    }
    const lineError = validateLineDrafts(lineItems);
    if (lineError) {
      toast.error(lineError);
      return;
    }
    const limitErrors = validateLineLimits(lineItems);
    if (limitErrors) {
      setLineErrors(limitErrors);
      toast.error("Vui lòng kiểm tra các ô báo đỏ");
      return;
    }
    const body = {
      customerId: values.customerId,
      siteAddress: values.siteAddress.trim(),
      lineItems: buildQuotationLinesPayload(lineItems),
    };
    // Đổi khách thì BE hủy link đang chia sẻ → hỏi trước
    if (isEdit && quotation.shareLink && body.customerId !== quotation.customer.id) setPendingUpdate(body);
    else if (isEdit) updateMutation.mutate(body);
    else createMutation.mutate({ ...body, templateId: templateId! });
  };

  return (
    <MobileSheetDialog open={open} onOpenChange={(v) => !isPending && onOpenChange(v)}>
      <MobileSheetContent
        mobileVariant="fullscreen"
        title={title}
        // Desktop: 1 cột rộng, thân cuộn riêng để nút Lưu luôn thấy.
        // `!` bắt buộc: tailwind-merge không gộp `sm:max-h-none` (mặc định của MobileSheetContent) với giá trị tùy ý
        // → thiếu `!` thì dialog không bị giới hạn chiều cao, không cuộn được
        // `sm:h-[..]` cố định chiều cao (không phụ thuộc nội dung) để dropdown chọn KH không bị thân cuộn cắt
        className="sm:max-w-4xl sm:h-[min(42rem,90dvh)] sm:!max-h-[90dvh] sm:!overflow-hidden sm:p-0 sm:gap-0 sm:flex sm:flex-col"
      >
        <MobileSheetFullscreenHeader title={title} />
        <MobileSheetHeader className="hidden sm:flex sm:border-b sm:border-border sm:px-6 sm:py-4">
          <MobileSheetTitle>{title}</MobileSheetTitle>
        </MobileSheetHeader>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex min-h-0 flex-1 flex-col">
          <MobileSheetBody className="sm:min-h-0 sm:flex-1 sm:overflow-y-auto sm:px-6 sm:py-4">
            {!isEdit && (
              <div className="space-y-1.5">
                <Label className="text-sm">
                  Mẫu báo giá <span className="text-error">*</span>
                </Label>
                {noTemplate ? (
                  <div className="rounded-md border border-dashed border-border px-3 py-3 text-sm text-text-secondary">
                    Chưa có mẫu báo giá.{" "}
                    {canManageTemplates ? (
                      <Link to="/quotation-templates" className="font-medium text-primary hover:underline">
                        Thêm mẫu báo giá
                      </Link>
                    ) : (
                      "Liên hệ quản lý để thêm mẫu."
                    )}
                  </div>
                ) : (
                  <Controller
                    control={control}
                    name="templateId"
                    render={({ field }) => {
                      const value = field.value ?? autoTemplateId;
                      return (
                        <Select
                          value={value ? String(value) : ""}
                          onValueChange={(v) => {
                            field.onChange(v);
                            clearErrors("templateId");
                          }}
                          disabled={templatesLoading}
                        >
                          <SelectTrigger
                            className={cn("w-full cursor-pointer", errors.templateId ? "border-error" : "border-border")}
                          >
                            <SelectValue placeholder={templatesLoading ? "Đang tải mẫu..." : "Chọn mẫu báo giá"} />
                          </SelectTrigger>
                          <SelectContent>
                            {templates.map((t) => (
                              <SelectItem key={t.id} value={String(t.id)}>
                                {t.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      );
                    }}
                  />
                )}
                {errors.templateId && <p className="text-xs text-error">{errors.templateId.message}</p>}
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-sm">
                Khách hàng <span className="text-error">*</span>
              </Label>
              <Controller
                control={control}
                name="customerId"
                render={({ field }) => (
                  <CustomerPicker
                    value={field.value}
                    onChange={(id) => {
                      field.onChange(id);
                      clearErrors("customerId");
                    }}
                    error={errors.customerId?.message}
                    onOpenCreateModal={canCreateCustomer ? () => setShowCreateCustomer(true) : undefined}
                    fallbackOptions={customerFallback}
                  />
                )}
              />
              {errors.customerId && <p className="text-xs text-error">{errors.customerId.message}</p>}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-sm">
                  Địa điểm công trường <span className="text-error">*</span>
                </Label>
                <span
                  className={cn(
                    "text-xs",
                    siteAddress.length > SITE_ADDRESS_MAX ? "text-error" : "text-text-secondary",
                  )}
                >
                  {siteAddress.length}/{SITE_ADDRESS_MAX}
                </span>
              </div>
              <Textarea
                rows={2}
                placeholder="Số nhà, đường, quận/huyện, tỉnh/thành..."
                className={cn("resize-none", errors.siteAddress && "border-error")}
                {...register("siteAddress")}
              />
              {errors.siteAddress && <p className="text-xs text-error">{errors.siteAddress.message}</p>}
            </div>

            <DraftLineItems
              lineItems={lineItems}
              setLineItems={setLineItems}
              lineErrors={lineErrors}
              setLineErrors={setLineErrors}
              enabled={open}
              withVehicles={false}
              prefillNoteFromDescription
              title="Dịch vụ"
              emptyHint="Thêm ít nhất 1 dịch vụ"
              totalLabel="Tạm tính (chưa VAT)"
              totalNote="Chỉ để tham khảo. VAT và tổng cộng do hệ thống tính khi lưu."
              hideTotal={isFieldHidden(HIDDEN_FIELDS.quotations.totals)}
            />

            {isEdit && quotation?.document && (
              <p className="rounded-md bg-bg-page px-3 py-2 text-xs text-text-secondary">
                Lưu thay đổi không tự sinh lại file. Sau khi lưu, bấm “Sinh lại file” để cập nhật file báo giá.
              </p>
            )}
          </MobileSheetBody>

          <MobileSheetFooter className="sm:[form>&]:mt-0 sm:border-t sm:border-border sm:px-6 sm:py-4">
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => onOpenChange(false)}
              className="cursor-pointer"
            >
              Hủy
            </Button>
            <Button type="submit" disabled={isPending || noTemplate} className="cursor-pointer">
              {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {createMutation.isPending
                ? "Đang tạo báo giá và sinh file…"
                : updateMutation.isPending
                  ? "Đang lưu..."
                  : isEdit
                    ? "Lưu"
                    : "Tạo báo giá"}
            </Button>
          </MobileSheetFooter>
        </form>

        <ConfirmModal
          open={!!pendingUpdate}
          onOpenChange={(v) => !v && setPendingUpdate(null)}
          title="Đổi khách hàng của báo giá?"
          description="Đổi khách hàng sẽ hủy link đã chia sẻ, khách cũ không mở được link nữa. Muốn chia sẻ tiếp thì tạo link mới sau khi lưu."
          confirmLabel="Đổi và lưu"
          onConfirm={() => {
            if (pendingUpdate) updateMutation.mutate(pendingUpdate);
            setPendingUpdate(null);
          }}
        />
        {showCreateCustomer && (
          <CreateCustomerModal
            onClose={() => setShowCreateCustomer(false)}
            onCreated={(id) => {
              // Chọn sẵn KH vừa tạo; danh sách KH được CreateCustomerModal invalidate nên tự tải lại
              setValue("customerId", id, { shouldDirty: true });
              clearErrors("customerId");
              setShowCreateCustomer(false);
            }}
          />
        )}
      </MobileSheetContent>
    </MobileSheetDialog>
  );
}
