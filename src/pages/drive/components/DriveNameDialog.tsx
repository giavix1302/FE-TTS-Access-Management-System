import { useForm } from "react-hook-form";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createDriveFolder, renameDriveItem } from "@/api/drive.api";
import { DRIVE_NAME_MAX } from "@/constants/drive";
import { applyApiErrors } from "@/utils/apiError";
import { isDriveGoneError, splitFileName } from "@/utils/drive";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { DriveItem } from "@/types/drive.types";

// Emoji do BE kiểm tra, lỗi trả về đúng ô `name`
const nameSchema = (maxLength: number) =>
  z.object({
    name: z
      .string()
      .trim()
      .min(1, "Vui lòng nhập tên")
      .max(maxLength, `Tối đa ${maxLength} ký tự`)
      .refine((v) => !/[\\/:*?"<>|]/.test(v), 'Tên không được chứa các ký tự \\ / : * ? " < > |'),
  });

/** Tạo thư mục (truyền `parentId`, không có = ở gốc) hoặc đổi tên (truyền `item`). Cha chỉ mount khi mở */
export function DriveNameDialog({
  item,
  parentId,
  onClose,
}: {
  item?: DriveItem;
  parentId?: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  // File: BE luôn giữ đuôi → chỉ cho sửa phần trước đuôi, đuôi hiện cố định bên cạnh
  const { stem, extension } =
    item?.kind === "file" ? splitFileName(item.name) : { stem: item?.name ?? "", extension: "" };

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<{ name: string }>({
    resolver: zodResolver(nameSchema(DRIVE_NAME_MAX - extension.length)),
    defaultValues: { name: stem },
  });

  const mutation = useMutation({
    mutationFn: ({ name }: { name: string }) =>
      item ? renameDriveItem(item.id, name + extension) : createDriveFolder({ name, parentId }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.drive.all });
      toast.success(item ? `Đã đổi tên thành “${res.data.name}”` : `Đã tạo thư mục “${res.data.name}”`);
      onClose();
    },
    onError: (err) => {
      applyApiErrors(err, setError, ["name"]);
      if (isDriveGoneError(err)) {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.drive.all });
        onClose();
      }
    },
  });

  const title = !item ? "Tạo thư mục" : item.kind === "file" ? "Đổi tên file" : "Đổi tên thư mục";

  return (
    <MobileSheetDialog open onOpenChange={(open) => !open && !mutation.isPending && onClose()}>
      <MobileSheetContent mobileVariant="sheet" title={title} className="sm:max-w-md">
        <MobileSheetHeader>
          <MobileSheetTitle>{title}</MobileSheetTitle>
        </MobileSheetHeader>
        <form
          noValidate
          onSubmit={handleSubmit((values) => (values.name === stem ? onClose() : mutation.mutate(values)))}
        >
          <MobileSheetBody>
            <div className="space-y-1">
              <Label htmlFor="drive-name">
                {extension ? "Tên file" : "Tên thư mục"} <span className="text-error">*</span>
              </Label>
              <div className="flex items-center gap-2">
                <Input id="drive-name" autoFocus autoComplete="off" {...register("name")} />
                {extension && <span className="shrink-0 text-text-secondary">{extension}</span>}
              </div>
              {errors.name && <p className="text-[length:var(--fs-sm)] text-error">{errors.name.message}</p>}
            </div>
          </MobileSheetBody>
          <MobileSheetFooter>
            <Button
              type="button"
              variant="outline"
              className="cursor-pointer"
              disabled={mutation.isPending}
              onClick={onClose}
            >
              Hủy
            </Button>
            <Button type="submit" className="cursor-pointer" disabled={mutation.isPending}>
              {mutation.isPending ? "Đang lưu..." : item ? "Đổi tên" : "Tạo thư mục"}
            </Button>
          </MobileSheetFooter>
        </form>
      </MobileSheetContent>
    </MobileSheetDialog>
  );
}
