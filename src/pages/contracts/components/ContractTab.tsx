import { useRef, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, Pencil, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { Label } from "@/components/ui/label";
import { DatePicker } from "@/components/shared/DatePicker";
import { CurrencyInput } from "@/components/shared/CurrencyInput";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { FileCard } from "@/components/shared/FileCard";
import { InfoField, InfoSectionTitle } from "@/components/shared/InfoField";
import { MobileTwoColDialog } from "@/components/shared/MobileTwoColDialog";
import { updateContract } from "@/api/contracts.api";
import { START_DATE_MAX, START_DATE_MIN } from "@/constants/inputLimits";
import { uploadDocument } from "@/api/documents.api";
import { DocumentExtractButton } from "@/components/shared/DocumentExtractButton";
import { ContractSyncDialog } from "@/pages/contracts/components/ContractSyncDialog";
import { CONTRACT_TYPE_LABELS, isFrameworkContract } from "@/constants/contractType";
import { getContractLockedReason } from "@/constants/contractStatus";
import { HIDDEN_FIELDS } from "@/constants/hiddenFields";
import { HiddenFieldNote } from "@/components/shared/HiddenFieldNote";
import { useContractScope } from "@/hooks/useDataScope";
import { applyApiErrors, getApiErrorMessage, isConcurrentUpdateError } from "@/utils/apiError";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { validateUploadFile } from "@/utils/fileValidation";
import { formatCurrency, formatDate, formatIssueDate, toDateOnly } from "@/utils/format";
import type { ContractAutofillFields, ContractCustomer, ContractDetail } from "@/types/contract.types";

// ─── Khách hàng ───────────────────────────────────────────────────────────────
// GET /contracts/{id} không trả displayName (chỉ list có) → field theo loại khách
function CustomerInfo({ customer }: { customer: ContractCustomer }) {
  const isBusiness = customer.customerType === "business";
  const Icon = isBusiness ? Building2 : User;
  return (
    <div className="space-y-3">
      <InfoSectionTitle icon={<Icon size={13} className="shrink-0" />}>
        {customer.isPartner ? "Đối tác" : isBusiness ? "Khách hàng doanh nghiệp" : "Khách hàng cá nhân"}
      </InfoSectionTitle>
      {customer.customerType === "business" ? (
        <div className="grid grid-cols-2 gap-x-8 gap-y-3">
          <InfoField label="Tên công ty" value={customer.internationalName} wide />
          <InfoField label="Mã số thuế" value={customer.taxCode} />
          <InfoField label="Người đại diện" value={customer.representative} />
          <InfoField label="Địa chỉ" value={customer.officeAddress || customer.taxAddress} wide />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-x-8 gap-y-3">
          <InfoField label="Họ tên" value={customer.fullName} wide />
          <InfoField label="Số CCCD" value={customer.cccd} hiddenField={HIDDEN_FIELDS.customers.nationalId} />
          <InfoField
            label="Ngày cấp"
            value={formatIssueDate(customer.cccdIssueDate)}
            hiddenField={HIDDEN_FIELDS.customers.nationalIdIssueDate}
          />
          <InfoField label="Nơi cấp" value={customer.cccdIssuePlace} wide hiddenField={HIDDEN_FIELDS.customers.nationalIdIssuePlace} />
          <InfoField label="Quê quán" value={customer.hometown} wide hiddenField={HIDDEN_FIELDS.customers.hometown} />
          <InfoField
            label="Địa chỉ thường trú"
            value={customer.permanentAddress}
            wide
            hiddenField={HIDDEN_FIELDS.customers.permanentAddress}
          />
        </div>
      )}
    </div>
  );
}

// ─── ContractInfoDialog ────────────────────────────────────────────────────────
// Ngày kết thúc không nhập tay: BE tính = startDate + tổng số ngày của chuỗi thay xe dài nhất − 1.
// Ngày trừ đã chuyển sang BBNT.
const contractInfoSchema = z.object({
  contractNumber: z.string({ error: "Bắt buộc nhập số hợp đồng" }).trim().min(1, "Bắt buộc nhập số hợp đồng").max(100, "Tối đa 100 ký tự"),
  startDate: z.string({ error: "Bắt buộc chọn ngày bắt đầu" }).min(1, "Bắt buộc chọn ngày bắt đầu"),
  // Bắt buộc với HĐ thuê (kiểm ở onSubmit), HĐ nguyên tắc để trống được
  siteAddress: z.string().trim().max(500, "Tối đa 500 ký tự"),
  depositAmount: z.number().min(0, "Phải >= 0").optional(),
});

type ContractInfoForm = z.infer<typeof contractInfoSchema>;

/**
 * Sửa tay thông tin HĐ (+ "Tự điền bằng AI" đọc lại file đang gắn). Nút Thay thế / Upload file HĐ KHÔNG mở form này
 * mà mở `ContractSyncDialog` (so sánh file mới với HĐ rồi chọn thay đổi). Trên mobile tab Tài liệu vẫn cho chọn file
 * mới ngay trong form → upload tạm, Lưu gửi `documentId` qua `PUT /contracts/{id}` (BE giữ file cũ).
 * Component chỉ mount khi mở nên mỗi lần mở là state mới.
 */
function ContractInfoDialog({
  open,
  onOpenChange,
  contract,
  contractId,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  contract: ContractDetail;
  contractId: string;
}) {
  const queryClient = useQueryClient();
  const [docFile, setDocFile] = useState<File | null>(null);
  const [uploadedDoc, setUploadedDoc] = useState<{ id: string; fileName: string; sasUrl: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [extracting, setExtracting] = useState(false);
  // Tăng mỗi lần chọn file / đóng dialog → bỏ kết quả upload cũ về muộn (tránh gửi nhầm documentId)
  const uploadSeq = useRef(0);
  const replacing = !!docFile;
  const isFramework = isFrameworkContract(contract);
  // Tiền cọc lúc mở form (bị ẩn theo vai trò → undefined)
  const [initialDeposit] = useState(() => contract.depositAmount ?? undefined);

  const {
    register,
    handleSubmit,
    control,
    reset,
    setError,
    setValue,
    formState: { errors },
  } = useForm<ContractInfoForm>({
    resolver: zodResolver(contractInfoSchema),
    defaultValues: {
      contractNumber: contract.contractNumber,
      // Cắt về yyyy-MM-dd: nếu BE trả dạng DateTime thì DatePicker và phép so "đã đổi" khi lưu vẫn đúng
      startDate: toDateOnly(contract.startDate) ?? "",
      siteAddress: contract.siteAddress ?? "",
      // Bị che → null: để ô trống (không gửi khi lưu, BE giữ nguyên)
      depositAmount: initialDeposit,
    },
  });

  function handleClose(v: boolean) {
    if (!v) {
      reset(); setDocFile(null); setUploadedDoc(null);
      uploadSeq.current++;
      setExtracting(false);
      setUploading(false);
    }
    onOpenChange(v);
  }

  // Upload ngay lúc chọn file (is_temp=true) để có URL thật cho preview — blob URL cục bộ
  // không xem được DOCX/XLSX vì Office Viewer cần URL công khai. BE dọn file tạm sau 3h nếu không gắn vào HĐ.
  async function handleFileChange(f: File | null) {
    const seq = ++uploadSeq.current;
    setExtracting(false);
    setDocFile(f);
    setUploadedDoc(null);
    if (!f) {
      setUploading(false);
      return;
    }
    setUploading(true);
    try {
      const doc = await uploadDocument({ file: f, doc_type: "contract", is_temp: true });
      if (seq !== uploadSeq.current) return;
      setUploadedDoc({ id: doc.id, fileName: doc.fileName, sasUrl: doc.sasUrl });
    } catch (err) {
      if (seq !== uploadSeq.current) return;
      toast.error(getApiErrorMessage(err, "Tải file lên thất bại, vui lòng thử lại"));
      setDocFile(null);
    } finally {
      if (seq === uploadSeq.current) setUploading(false);
    }
  }

  const mutation = useMutation({
    mutationFn: async (form: ContractInfoForm) => {
      // PUT sửa từng phần: chỉ gửi field đã đổi (thay file mà không sửa gì thì chỉ gửi documentId).
      // depositAmount: xóa trống giá trị đang hiện = 0; trống từ lúc mở (bị ẩn / chưa có) → không gửi; nhập số (kể cả 0) thì gửi
      const depositAmount = form.depositAmount ?? (initialDeposit === undefined ? undefined : 0);
      await updateContract(contractId, {
        ...(form.contractNumber !== contract.contractNumber ? { contractNumber: form.contractNumber } : {}),
        ...(form.startDate !== toDateOnly(contract.startDate) ? { startDate: form.startDate } : {}),
        ...(form.siteAddress !== (contract.siteAddress ?? "") ? { siteAddress: form.siteAddress } : {}),
        ...(depositAmount !== undefined && depositAmount !== initialDeposit ? { depositAmount } : {}),
        ...(uploadedDoc ? { documentId: uploadedDoc.id } : {}),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all });
      toast.success(uploadedDoc ? "Đã thay file hợp đồng" : "Đã cập nhật thông tin hợp đồng");
      handleClose(false);
    },
    onError: (err) => {
      applyApiErrors(err, setError, ["contractNumber", "startDate", "siteAddress", "depositAmount"]);
      if (isConcurrentUpdateError(err)) handleClose(false);
    },
  });

  return (
    <MobileTwoColDialog
      open={open}
      onOpenChange={handleClose}
      title={replacing ? (contract.document ? "Thay thế file hợp đồng" : "Tải lên file hợp đồng") : "Chỉnh sửa thông tin hợp đồng"}
      file={uploadedDoc ? null : docFile}
      onFileChange={handleFileChange}
      isEdit
      existingFileName={uploadedDoc?.fileName ?? contract.document?.fileName}
      existingFileUrl={uploadedDoc?.sasUrl ?? contract.document?.sasUrl}
      uploadLabel="Kéo thả hoặc nhấp để chọn file hợp đồng mới"
    >
      <form
        id="contract-info-form"
        onSubmit={handleSubmit((d) => {
          if (!isFramework && !d.siteAddress) {
            setError("siteAddress", { message: "Bắt buộc nhập địa điểm công trường" });
            return;
          }
          mutation.mutate(d);
        })}
        // Desktop bỏ padding trái để thẳng hàng với tiêu đề dialog; mobile giữ px-5
        className="flex flex-col gap-4 px-5 sm:pl-0 py-4 flex-1"
      >
        <DocumentExtractButton<ContractAutofillFields>
          title="Thông tin hợp đồng"
          // File mới đang chọn; không chọn file mới thì đọc lại file HĐ hiện tại
          documentId={replacing ? uploadedDoc?.id : contract.document?.id}
          docType="contract"
          disabled={uploading}
          onBusyChange={setExtracting}
          seqRef={uploadSeq}
          onExtract={(fields) => {
            // Chỉ điền các ô sửa được ở đây; khách hàng / dòng dịch vụ không đổi qua form này
            const opts = { shouldDirty: true, shouldValidate: true };
            if (fields.contractNumber !== undefined) setValue("contractNumber", fields.contractNumber, opts);
            if (fields.startDate !== undefined) setValue("startDate", fields.startDate, opts);
            if (fields.siteAddress !== undefined) setValue("siteAddress", fields.siteAddress, opts);
            if (fields.depositAmount !== undefined) setValue("depositAmount", fields.depositAmount, opts);
          }}
        />

        {replacing && (
          <p className="rounded-md bg-bg-page px-3 py-2 text-xs text-text-secondary">
            {contract.document ? (
              <>Bấm Lưu sẽ dùng file này làm <b>file hợp đồng đã ký</b> thay cho file hiện tại.</>
            ) : (
              <>Bấm Lưu sẽ dùng file này làm <b>file hợp đồng đã ký</b>.</>
            )}{" "}
            Thông tin bên dưới điền sẵn từ hợp đồng, sửa hoặc dùng AI nếu file mới khác. Khách hàng và dòng dịch vụ
            không thay đổi.
          </p>
        )}

        <div className="space-y-1">
          <Label>Số hợp đồng <span className="text-error">*</span></Label>
          <Input {...register('contractNumber')} placeholder="01012026/HĐTTB/TTS-..." />
          {errors.contractNumber && (
            <p className="text-xs text-error">{errors.contractNumber.message}</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label>Ngày bắt đầu <span className="text-error">*</span></Label>
            <Controller
              control={control}
              name="startDate"
              render={({ field }) => (
                <DatePicker
                  value={field.value}
                  onChange={field.onChange}
                  minDate={START_DATE_MIN}
                  maxDate={START_DATE_MAX}
                />
              )}
            />
            {errors.startDate && (
              <p className="text-xs text-error">{errors.startDate.message}</p>
            )}
          </div>
          <div className="space-y-1">
            <Label>Tiền cọc (₫)</Label>
            <Controller
              control={control}
              name="depositAmount"
              render={({ field }) => (
                <CurrencyInput value={field.value} onChange={field.onChange} placeholder="0" />
              )}
            />
            {errors.depositAmount && (
              <p className="text-xs text-error">{errors.depositAmount.message}</p>
            )}
            <HiddenFieldNote field={HIDDEN_FIELDS.contracts.depositAmount} />
          </div>
        </div>

        <div className="space-y-1">
          <Label>{isFramework ? "Địa chỉ" : <>Địa chỉ công trường <span className="text-error">*</span></>}</Label>
          <Textarea rows={2} className="resize-none" {...register("siteAddress")} />
          {errors.siteAddress && (
            <p className="text-xs text-error">{errors.siteAddress.message}</p>
          )}
        </div>
      </form>

      <div className="px-5 py-4 border-t border-border flex justify-end gap-2 shrink-0">
        <Button
          type="button"
          variant="outline"
          onClick={() => handleClose(false)}
          className="cursor-pointer"
        >
          Hủy
        </Button>
        <Button
          type="submit"
          form="contract-info-form"
          // Thay file: phải upload tạm xong mới có documentId để gửi
          disabled={mutation.isPending || uploading || extracting || (replacing && !uploadedDoc)}
          className="cursor-pointer"
        >
          {mutation.isPending ? "Đang lưu..." : uploading ? "Đang tải file..." : "Lưu"}
        </Button>
      </div>
    </MobileTwoColDialog>
  );
}

// ─── ContractTab ──────────────────────────────────────────────────────────────
interface ContractTabProps {
  contract: ContractDetail;
  contractId: string;
  canEdit: boolean;
}

export function ContractTab({
  contract,
  contractId,
  canEdit,
}: ContractTabProps) {
  const isFramework = isFrameworkContract(contract);
  const [editInfoOpen, setEditInfoOpen] = useState(false);
  // File vừa chọn ở nút Thay thế / Upload file HĐ → mở dialog đồng bộ (so sánh file mới với HĐ). Đồng bộ chỉ có
  // khi đổi file — không có nút so với file đang gắn (form Sửa đã có "Tự điền bằng AI" đọc lại file hiện tại)
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // BE chặn PUT /contracts khi HĐ đã hoàn thành / hủy (CONTRACT_NOT_ACTIVE). Quy ước: thiếu quyền → ẩn nút;
  // có quyền mà HĐ đã đóng → nút mờ + tooltip lý do
  const { updateScopeReason } = useContractScope(contract);
  const lockedReason = getContractLockedReason(contract.status, updateScopeReason);

  return (
    <div className="space-y-4">
      {/* Section A — Thông tin hợp đồng. Header cùng kiểu với card "Dịch vụ & xe" (ServiceLinesTab) */}
      <div className="overflow-hidden rounded-lg border border-border bg-bg-card">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
          <span className="font-medium text-text-primary">
            Thông tin hợp đồng
          </span>
          {canEdit && (
            <AppTooltip content={lockedReason}>
              <Button
                variant="outline"
                size="sm"
                disabled={!!lockedReason}
                onClick={() => setEditInfoOpen(true)}
                className="cursor-pointer"
              >
                <Pencil size={14} />
                Chỉnh sửa
              </Button>
            </AppTooltip>
          )}
        </div>
        <div className="p-5">
          <CustomerInfo customer={contract.customer} />

          <Separator className="my-4" />
          <InfoSectionTitle className="mb-3">Hợp đồng</InfoSectionTitle>
          <div className="grid grid-cols-2 gap-x-8 gap-y-3">
            <InfoField label="Ngày bắt đầu" value={formatDate(contract.startDate)} />
            {/* HĐ nguyên tắc dùng lâu dài, không có ngày kết thúc */}
            {isFramework ? (
              <InfoField label="Loại hợp đồng" value={CONTRACT_TYPE_LABELS.framework} />
            ) : (
              <InfoField
                label="Ngày kết thúc"
                value={formatDate(contract.endDate)}
                hint={
                  contract.endDate
                    ? "Ngày kết thúc muộn nhất trong các xe, kể cả xe theo phụ lục (xe phụ lục tính từ ngày bắt đầu của phụ lục)"
                    : "Tự tính khi có xe được nhập số ngày làm (mục Dịch vụ & xe)"
                }
              />
            )}
            <InfoField
              label="Tiền cọc"
              value={contract.depositAmount != null ? formatCurrency(contract.depositAmount) : undefined}
              hiddenField={HIDDEN_FIELDS.contracts.depositAmount}
            />
            <InfoField label={isFramework ? "Địa chỉ" : "Địa chỉ công trường"} value={contract.siteAddress} wide />
          </div>

          <Separator className="my-4" />
          <div>
            <p className="text-xs text-text-secondary mb-2">File HĐ đã ký</p>
            {contract.document ? (
              <FileCard
                fileName={contract.document?.fileName}
                url={contract.document?.sasUrl}
                documentId={contract.document?.id}
                fileSize={contract.document.fileSizeKb * 1024}
                createdAt={contract.document.uploadedAt}
                // Không thay thẳng file: mở dialog đồng bộ (xem trước + so sánh bằng AI), bấm Lưu / Áp dụng mới thay
                onReplace={canEdit ? setPendingFile : undefined}
                replaceDisabledReason={lockedReason}
              />
            ) : (
              <div className="flex items-center gap-3">
                <span className="text-sm text-text-disabled">Chưa có file</span>
                {canEdit && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.docx,.xlsx,image/jpeg,image/png"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (!file) return;
                        // Sai định dạng / quá 20MB → báo luôn, không mở dialog rồi mới upload thất bại
                        const error = validateUploadFile(file);
                        if (error) toast.error(error);
                        else setPendingFile(file);
                      }}
                    />
                    <AppTooltip content={lockedReason}>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!!lockedReason}
                        onClick={() => fileInputRef.current?.click()}
                        className="cursor-pointer"
                      >
                        Upload file HĐ
                      </Button>
                    </AppTooltip>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Dialogs */}
      {editInfoOpen && (
        <ContractInfoDialog
          open={editInfoOpen}
          onOpenChange={setEditInfoOpen}
          contract={contract}
          contractId={contractId}
        />
      )}
      {pendingFile && (
        <ContractSyncDialog
          contract={contract}
          contractId={contractId}
          file={pendingFile}
          onClose={() => setPendingFile(null)}
        />
      )}
    </div>
  );
}
