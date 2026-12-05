import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AiExtractButton, ExtractSectionHeader, ExtractWarnings } from "@/components/shared/DocumentExtractButton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FileUpload } from "@/components/shared/FileUpload";
import { TempFilePreview } from "@/components/shared/TempFilePreview";
import {
  MobileSheetDialog,
  MobileSheetContent,
  MobileSheetHeader,
  MobileSheetTitle,
  MobileSheetFullscreenHeader,
  MobileSheetBody,
  MobileSheetFooter,
} from "@/components/shared/MobileSheet";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useVehicleFileImport } from "@/hooks/useVehicleFileImport";
import { createVehicle, upsertVehicleProfile } from "@/api/vehicles.api";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { cn } from "@/lib/utils";
import { VehicleFormFields } from "@/pages/vehicles/components/VehicleForm";
import {
  EMPTY_VEHICLE_FORM,
  applyVehicleServerError,
  makeVehicleSchema,
  toCreateVehicleBody,
  type VehicleFormInput,
  type VehicleFormValues,
} from "@/pages/vehicles/components/vehicleForm.schema";

const createVehicleSchema = makeVehicleSchema("create");

// Lý lịch xe (PUT /vehicles/{id}/profile) chỉ nhận PDF → ô chọn file cũng chỉ nhận PDF
const PROFILE_FILE_TYPES: Record<string, string> = { "application/pdf": "PDF" };
const FORM_ID = "create-vehicle-form";

interface CreateVehicleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Dialog Thêm xe, cùng kiểu với tạo hợp đồng: chọn file lý lịch (PDF) trước → xem trước bên phải,
 * bấm "Tự điền bằng AI" để điền form bên trái. File này được lưu làm lý lịch xe ngay sau khi tạo xe.
 *
 * - Thiếu quyền dùng file (xem `useVehicleFileImport`) → bỏ qua bước chọn file, dialog 1 cột nhập tay như cũ.
 * - Đủ quyền nhưng không có file → "Nhập tay, không dùng file" mở form (không có lý lịch, thêm sau ở chi tiết xe).
 * Dialog nằm sẵn trong cha (không unmount) nên mọi đường đóng đều gọi `handleClose` để reset form + file.
 */
export function CreateVehicleDialog({ open, onOpenChange }: CreateVehicleDialogProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isDesktop = useMediaQuery("(min-width: 640px)");

  const form = useForm<VehicleFormInput, unknown, VehicleFormValues>({
    resolver: zodResolver(createVehicleSchema),
    defaultValues: EMPTY_VEHICLE_FORM,
  });
  const imp = useVehicleFileImport(form);
  const { canImport, file, uploadedDoc, uploading, extracting, unavailable, warnings } = imp;

  // Người dùng chọn nhập tay (bỏ qua bước chọn file)
  const [manual, setManual] = useState(false);
  // Tab mobile người dùng tự bấm; null = theo mặc định (chưa có file / chưa nhập tay → Tài liệu, ngược lại → Thông tin)
  const [pickedTab, setPickedTab] = useState<"document" | "form" | null>(null);
  const showForm = !canImport || !!file || manual;
  const mobileTab = pickedTab ?? (showForm ? "form" : "document");

  // Chọn / bỏ file hoặc chuyển nhập tay → quay về tab mặc định (chọn file xong tự sang Thông tin)
  function changeFile(f: File | null) {
    setPickedTab(null);
    return imp.handleFileChange(f);
  }
  function chooseManual(value: boolean) {
    setPickedTab(null);
    setManual(value);
  }

  function handleClose() {
    onOpenChange(false);
    form.reset(EMPTY_VEHICLE_FORM);
    imp.reset();
    setManual(false);
    setPickedTab(null);
  }

  const mutation = useMutation({
    mutationFn: async (values: VehicleFormValues) => {
      const res = await createVehicle(toCreateVehicleBody(values));
      // Xe đã tạo xong: lỗi lưu lý lịch KHÔNG được làm hỏng cả thao tác (bấm Lưu lại sẽ tạo trùng serial)
      let profileFailed = false;
      if (file && res?.data?.id) {
        try {
          await upsertVehicleProfile(res.data.id, file);
        } catch {
          profileFailed = true;
        }
      }
      return { res, profileFailed };
    },
    onSuccess: ({ res, profileFailed }) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.vehicles.all });
      toast.success("Thêm xe thành công");
      if (profileFailed) {
        toast.warning("Chưa lưu được lý lịch xe. Bạn có thể tải lên lại ở trang chi tiết xe.");
      }
      handleClose();
      // Sang trang chi tiết để thêm ảnh / bảo hiểm / kiểm định
      if (res?.data?.id) navigate(`/vehicles/${res.data.id}`);
    },
    onError: (err: unknown) => {
      applyVehicleServerError(err, form, "create");
    },
  });

  const busy = mutation.isPending || uploading || extracting;

  const form_ = (padded: boolean) => (
    <form
      id={FORM_ID}
      // Lỗi validate khi đang ở tab Tài liệu (mobile) → chuyển sang tab Thông tin để thấy lỗi
      onSubmit={form.handleSubmit(
        (v) => mutation.mutate(v),
        () => setPickedTab("form"),
      )}
      className={cn("flex flex-col gap-4 flex-1", padded && "px-5 sm:pl-0 py-4")}
    >
      {canImport && (
        <ExtractSectionHeader
          title="Thông tin xe"
          action={
          <div className="flex items-center gap-2">
            {file ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={uploading || extracting || mutation.isPending}
                onClick={() => changeFile(null)}
                className="h-7 text-xs cursor-pointer"
              >
                Đổi file
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => chooseManual(false)}
                className="h-7 text-xs cursor-pointer"
              >
                Chọn file lý lịch
              </Button>
            )}
            {file && (
              <AiExtractButton
                extracting={extracting}
                disabled={!uploadedDoc || uploading || unavailable}
                onClick={imp.handleExtract}
              />
            )}
          </div>
          }
        />
      )}

      <ExtractWarnings warnings={warnings} />

      <VehicleFormFields form={form} mode="create" />
    </form>
  );

  const footerButtons = (
    <>
      <Button
        type="button"
        variant="outline"
        className="border-border text-text-secondary cursor-pointer"
        onClick={handleClose}
        disabled={mutation.isPending}
      >
        Hủy
      </Button>
      <Button
        type="submit"
        form={FORM_ID}
        className="bg-primary hover:bg-primary-dark text-white cursor-pointer"
        // Chưa chọn file / chưa chọn nhập tay → chưa có form để lưu
        disabled={busy || !showForm}
      >
        {mutation.isPending ? "Đang lưu..." : uploading ? "Đang tải file..." : "Lưu"}
      </Button>
    </>
  );

  const uploadPanel = (
    <div className="flex flex-col items-center justify-center h-full gap-6">
      <div className="text-center">
        <p className="text-lg font-semibold text-text-primary mb-1">Bắt đầu bằng cách chọn file lý lịch xe</p>
        <p className="text-sm text-text-secondary">
          File sẽ được lưu làm lý lịch xe, và có thể nhờ AI điền sẵn thông tin vào form
        </p>
      </div>
      <div className="w-full max-w-md">
        <FileUpload
          value={file}
          onChange={changeFile}
          acceptedTypes={PROFILE_FILE_TYPES}
          label="Kéo thả hoặc nhấp để chọn file lý lịch xe"
        />
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => chooseManual(true)}
        className="text-text-secondary cursor-pointer"
      >
        Nhập tay, không dùng file
      </Button>
    </div>
  );

  // ── Không dùng được file (thiếu quyền): 1 cột như trước, mọi kích thước ──
  if (!canImport) {
    return (
      <MobileSheetDialog open={open} onOpenChange={(o) => !o && handleClose()}>
        <MobileSheetContent mobileVariant="fullscreen" className="sm:max-w-2xl">
          <MobileSheetHeader>
            <MobileSheetTitle>Thêm xe mới</MobileSheetTitle>
          </MobileSheetHeader>
          <MobileSheetBody>{form_(false)}</MobileSheetBody>
          <MobileSheetFooter>{footerButtons}</MobileSheetFooter>
        </MobileSheetContent>
      </MobileSheetDialog>
    );
  }

  // ── Mobile: 2 tab Tài liệu / Thông tin ──
  if (!isDesktop) {
    return (
      <MobileSheetDialog open={open} onOpenChange={(o) => !o && handleClose()}>
        <MobileSheetContent mobileVariant="fullscreen" title="Thêm xe mới">
          <MobileSheetFullscreenHeader title="Thêm xe mới" />

          <div className="flex border-b border-border shrink-0">
            <button
              type="button"
              onClick={() => setPickedTab("document")}
              className={cn(
                "flex-1 py-2.5 text-sm font-medium transition-colors cursor-pointer",
                mobileTab === "document" ? "text-primary border-b-2 border-primary" : "text-text-secondary",
              )}
            >
              Tài liệu
            </button>
            <button
              type="button"
              onClick={() => setPickedTab("form")}
              disabled={!showForm}
              className={cn(
                "flex-1 py-2.5 text-sm font-medium transition-colors",
                mobileTab === "form"
                  ? "text-primary border-b-2 border-primary cursor-pointer"
                  : showForm
                    ? "text-text-secondary cursor-pointer"
                    : "text-text-disabled cursor-not-allowed",
              )}
            >
              Thông tin
            </button>
          </div>

          <MobileSheetBody>
            {mobileTab === "document" && (
              <div className="flex flex-col gap-4 p-4">
                <FileUpload
                  value={file}
                  onChange={changeFile}
                  acceptedTypes={PROFILE_FILE_TYPES}
                  label="Kéo thả hoặc nhấp để chọn file lý lịch xe"
                />
                {file ? (
                  <div className="h-[420px]">
                    <TempFilePreview file={file} sasUrl={uploadedDoc?.sasUrl ?? null} uploading={uploading} />
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => chooseManual(true)}
                    className="text-text-secondary cursor-pointer"
                  >
                    Nhập tay, không dùng file
                  </Button>
                )}
              </div>
            )}
            {/* Form luôn mount (chỉ ẩn khi ở tab Tài liệu): nút Lưu ở footer trỏ tới form qua id,
                form không có trong DOM thì bấm Lưu không làm gì */}
            {showForm && <div className={mobileTab === "form" ? "contents" : "hidden"}>{form_(true)}</div>}
          </MobileSheetBody>

          <MobileSheetFooter>{footerButtons}</MobileSheetFooter>
        </MobileSheetContent>
      </MobileSheetDialog>
    );
  }

  // ── Desktop: form 40% bên trái (ẩn tới khi chọn file / nhập tay), file bên phải ──
  return (
    <Dialog open={open} onOpenChange={(o) => !o && handleClose()}>
      <DialogContent className="p-0 gap-0 overflow-hidden max-h-[90vh]" style={{ width: "80vw", maxWidth: "80vw" }}>
        <DialogHeader className="pb-4 border-b border-border shrink-0">
          <DialogTitle className="text-base font-semibold">Thêm xe mới</DialogTitle>
        </DialogHeader>

        <div className="flex flex-row overflow-hidden" style={{ height: "calc(90vh - 130px)" }}>
          {/* Left: form */}
          <div
            className="relative flex flex-col border-r border-border overflow-y-auto shrink-0 transition-all duration-300"
            style={{ width: showForm ? "40%" : "0px", overflow: showForm ? undefined : "hidden" }}
          >
            {form_(true)}
            <div className="px-5 py-4 border-t border-border flex justify-end gap-2 shrink-0">{footerButtons}</div>
          </div>

          {/* Right: upload / xem trước file */}
          <div
            className={cn(
              "flex-1 min-w-0 overflow-hidden h-full transition-all duration-300",
              file ? "pt-4 pl-4" : "p-8",
            )}
          >
            {file ? (
              <TempFilePreview file={file} sasUrl={uploadedDoc?.sasUrl ?? null} uploading={uploading} />
            ) : (
              uploadPanel
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
