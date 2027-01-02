import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  MobileSheetBody,
  MobileSheetContent,
  MobileSheetDialog,
  MobileSheetFooter,
  MobileSheetHeader,
  MobileSheetTitle,
} from "@/components/shared/MobileSheet";
import { Switch } from "@/components/shared/Switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createExpenseCategory, updateExpenseCategory } from "@/api/expenses.api";
import { EXPENSE_CATEGORY_DESCRIPTION_MAX, EXPENSE_NAME_MAX } from "@/constants/expense";
import { usePermission } from "@/hooks/usePermission";
import { applyApiErrors, getApiError, isConcurrentUpdateError } from "@/utils/apiError";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { ExpenseCategory, UpdateExpenseCategoryInput } from "@/types/expense.types";

const categorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập tên loại chi phí")
    .max(EXPENSE_NAME_MAX, `Tối đa ${EXPENSE_NAME_MAX} ký tự`),
  description: z
    .string()
    .trim()
    .max(EXPENSE_CATEGORY_DESCRIPTION_MAX, `Tối đa ${EXPENSE_CATEGORY_DESCRIPTION_MAX} ký tự`),
  isSensitive: z.boolean(),
});
type CategoryForm = z.infer<typeof categorySchema>;

/** Thêm / sửa loại chi phí. Cha chỉ mount khi mở */
export function ExpenseCategoryFormDialog({
  category,
  onClose,
}: {
  category?: ExpenseCategory;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { hasPermission } = usePermission();
  // Đặt cờ nhạy cảm cần thêm expenses.view_sensitive (BE 403). Thiếu quyền thì cũng không thấy loại nhạy cảm để sửa
  const canSetSensitive = hasPermission("expenses.view_sensitive");

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<CategoryForm>({
    resolver: zodResolver(categorySchema),
    defaultValues: {
      name: category?.name ?? "",
      description: category?.description ?? "",
      isSensitive: category?.isSensitive ?? false,
    },
  });

  const mutation = useMutation({
    mutationFn: (values: CategoryForm) => {
      if (!category) {
        return createExpenseCategory({
          name: values.name,
          ...(values.description ? { description: values.description } : {}),
          ...(values.isSensitive ? { isSensitive: true } : {}),
        });
      }
      const body: UpdateExpenseCategoryInput = {};
      if (values.name !== category.name) body.name = values.name;
      if (values.description !== (category.description ?? "")) body.description = values.description;
      if (values.isSensitive !== category.isSensitive) body.isSensitive = values.isSensitive;
      return updateExpenseCategory(category.id, body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.expenseCategories.all });
      // Tên loại + cờ nhạy cảm áp dụng ngay cho khoản đã khai
      if (category) queryClient.invalidateQueries({ queryKey: QUERY_KEYS.expenses.all });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard.charts });
      toast.success(category ? "Đã cập nhật loại chi phí" : "Đã thêm loại chi phí");
      onClose();
    },
    onError: (err) => {
      applyApiErrors(err, setError, ["name", "description", "isSensitive"]);
      if (getApiError(err).code === "EXPENSE_CATEGORY_NOT_FOUND") {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.expenseCategories.all });
        onClose();
      }
      if (isConcurrentUpdateError(err)) onClose();
    },
  });

  const onSubmit = (values: CategoryForm) => {
    const unchanged =
      category &&
      values.name === category.name &&
      values.description === (category.description ?? "") &&
      values.isSensitive === category.isSensitive;
    if (unchanged) onClose();
    else mutation.mutate(values);
  };

  return (
    <MobileSheetDialog open onOpenChange={(open) => !open && !mutation.isPending && onClose()}>
      <MobileSheetContent mobileVariant="sheet" className="sm:max-w-md">
        <MobileSheetHeader>
          <MobileSheetTitle>{category ? "Chỉnh sửa loại chi phí" : "Thêm loại chi phí"}</MobileSheetTitle>
        </MobileSheetHeader>
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <MobileSheetBody>
            <div className="space-y-1">
              <Label htmlFor="expense-category-name">
                Tên loại <span className="text-error">*</span>
              </Label>
              <Input id="expense-category-name" placeholder="VD: Xăng dầu" autoComplete="off" {...register("name")} />
              {errors.name && <p className="text-[length:var(--fs-sm)] text-error">{errors.name.message}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="expense-category-description">Mô tả</Label>
              <Textarea
                id="expense-category-description"
                rows={3}
                className="resize-none"
                {...register("description")}
              />
              {errors.description && (
                <p className="text-[length:var(--fs-sm)] text-error">{errors.description.message}</p>
              )}
            </div>
            {canSetSensitive && (
              <div className="rounded-md border border-border px-3 py-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Label htmlFor="expense-category-sensitive" className="cursor-pointer">
                      Loại nhạy cảm
                    </Label>
                    <p className="mt-0.5 text-[length:var(--fs-sm)] text-text-secondary">
                      Chỉ người có quyền xem loại nhạy cảm và người khai mới thấy các khoản thuộc loại này.
                      {category && " Thay đổi có hiệu lực ngay với cả các khoản đã khai."}
                    </p>
                  </div>
                  <Controller
                    control={control}
                    name="isSensitive"
                    render={({ field }) => (
                      <Switch id="expense-category-sensitive" checked={field.value} onCheckedChange={field.onChange} />
                    )}
                  />
                </div>
                {errors.isSensitive && (
                  <p className="mt-1 text-[length:var(--fs-sm)] text-error">{errors.isSensitive.message}</p>
                )}
              </div>
            )}
          </MobileSheetBody>
          <MobileSheetFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={mutation.isPending}
              className="cursor-pointer"
            >
              Hủy
            </Button>
            <Button type="submit" disabled={mutation.isPending} className="cursor-pointer">
              {mutation.isPending ? "Đang lưu..." : category ? "Cập nhật" : "Thêm loại"}
            </Button>
          </MobileSheetFooter>
        </form>
      </MobileSheetContent>
    </MobileSheetDialog>
  );
}
