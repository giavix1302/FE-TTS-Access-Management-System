import { useEffect, useRef, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CurrencyInput } from "@/components/shared/CurrencyInput";
import { DatePicker } from "@/components/shared/DatePicker";
import { DocumentExtractButton } from "@/components/shared/DocumentExtractButton";
import { HiddenFieldsBanner } from "@/components/shared/HiddenFieldNote";
import { MobileTwoColDialog } from "@/components/shared/MobileTwoColDialog";
import { getCompanySettings } from "@/api/company.api";
import {
  createPartnerInvoice,
  createPaymentRequest,
  updatePartnerInvoice,
  updatePaymentRequest,
} from "@/api/contracts.api";
import { uploadDocument } from "@/api/documents.api";
import { HIDDEN_FIELDS } from "@/constants/hiddenFields";
import { getServiceErrorMessage } from "@/constants/serviceErrors";
import { usePermission } from "@/hooks/usePermission";
import { ContractPicker, type ContractChoice } from "@/pages/contracts/components/ContractPicker";
import { applyApiErrors, getApiErrorMessage, isConcurrentUpdateError } from "@/utils/apiError";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type {
  InvoiceAutofillFields,
  PartnerInvoice,
  PaymentRequest,
  PaymentRequestAutofillFields,
} from "@/types/contract.types";

// Form Thêm / Sửa dùng chung cho Đề nghị thanh toán và Hóa đơn đối tác: cùng phần số, ngày, 3 khoản tiền, ghi chú, file.
// Khác: đề nghị có Nội dung; hóa đơn có Ký hiệu + hợp đồng khách. Quy tắc tiền giống InvoicesTab.
// Chỉ mount khi mở nên mỗi lần mở là state mới.

type Kind = "payment_request" | "partner_invoice";

const TEXT: Record<Kind, { noun: string; title: string; number: string; date: string; upload: string }> = {
  payment_request: {
    noun: "đề nghị thanh toán",
    title: "Thông tin đề nghị thanh toán",
    number: "Số đề nghị",
    date: "Ngày đề nghị",
    upload: "Kéo thả hoặc nhấp để chọn file đề nghị thanh toán",
  },
  partner_invoice: {
    noun: "hóa đơn đối tác",
    title: "Thông tin hóa đơn đối tác",
    number: "Số hóa đơn",
    date: "Ngày hóa đơn",
    upload: "Kéo thả hoặc nhấp để chọn file hóa đơn đối tác xuất",
  },
};

// Field BE → ô form
const ERROR_FIELDS: Readonly<Record<string, string>> = {
  invoiceSymbol: "symbol",
  invoiceNumber: "number",
  requestNumber: "number",
  invoiceDate: "date",
  requestDate: "date",
  content: "content",
  subtotal: "subtotal",
  taxAmount: "taxAmount",
  totalAmount: "totalAmount",
  note: "note",
  customerContractId: "customerContract",
};

const buildSchema = (kind: Kind, amountsOptional: boolean) =>
  z
    .object({
      symbol: z.string().trim().max(20, "Tối đa 20 ký tự"),
      number: z.string().trim().max(100, "Tối đa 100 ký tự"),
      date: z.string().min(1, "Bắt buộc chọn ngày"),
      content: z.string().trim().max(500, "Tối đa 500 ký tự"),
      note: z.string().trim().max(500, "Tối đa 500 ký tự"),
      customerContract: z.custom<ContractChoice | undefined>(),
      subtotal: z.number().min(0, "Phải >= 0").optional(),
      vatRatePercent: z.number({ error: "Bắt buộc nhập % thuế" }).min(0, "Phải >= 0").max(100, "Tối đa 100"),
      taxAmount: z.number().min(0, "Phải >= 0").optional(),
    })
    .superRefine((v, ctx) => {
      const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
      if (kind === "partner_invoice" && !v.symbol) issue("symbol", "Bắt buộc nhập ký hiệu hóa đơn");
      // Sửa mà tiền đang bị ẩn theo vai trò: để trống cả hai = giữ nguyên
      if (amountsOptional && v.subtotal == null && v.taxAmount == null) return;
      if (v.subtotal == null) issue("subtotal", "Bắt buộc nhập tiền trước thuế");
      if (v.taxAmount == null) issue("taxAmount", "Bắt buộc nhập tiền thuế");
      if (v.subtotal === 0 && v.taxAmount === 0) issue("subtotal", "Tổng tiền phải lớn hơn 0");
    });

type FinanceForm = z.infer<ReturnType<typeof buildSchema>> & { totalAmount?: never };

type Props = {
  contractId: string;
  onClose: () => void;
  /** Thêm xong → mở luôn bản ghi vừa tạo ở phần chi tiết */
  onCreated: (id: string) => void;
} & ({ kind: "payment_request"; editItem?: PaymentRequest } | { kind: "partner_invoice"; editItem?: PartnerInvoice });

export function FinanceRecordDialog(props: Props) {
  const { contractId, kind, editItem, onClose, onCreated } = props;
  const text = TEXT[kind];
  const isEdit = !!editItem;
  const queryClient = useQueryClient();
  const { hasPermission, isFieldHidden } = usePermission();
  const totalsKey = kind === "payment_request" ? HIDDEN_FIELDS.paymentRequests.totals : HIDDEN_FIELDS.partnerInvoices.totals;
  // Chụp lúc mở form: quyền có thể đổi khi form đang mở
  const [amountsHidden] = useState(() => isEdit && isFieldHidden(totalsKey));

  const [docFile, setDocFile] = useState<File | null>(null);
  const [uploadedDoc, setUploadedDoc] = useState<{ id: string; fileName: string; sasUrl: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [extracting, setExtracting] = useState(false);
  // Tăng mỗi lần chọn file / đóng dialog → bỏ kết quả upload, AI về muộn
  const uploadSeq = useRef(0);

  // Cùng key với InvoicesTab. Thiếu company.view → VAT mặc định 8%
  const { data: companyRes } = useQuery({
    queryKey: QUERY_KEYS.companySettings,
    queryFn: getCompanySettings,
    staleTime: 5 * 60 * 1000,
    enabled: hasPermission("company.view"),
  });
  const defaultVatRate: number = companyRes?.data?.[0]?.vatRate ?? 8;

  const [defaults] = useState<FinanceForm>(() => {
    const subtotal = editItem?.subtotal ?? undefined;
    const taxAmount = editItem?.taxAmount ?? undefined;
    const linked = props.kind === "partner_invoice" ? props.editItem?.customerContract : undefined;
    return {
      symbol: props.kind === "partner_invoice" ? (props.editItem?.invoiceSymbol ?? "") : "",
      number: (props.kind === "partner_invoice" ? props.editItem?.invoiceNumber : props.editItem?.requestNumber) ?? "",
      date: (props.kind === "partner_invoice" ? props.editItem?.invoiceDate : props.editItem?.requestDate) ?? "",
      content: (props.kind === "payment_request" ? props.editItem?.content : undefined) ?? "",
      note: editItem?.note ?? "",
      customerContract: linked && {
        id: linked.id,
        // Chỉ có id = HĐ ngoài phạm vi được xem
        label: linked.contractNumber || linked.customerName
          ? [linked.contractNumber || "Chưa có số HĐ", linked.customerName].filter(Boolean).join(" · ")
          : "Hợp đồng khác",
      },
      subtotal,
      taxAmount,
      vatRatePercent:
        subtotal && taxAmount != null ? Math.round((taxAmount / subtotal) * 10000) / 100 : defaultVatRate,
    };
  });

  const {
    register,
    handleSubmit,
    control,
    watch,
    setValue,
    getValues,
    setError,
    formState: { errors },
  } = useForm<FinanceForm>({
    resolver: zodResolver(buildSchema(kind, amountsHidden)) as never,
    defaultValues: defaults,
  });

  const [subtotal, taxAmount] = watch(["subtotal", "taxAmount"]);
  // Tổng luôn là trước thuế + thuế, không cho sửa tay
  const total = subtotal != null && taxAmount != null ? subtotal + taxAmount : undefined;

  // % thuế / tiền thuế đã do người dùng hoặc AI điền → không ghi đè bằng mức của công ty về muộn
  const taxTouched = useRef(false);

  // Chỉ tính lại khi người dùng đổi trước thuế / % thuế. Không dùng effect: mở form sửa hoặc AI điền sẽ bị tính đè
  // từ % đã làm tròn
  function recalcTax() {
    const v = getValues();
    if (v.subtotal == null || v.vatRatePercent == null || Number.isNaN(v.vatRatePercent)) return;
    setValue("taxAmount", Math.round(v.subtotal * v.vatRatePercent) / 100, { shouldValidate: true });
  }

  // Cài đặt công ty tải xong sau khi mở form thêm → thay mức 8% tạm bằng mức thật
  const companyVatRate: number | undefined = companyRes?.data?.[0]?.vatRate;
  useEffect(() => {
    if (isEdit || companyVatRate == null || taxTouched.current) return;
    setValue("vatRatePercent", companyVatRate);
    recalcTax();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyVatRate]);

  function handleClose() {
    uploadSeq.current++;
    onClose();
  }

  // Upload ngay lúc chọn file để có link thật cho preview (Office Viewer không đọc được blob URL)
  async function handleFileChange(f: File | null) {
    const seq = ++uploadSeq.current;
    setExtracting(false);
    setDocFile(f);
    setUploadedDoc(null);
    setUploading(!!f);
    if (!f) return;
    try {
      const doc = await uploadDocument({ file: f, doc_type: kind, is_temp: true });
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

  function handleExtract(fields: Partial<PaymentRequestAutofillFields & InvoiceAutofillFields>) {
    const opts = { shouldValidate: true };
    const number = fields.requestNumber ?? fields.invoiceNumber;
    const date = fields.requestDate ?? fields.invoiceDate;
    if (fields.invoiceSymbol != null) setValue("symbol", fields.invoiceSymbol, opts);
    if (number != null) setValue("number", number, opts);
    if (date != null) setValue("date", date, opts);
    if (fields.content != null) setValue("content", fields.content, opts);
    if (fields.note != null) setValue("note", fields.note, opts);
    if (fields.subtotal != null) setValue("subtotal", fields.subtotal, opts);
    if (fields.taxAmount != null) {
      taxTouched.current = true;
      setValue("taxAmount", fields.taxAmount, opts);
    }
    if (fields.subtotal && fields.taxAmount != null) {
      setValue("vatRatePercent", Math.round((fields.taxAmount / fields.subtotal) * 10000) / 100);
    }
    // File không có tiền thuế → tính từ %
    if (fields.subtotal != null && fields.taxAmount == null) recalcTax();
  }

  const mutation = useMutation({
    mutationFn: async (v: FinanceForm): Promise<string | undefined> => {
      const amounts =
        v.subtotal != null && v.taxAmount != null
          ? { subtotal: v.subtotal, taxAmount: v.taxAmount, totalAmount: v.subtotal + v.taxAmount }
          : undefined;
      const documentId = uploadedDoc?.id;
      // Sửa: "" = xóa. Thêm: để trống thì không gửi
      const optional = (value: string) => (isEdit ? value : value || undefined);

      if (kind === "payment_request") {
        const body = {
          requestNumber: optional(v.number),
          requestDate: v.date,
          content: optional(v.content),
          note: optional(v.note),
          documentId,
        };
        if (editItem) {
          await updatePaymentRequest(contractId, editItem.id, { ...body, ...amounts });
          return undefined;
        }
        return (await createPaymentRequest(contractId, { ...body, ...amounts! })).data?.id;
      }

      const body = {
        invoiceSymbol: v.symbol,
        invoiceNumber: optional(v.number),
        invoiceDate: v.date,
        note: optional(v.note),
        documentId,
      };
      const linkId = v.customerContract?.id;
      if (editItem) {
        const oldLinkId = defaults.customerContract?.id;
        await updatePartnerInvoice(contractId, editItem.id, {
          ...body,
          ...amounts,
          ...(linkId === oldLinkId ? {} : linkId ? { customerContractId: linkId } : { unlinkCustomerContract: true }),
        });
        return undefined;
      }
      return (
        await createPartnerInvoice(contractId, {
          ...body,
          ...amounts!,
          ...(linkId ? { customerContractId: linkId } : {}),
        })
      ).data?.id;
    },
    onSuccess: (createdId) => {
      // contracts.all gồm cả summary + hóa đơn đối tác hiện ở HĐ thuê của khách
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all });
      toast.success(`${isEdit ? "Đã cập nhật" : "Đã thêm"} ${text.noun}`);
      if (createdId) onCreated(createdId);
      handleClose();
    },
    onError: (err) => {
      applyApiErrors(err, setError, ERROR_FIELDS, getServiceErrorMessage(err));
      if (isConcurrentUpdateError(err)) handleClose();
    },
  });

  const required = <span className="text-error">*</span>;
  const fieldError = (message?: string) => message && <p className="text-xs text-error">{message}</p>;

  return (
    <MobileTwoColDialog
      open
      onOpenChange={(v) => !v && handleClose()}
      title={`${isEdit ? "Chỉnh sửa" : "Thêm"} ${text.noun}`}
      file={uploadedDoc ? null : docFile}
      onFileChange={handleFileChange}
      isEdit={isEdit || !!uploadedDoc}
      existingFileName={uploadedDoc?.fileName ?? editItem?.document?.fileName}
      existingFileUrl={uploadedDoc?.sasUrl ?? editItem?.document?.sasUrl}
      uploadLabel={text.upload}
    >
      <form
        id="finance-record-form"
        onSubmit={handleSubmit((v) => mutation.mutate(v))}
        className="flex flex-1 flex-col gap-4 px-5 py-4 sm:pl-0"
      >
        <DocumentExtractButton<Partial<PaymentRequestAutofillFields & InvoiceAutofillFields>>
          title={text.title}
          documentId={uploadedDoc?.id ?? editItem?.document?.id}
          docType={kind}
          disabled={uploading}
          onBusyChange={setExtracting}
          seqRef={uploadSeq}
          onExtract={handleExtract}
        />

        {isEdit && <HiddenFieldsBanner fields={[totalsKey]} />}

        <div className="grid grid-cols-2 gap-3">
          {kind === "partner_invoice" && (
            <div className="space-y-1">
              <Label>Ký hiệu {required}</Label>
              <Input {...register("symbol")} maxLength={20} placeholder="C26TAA" />
              {fieldError(errors.symbol?.message)}
            </div>
          )}
          <div className="space-y-1">
            <Label>{text.number}</Label>
            <Input {...register("number")} maxLength={100} />
            {fieldError(errors.number?.message)}
          </div>
          <div className={kind === "partner_invoice" ? "col-span-2 space-y-1" : "space-y-1"}>
            <Label>
              {text.date} {required}
            </Label>
            <Controller
              control={control}
              name="date"
              render={({ field }) => <DatePicker value={field.value} onChange={field.onChange} />}
            />
            {fieldError(errors.date?.message)}
          </div>
        </div>

        {kind === "partner_invoice" && (
          <div className="space-y-1">
            <Label>Phục vụ hợp đồng khách</Label>
            <Controller
              control={control}
              name="customerContract"
              render={({ field }) => (
                <ContractPicker
                  kind="customer"
                  clearable
                  value={field.value}
                  onChange={field.onChange}
                  placeholder="Tìm số hợp đồng, tên khách hàng..."
                  emptyText="Chưa có hợp đồng nào với khách"
                />
              )}
            />
            {fieldError(errors.customerContract?.message as string | undefined)}
            <p className="text-xs text-text-secondary">
              Chọn để tính chi phí này vào chênh lệch của hợp đồng khách. Có thể để trống.
            </p>
          </div>
        )}

        {kind === "payment_request" && (
          <div className="space-y-1">
            <Label>Nội dung</Label>
            <Textarea
              rows={2}
              maxLength={500}
              placeholder="Thanh toán phí thuê xe nâng tự hành"
              {...register("content")}
            />
            {fieldError(errors.content?.message)}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label>Tổng trước thuế {!amountsHidden && required}</Label>
            <Controller
              control={control}
              name="subtotal"
              render={({ field }) => (
                <CurrencyInput
                  value={field.value}
                  onChange={(value) => {
                    field.onChange(value);
                    recalcTax();
                  }}
                />
              )}
            />
            {fieldError(errors.subtotal?.message)}
          </div>
          <div className="space-y-1">
            <Label>Thuế suất (%) {required}</Label>
            <Input
              type="number"
              min={0}
              max={100}
              step="any"
              {...register("vatRatePercent", {
                valueAsNumber: true,
                onChange: () => {
                  taxTouched.current = true;
                  recalcTax();
                },
              })}
            />
            {fieldError(errors.vatRatePercent?.message)}
          </div>
          <div className="space-y-1">
            <Label>Tiền thuế {!amountsHidden && required}</Label>
            <Controller
              control={control}
              name="taxAmount"
              render={({ field }) => (
                <CurrencyInput
                  value={field.value}
                  onChange={(value) => {
                    taxTouched.current = true;
                    field.onChange(value);
                  }}
                />
              )}
            />
            {fieldError(errors.taxAmount?.message)}
          </div>
          <div className="space-y-1">
            <Label>Tổng tiền</Label>
            <CurrencyInput value={total} onChange={() => {}} disabled />
            {fieldError((errors as { totalAmount?: { message?: string } }).totalAmount?.message)}
          </div>
        </div>

        <div className="space-y-1">
          <Label>Ghi chú</Label>
          <Textarea rows={3} maxLength={500} {...register("note")} />
          {fieldError(errors.note?.message)}
        </div>
      </form>

      <div className="flex shrink-0 justify-end gap-2 border-t border-border px-5 py-4">
        <Button type="button" variant="outline" onClick={handleClose} className="cursor-pointer">
          Hủy
        </Button>
        <Button
          type="submit"
          form="finance-record-form"
          disabled={mutation.isPending || uploading || extracting}
          className="cursor-pointer"
        >
          {mutation.isPending ? "Đang lưu..." : uploading ? "Đang tải file..." : "Lưu"}
        </Button>
      </div>
    </MobileTwoColDialog>
  );
}
