import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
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
} from "@/components/shared/MobileSheet";
import { getQuotationTemplates } from "@/api/quotation-templates.api";
import { generateQuotationFile } from "@/api/quotations.api";
import { getServiceErrorMessage } from "@/constants/serviceErrors";
import { usePermission } from "@/hooks/usePermission";
import { getApiError, isConcurrentUpdateError } from "@/utils/apiError";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { cn } from "@/lib/utils";
import type { QuotationDetail } from "@/types/quotation.types";

interface GenerateFileDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  quotation: QuotationDetail;
  /** Sinh xong → trang chi tiết mở preview file mới */
  onGenerated: (detail: QuotationDetail) => void;
}

// Mount lại theo `key` mỗi lần mở → mẫu mặc định luôn theo báo giá hiện tại
export function GenerateFileDialog({ open, onOpenChange, quotation, onGenerated }: GenerateFileDialogProps) {
  const queryClient = useQueryClient();
  const { hasPermission } = usePermission();
  const canManageTemplates = hasPermission("quotation_templates.manage");
  const title = quotation.document ? "Sinh lại file báo giá" : "Sinh file báo giá";

  const currentTemplate = quotation.template && !quotation.template.isDeleted ? quotation.template : undefined;
  const [selected, setSelected] = useState(currentTemplate ? String(currentTemplate.id) : "");
  const [fieldError, setFieldError] = useState<string | null>(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: QUERY_KEYS.quotationTemplates.list(),
    queryFn: getQuotationTemplates,
    enabled: open,
  });
  const templates = data?.data ?? [];
  // Mẫu đang chọn có thể vừa bị xóa → coi như chưa chọn
  const selectedValid = templates.some((t) => String(t.id) === selected);
  const oldTemplateDeleted = !!quotation.template?.isDeleted;

  const mutation = useMutation({
    mutationFn: (templateId: number) => generateQuotationFile(quotation.id, templateId),
    onSuccess: (res) => {
      if (res?.data) queryClient.setQueryData(QUERY_KEYS.quotations.detail(quotation.id), res);
      else queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quotations.detail(quotation.id) });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quotations.lists() });
      toast.success("Đã sinh file báo giá");
      onOpenChange(false);
      if (res?.data) onGenerated(res.data);
    },
    onError: (err) => {
      const { code, message } = getApiError(err);
      if (isConcurrentUpdateError(err)) {
        toast.error(message ?? "Báo giá vừa được người khác sửa, vui lòng thử lại");
        onOpenChange(false);
        return;
      }
      if (code === "TEMPLATE_DELETED" || code === "TEMPLATE_NOT_FOUND") {
        setFieldError(getServiceErrorMessage(err));
        setSelected("");
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quotationTemplates.all });
        refetch();
        return;
      }
      if (code === "QUOTATION_NOT_FOUND") {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quotations.all });
        onOpenChange(false);
      }
      toast.error(getServiceErrorMessage(err));
    },
  });

  return (
    <MobileSheetDialog open={open} onOpenChange={(v) => !mutation.isPending && onOpenChange(v)}>
      <MobileSheetContent mobileVariant="sheet" className="sm:max-w-md" title={title}>
        <MobileSheetHeader>
          <MobileSheetTitle>{title}</MobileSheetTitle>
        </MobileSheetHeader>

        <MobileSheetBody className="space-y-3">
          <p className="text-[length:var(--fs-sm)] text-text-secondary">
            File mới dùng dữ liệu mới nhất của khách hàng, công ty và tài khoản ngân hàng. File cũ sẽ được thay thế;
            link công khai (nếu có) tự trỏ sang file mới.
          </p>

          <div className="space-y-1.5">
            <Label className="text-sm">
              Mẫu báo giá <span className="text-error">*</span>
            </Label>
            {!isLoading && templates.length === 0 ? (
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
              <Select
                value={selectedValid ? selected : ""}
                onValueChange={(v) => {
                  setSelected(v);
                  setFieldError(null);
                }}
                disabled={isLoading}
              >
                <SelectTrigger className={cn("w-full cursor-pointer", fieldError ? "border-error" : "border-border")}>
                  <SelectValue placeholder={isLoading ? "Đang tải mẫu..." : "Chọn mẫu báo giá"} />
                </SelectTrigger>
                <SelectContent>
                  {templates.map((t) => (
                    <SelectItem key={t.id} value={String(t.id)}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {fieldError ? (
              <p className="text-xs text-error">{fieldError}</p>
            ) : (
              oldTemplateDeleted && (
                <p className="text-xs text-warning">Mẫu cũ đã bị xóa, vui lòng chọn mẫu khác.</p>
              )
            )}
          </div>
        </MobileSheetBody>

        <MobileSheetFooter className="sm:mt-2">
          <Button
            type="button"
            variant="outline"
            disabled={mutation.isPending}
            onClick={() => onOpenChange(false)}
            className="cursor-pointer"
          >
            Hủy
          </Button>
          <Button
            type="button"
            disabled={!selectedValid || mutation.isPending}
            onClick={() => mutation.mutate(Number(selected))}
            className="cursor-pointer"
          >
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            {mutation.isPending ? "Đang sinh file…" : "Sinh file"}
          </Button>
        </MobileSheetFooter>
      </MobileSheetContent>
    </MobileSheetDialog>
  );
}
