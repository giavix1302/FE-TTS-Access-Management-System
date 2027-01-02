import { useState, useEffect, useRef } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AiExtractButton, ExtractSectionHeader, ExtractWarnings } from "@/components/shared/DocumentExtractButton";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FileUpload } from "@/components/shared/FileUpload";
import { TempFilePreview } from "@/components/shared/TempFilePreview";
import { DatePicker } from "@/components/shared/DatePicker";
import {
  MobileSheetDialog,
  MobileSheetContent,
  MobileSheetFullscreenHeader,
  MobileSheetBody,
  MobileSheetFooter,
} from "@/components/shared/MobileSheet";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import {
  createContract,
} from "@/api/contracts.api";
import { getCustomerById, getCustomerContracts } from "@/api/customers.api";
import { CONTRACT_TYPE_LABELS, isFrameworkContract } from "@/constants/contractType";
import { isContractOpen } from "@/constants/contractStatus";
import { extractDocument, uploadDocument } from "@/api/documents.api";
import { START_DATE_MAX, START_DATE_MIN } from "@/constants/inputLimits";
import { getExtractErrorMessage } from "@/utils/extractError";
import { usePermission } from "@/hooks/usePermission";
import { HIDDEN_FIELDS } from "@/constants/hiddenFields";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { cn } from "@/lib/utils";
import { getApiError, getApiErrorMessage } from "@/utils/apiError";
import { CurrencyInput } from "@/components/shared/CurrencyInput";
import type { ContractAutofillFields, ContractType, ExtractedCustomerFields } from "@/types/contract.types";
import { DraftLineItems } from "@/pages/contracts/components/DraftLineItems";
import { CustomerPicker } from "@/pages/contracts/components/CustomerPicker";
import { CreateCustomerModal } from "@/pages/contracts/components/CreateCustomerModal";
import { ReplaceLinesConfirm } from "@/pages/contracts/components/ReplaceLinesConfirm";
import {
  applyLineItemApiErrors,
  buildLineItemsPayload,
  draftsFromExtract,
  validateLineDrafts,
  validateLineLimits,
  type LineErrors,
  type LineItemDraft,
} from "@/utils/draftLineItems";

// Lỗi BE của POST /contracts: field camelCase → ô form; lineItems[i].… gắn vào đúng dòng (xem applyLineItemApiErrors)
const CONTRACT_ERROR_FIELDS: Readonly<Record<string, string>> = {
  customerId: "customer_id",
  startDate: "start_date",
  siteAddress: "site_address",
  contractNumber: "contract_number",
  depositAmount: "deposit_amount",
};

// ─── Schema ───────────────────────────────────────────────────────────────────
const contractSchema = z.object({
  contract_type: z.enum(["rental", "framework"]),
  customer_id: z.string({ error: "Bắt buộc chọn khách hàng" }).min(1, "Bắt buộc chọn khách hàng"),
  contract_number: z.string().trim().max(100, "Tối đa 100 ký tự").optional(),
  start_date: z.string({ error: "Bắt buộc chọn ngày bắt đầu" }).min(1, "Bắt buộc chọn ngày bắt đầu"),
  // Không còn số ngày kế hoạch: ngày kết thúc BE tự tính từ số ngày làm của xe
  deposit_amount: z.number().min(0, "Phải >= 0").optional(),
  site_address: z.string().trim().max(500, "Tối đa 500 ký tự").optional(),
}).superRefine((v, ctx) => {
  // HĐ nguyên tắc không gắn với một công trường
  if (v.contract_type === "rental" && !v.site_address) {
    ctx.addIssue({ code: "custom", path: ["site_address"], message: "Bắt buộc nhập địa điểm công trường" });
  }
});

type ContractForm = z.infer<typeof contractSchema>;

// Thẻ chọn loại hợp đồng ở đầu form. Không đổi được sau khi tạo
const TYPE_CARDS: { value: ContractType; description: string }[] = [
  { value: "rental", description: "Cho khách thuê xe theo công trình" },
  { value: "framework", description: "Ký một lần, dùng lâu dài với khách hàng hoặc đối tác" },
];

// Mỗi khách / đối tác thường chỉ có 1 HĐ nguyên tắc đang mở. BE không chặn nên chỉ cảnh báo
function OpenFrameworkWarning({ customerId }: { customerId: string }) {
  const { data } = useQuery({
    queryKey: QUERY_KEYS.contracts.openFramework(customerId),
    queryFn: () => getCustomerContracts(customerId, { page_size: 100 }),
    meta: { silentError: true },
  });
  const existing = (data?.data ?? []).filter((c) => isFrameworkContract(c) && isContractOpen(c.status));
  if (existing.length === 0) return null;
  return (
    <div className="flex gap-2 rounded-md bg-warning-light px-3 py-2 text-xs text-text-primary">
      <AlertTriangle size={14} className="mt-0.5 shrink-0 text-warning" />
      <p className="min-w-0">
        Khách hàng này đã có hợp đồng nguyên tắc đang mở:{" "}
        {existing.map((c, i) => (
          <span key={c.id}>
            {i > 0 && ", "}
            {/* Mở tab mới để không mất dữ liệu đang nhập */}
            <Link to={`/contracts/${c.id}`} target="_blank" className="font-medium text-primary hover:underline">
              {c.contractNumber || "Chưa có số HĐ"}
            </Link>
          </span>
        ))}
        . Nên dùng tiếp hợp đồng đó thay vì tạo thêm.
      </p>
    </div>
  );
}

// ─── CreateContractDialog ─────────────────────────────────────────────────────
interface CreateContractDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

export function CreateContractDialog({
  open,
  onOpenChange,
}: CreateContractDialogProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [uploadedDoc, setUploadedDoc] = useState<{ id: string; fileName: string; sasUrl: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  // Tăng mỗi lần chọn file / đóng dialog → bỏ kết quả upload cũ về muộn (tránh gửi nhầm documentId)
  const uploadSeq = useRef(0);
  // Đóng form / đổi file thì hủy luôn lần đọc AI đang chạy để BE dừng đọc
  const extractAbort = useRef<AbortController | null>(null);
  const [showCreateCustomer, setShowCreateCustomer] = useState(false);
  const [extractedCustomer, setExtractedCustomer] = useState<ExtractedCustomerFields | undefined>();
  const [lineItems, setLineItems] = useState<LineItemDraft[]>([]);
  // Lỗi BE theo dòng: _key của dòng → { "unit" | "vehicles[0].vehicleId"… → message }
  const [lineErrors, setLineErrors] = useState<LineErrors>({});
  const [extracting, setExtracting] = useState(false);
  const [extractUnavailable, setExtractUnavailable] = useState(false);
  const [extractWarnings, setExtractWarnings] = useState<string[]>([]);
  const [fileTotals, setFileTotals] = useState<ContractAutofillFields["fileTotals"] | null>(null);
  // Dòng AI đọc được, chờ người dùng xác nhận ghi đè các dòng đang có
  const [pendingLines, setPendingLines] = useState<Pick<ContractAutofillFields, "lineItems" | "fileTotals"> | null>(null);

  const { hasPermission, isFieldHidden } = usePermission();
  const canExtract = hasPermission("extract.use");
  const canViewContracts = hasPermission("contracts.view");

  const hasPreview = !!file;

  const {
    register,
    handleSubmit,
    control,
    reset,
    setValue,
    setError,
    watch,
    clearErrors,
    formState: { errors },
  } = useForm<ContractForm>({
    resolver: zodResolver(contractSchema),
    defaultValues: { contract_type: "rental" },
  });
  const [contractType, customerId] = watch(["contract_type", "customer_id"]);
  const isFramework = contractType === "framework";
  // Đọc cờ đối tác từ chi tiết khách: khách có thể do AI khớp hoặc vừa tạo nên không chắc có trong danh sách của ô chọn.
  // Tải lại khi quay về tab này vì người dùng có thể vừa bật "Là đối tác" ở tab khác
  const {
    data: customerRes,
    isFetching: customerFetching,
    refetch: refetchCustomer,
  } = useQuery({
    queryKey: QUERY_KEYS.customers.detail(customerId ?? ""),
    queryFn: () => getCustomerById(customerId),
    enabled: open && isFramework && !!customerId,
    staleTime: 0,
    refetchOnWindowFocus: true,
    meta: { silentError: true },
  });
  const customer = isFramework && customerId ? customerRes?.data : undefined;
  const partnerFramework = !!customer?.isPartner;
  // Chưa biết khách có phải đối tác hay không thì chưa biết có được gửi số ngày làm / xe đối tác → chặn Tạo
  const customerUnknown = isFramework && !!customerId && !customer;
  // HĐ nguyên tắc với đối tác không gán được xe đối tác (400 PARTNER_VEHICLE_NOT_ALLOWED). Chỉ lọc lúc hiện + gửi, đổi lại
  // khách / loại thì xe đã chọn vẫn còn
  const contractLines = partnerFramework
    ? lineItems.map((li) => ({ ...li, vehicles: li.vehicles.filter((v) => v.partner == null) }))
    : lineItems;
  const skippedPartnerVehicles =
    lineItems.reduce((n, li) => n + li.vehicles.length, 0) - contractLines.reduce((n, li) => n + li.vehicles.length, 0);

  // DraftLineItems chỉ thấy dòng đã lọc xe đối tác → ghép lại xe đang ẩn, nếu không sửa dòng là mất chúng
  const setContractLines: typeof setLineItems = (action) =>
    setLineItems((prev) => {
      const apply = (lines: LineItemDraft[]) => (typeof action === "function" ? action(lines) : action);
      if (!partnerFramework) return apply(prev);
      const next = apply(prev.map((li) => ({ ...li, vehicles: li.vehicles.filter((v) => v.partner == null) })));
      return next.map((li) => {
        // Đổi sang dịch vụ không gán xe thì bỏ hết xe như bình thường
        const hidden = li.allow_vehicle
          ? (prev.find((p) => p._key === li._key)?.vehicles.filter((v) => v.partner != null) ?? [])
          : [];
        return hidden.length ? { ...li, vehicles: [...li.vehicles, ...hidden] } : li;
      });
    });

  function changeContractType(next: ContractType) {
    setValue("contract_type", next);
    clearErrors();
    setLineErrors({});
  }

  function handleClose() {
    onOpenChange(false);
    reset();
    setFile(null);
    setUploadedDoc(null);
    uploadSeq.current++;
    extractAbort.current?.abort();
    setUploading(false);
    setLineItems([]);
    setLineErrors({});
    setExtractWarnings([]);
    setFileTotals(null);
    setPendingLines(null);
    setExtracting(false);
    setExtractUnavailable(false);
    setShowCreateCustomer(false);
    setExtractedCustomer(undefined);
  }

  // Upload ngay lúc chọn file (is_temp=true) để có sasUrl cho preview; khi Tạo chỉ gửi documentId.
  // Không cần xóa file khi đổi/đóng — BE tự dọn file tạm chưa gắn vào HĐ sau 3h
  async function handleFileChange(f: File | null) {
    const seq = ++uploadSeq.current;
    extractAbort.current?.abort();
    setExtracting(false);
    setFile(f);
    setUploadedDoc(null);
    setExtractWarnings([]);
    setFileTotals(null);
    setPendingLines(null);
    setExtractUnavailable(false);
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
      setFile(null);
    } finally {
      if (seq === uploadSeq.current) setUploading(false);
    }
  }

  function applyExtractedLines(data: Pick<ContractAutofillFields, "lineItems" | "fileTotals">) {
    setLineItems(draftsFromExtract(data.lineItems));
    setLineErrors({});
    setFileTotals(data.fileTotals);
    setPendingLines(null);
  }

  async function handleExtractContract() {
    if (!uploadedDoc || extracting) return;
    const seq = uploadSeq.current;
    const controller = new AbortController();
    extractAbort.current = controller;
    setExtracting(true);
    try {
      const response = await extractDocument<ContractAutofillFields>(uploadedDoc.id, "contract", { signal: controller.signal });
      // Đã đóng dialog / đổi file trong lúc AI đọc → bỏ kết quả
      if (seq !== uploadSeq.current) return;
      const fields = response.data.fields;
      if (fields.contractNumber !== undefined) setValue("contract_number", fields.contractNumber);
      if (fields.startDate !== undefined) setValue("start_date", fields.startDate);
      if (fields.siteAddress !== undefined) setValue("site_address", fields.siteAddress);
      if (fields.depositAmount !== undefined) setValue("deposit_amount", fields.depositAmount);
      if (fields.customer.status === "matched" && fields.customer.customerId != null) {
        setValue("customer_id", fields.customer.customerId);
        setExtractedCustomer(undefined);
      } else if (fields.customer.status === "new") {
        setExtractedCustomer(fields.customer.extracted);
        setShowCreateCustomer(true);
      }
      if (lineItems.length === 0) {
        applyExtractedLines(fields);
      } else {
        // Giữ dòng cũ thì tổng trong file không còn khớp với dòng sẽ gửi → không hiện
        setFileTotals(null);
        // File không có dòng nào → giữ nguyên dòng đã nhập, không cần hỏi
        if (fields.lineItems.length > 0) setPendingLines(fields);
      }
      setExtractWarnings(response.data.extraction.warnings ?? []);
      toast.success("Đã điền dữ liệu đọc từ hợp đồng");
    } catch (err) {
      if (seq !== uploadSeq.current) return;
      if (getApiError(err).code === "EXTRACT_DISABLED") setExtractUnavailable(true);
      toast.error(getExtractErrorMessage(err));
    } finally {
      if (seq === uploadSeq.current) setExtracting(false);
    }
  }

  const isDesktop = useMediaQuery("(min-width: 640px)");
  const [mobileTab, setMobileTab] = useState<"document" | "form">("document");

  useEffect(() => {
    if (file) setMobileTab("form");
  }, [file]);

  useEffect(() => {
    if (!open) setMobileTab("document");
  }, [open]);

  const mutation = useMutation({
    mutationFn: (data: ContractForm) =>
      createContract({
        contractType: data.contract_type,
        customerId: data.customer_id,
        startDate: data.start_date,
        ...(data.site_address ? { siteAddress: data.site_address } : {}),
        ...(data.contract_number?.trim() ? { contractNumber: data.contract_number.trim() } : {}),
        ...(data.deposit_amount ? { depositAmount: data.deposit_amount } : {}),
        ...(uploadedDoc?.id ? { documentId: uploadedDoc.id } : {}),
        lineItems: buildLineItemsPayload(contractLines, partnerFramework),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({
        queryKey: [...QUERY_KEYS.contracts.all],
      });
      toast.success("Đã tạo hợp đồng");
      handleClose();
      // Navigate to detail page
      const id = res?.data?.id;
      if (id) navigate(`/contracts/${id}`);
    },
    // Map theo code + field, không theo HTTP (trùng số HĐ có thể về 400 hoặc 409) — dialog giữ nguyên để bấm Lưu lại
    onError: (err) => {
      const { lineErrors: nextLineErrors, mapped } = applyLineItemApiErrors(
        err,
        contractLines,
        (name, error) => setError(name as keyof ContractForm, error),
        CONTRACT_ERROR_FIELDS,
        queryClient,
      );
      setLineErrors(nextLineErrors);
      // Form dài, ô đỏ có thể nằm ngoài màn hình
      if (mapped) toast.error("Vui lòng kiểm tra các ô báo đỏ");
    },
  });

  const formContent = (
    <form
      id="create-contract-form"
      onSubmit={handleSubmit(
        (d) => {
          if (customerUnknown) {
            if (customerFetching) toast.info("Đang tải thông tin khách hàng, vui lòng bấm lại sau giây lát");
            else toast.error("Chưa tải được thông tin khách hàng. Bấm Thử lại ở ô Khách hàng rồi tạo hợp đồng");
            return;
          }
          const lineError = validateLineDrafts(contractLines);
          if (lineError) {
            toast.error(lineError);
            return;
          }
          const limitErrors = validateLineLimits(contractLines);
          if (limitErrors) {
            setLineErrors(limitErrors);
            toast.error("Vui lòng kiểm tra các ô báo đỏ");
            return;
          }
          mutation.mutate(d);
        },
        // Lỗi validate khi đang ở tab Tài liệu (mobile) → chuyển sang tab Thông tin để thấy lỗi
        () => setMobileTab("form"),
      )}
      // Desktop bỏ padding trái để nội dung thẳng hàng với tiêu đề dialog; mobile giữ px-5
      className="flex flex-col gap-4 px-5 sm:pl-0 py-4 flex-1"
    >
              <div className="space-y-1.5">
                <Label className="text-sm">
                  Loại hợp đồng <span className="text-error">*</span>
                </Label>
                <div role="radiogroup" aria-label="Loại hợp đồng" className="grid grid-cols-2 gap-3">
                  {TYPE_CARDS.map((card) => {
                    const active = contractType === card.value;
                    return (
                      <button
                        key={card.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => !active && changeContractType(card.value)}
                        className={cn(
                          "flex cursor-pointer flex-col gap-0.5 rounded-lg border px-3 py-2.5 text-left transition-colors",
                          active
                            ? "border-primary bg-primary-light ring-1 ring-primary/20"
                            : "border-border hover:border-primary/40",
                        )}
                      >
                        <span className={cn("text-sm font-medium", active ? "text-primary" : "text-text-primary")}>
                          {CONTRACT_TYPE_LABELS[card.value]}
                        </span>
                        <span className="text-xs text-text-secondary">{card.description}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-text-secondary">Không đổi được loại sau khi tạo.</p>
              </div>

              {/* AI extract */}
              <ExtractSectionHeader
                title="Thông tin hợp đồng"
                action={
                  canExtract && (
                    <AiExtractButton
                      extracting={extracting}
                      disabled={!uploadedDoc || uploading || extractUnavailable}
                      onClick={handleExtractContract}
                    />
                  )
                }
              />

              <ExtractWarnings warnings={extractWarnings} />

              <div className="space-y-1.5">
                <Label className="text-sm">Số hợp đồng</Label>
                <Input placeholder="Để trống để hệ thống tự sinh" {...register("contract_number")} />
                {errors.contract_number && <p className="text-xs text-error">{errors.contract_number.message}</p>}
              </div>

              {/* Customer */}
              <div className="space-y-1.5">
                <Label className="text-sm">
                  {partnerFramework ? "Đối tác" : "Khách hàng"} <span className="text-error">*</span>
                </Label>
                <Controller
                  control={control}
                  name="customer_id"
                  render={({ field }) => (
                    <CustomerPicker
                      value={field.value}
                      onChange={field.onChange}
                      error={errors.customer_id?.message}
                      onOpenCreateModal={() => {
                        setExtractedCustomer(undefined);
                        setShowCreateCustomer(true);
                      }}
                    />
                  )}
                />
                {errors.customer_id && (
                  <p className="text-xs text-error">
                    {errors.customer_id.message}
                  </p>
                )}
                {customerUnknown && !customerFetching && (
                  <p className="text-xs text-error">
                    Không tải được thông tin khách hàng nên chưa biết có phải đối tác hay không.{" "}
                    <button
                      type="button"
                      onClick={() => refetchCustomer()}
                      className="cursor-pointer font-medium text-primary hover:underline"
                    >
                      Thử lại
                    </button>
                  </p>
                )}
                {isFramework && customerId && canViewContracts && <OpenFrameworkWarning customerId={customerId} />}
                {customer && !partnerFramework && (
                  <p className="text-xs text-text-secondary">
                    Khách hàng này chưa được đánh dấu là đối tác nên hợp đồng chỉ có chiều cho thuê. Nếu có thuê xe của họ,
                    bật “Là đối tác” ở{" "}
                    <Link to={`/customers/${customer.id}`} target="_blank" className="font-medium text-primary hover:underline">
                      trang khách hàng
                    </Link>
                    .
                  </p>
                )}
              </div>

              {/* Start date + Deposit */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-sm">
                    Ngày bắt đầu <span className="text-error">*</span>
                  </Label>
                  <Controller
                    control={control}
                    name="start_date"
                    render={({ field }) => (
                      <DatePicker
                        value={field.value}
                        onChange={field.onChange}
                        placeholder="Chọn ngày"
                        minDate={START_DATE_MIN}
                        maxDate={START_DATE_MAX}
                      />
                    )}
                  />
                  {errors.start_date && (
                    <p className="text-xs text-error">
                      {errors.start_date.message}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label className="text-sm">Tiền cọc (₫)</Label>
                  <Controller
                    control={control}
                    name="deposit_amount"
                    render={({ field }) => (
                      <CurrencyInput
                        value={field.value}
                        onChange={field.onChange}
                        placeholder="0"
                      />
                    )}
                  />
                  {errors.deposit_amount && (
                    <p className="text-xs text-error">
                      {errors.deposit_amount.message}
                    </p>
                  )}
                </div>
              </div>

              {/* Site address */}
              <div className="space-y-1.5">
                <Label className="text-sm">
                  {isFramework ? "Địa chỉ" : <>Địa điểm công trường <span className="text-error">*</span></>}
                </Label>
                <Textarea
                  rows={2}
                  placeholder={isFramework ? "Để trống nếu không gắn với địa điểm nào" : "Số nhà, đường, quận/huyện, tỉnh/thành..."}
                  className="resize-none"
                  {...register("site_address")}
                />
                {errors.site_address && (
                  <p className="text-xs text-error">
                    {errors.site_address.message}
                  </p>
                )}
              </div>

              {skippedPartnerVehicles > 0 && (
                <p className="rounded-md bg-warning-light px-3 py-2 text-xs text-text-primary">
                  Đã bỏ {skippedPartnerVehicles} xe đối tác: hợp đồng nguyên tắc với đối tác chỉ gán được xe công ty.
                </p>
              )}
              {/* ── Dịch vụ & xe ── mỗi dòng dịch vụ kèm xe của nó (dùng chung với form Thêm phụ lục) */}
              <DraftLineItems
                partnerFramework={partnerFramework}
                hideTotal={isFieldHidden(HIDDEN_FIELDS.contracts.totals)}
                lineItems={contractLines}
                setLineItems={setContractLines}
                lineErrors={lineErrors}
                setLineErrors={setLineErrors}
                fileTotals={fileTotals}
                enabled={open}
                emptyHint="Chưa có dịch vụ nào"
              />
    </form>
  );

  // Hỏi trước, trả lời xong mới mở form thêm khách hàng (xem showCreateCustomer && !pendingLines) — tránh 2 hộp thoại chồng nhau
  const replaceLinesConfirm = (
    <ReplaceLinesConfirm
      open={!!pendingLines}
      currentCount={lineItems.length}
      newCount={pendingLines?.lineItems.length ?? 0}
      onCancel={() => setPendingLines(null)}
      onConfirm={() => pendingLines && applyExtractedLines(pendingLines)}
    />
  );

  const footerButtons = (
    <>
      <Button type="button" variant="outline" onClick={handleClose} className="cursor-pointer">
        Hủy
      </Button>
      {/* Chưa chọn file → chưa có form (mobile: tab Thông tin còn khóa) */}
      <Button
        type="submit"
        form="create-contract-form"
        disabled={mutation.isPending || uploading || extracting || !file}
        className="cursor-pointer"
      >
        {mutation.isPending ? "Đang tạo..." : uploading ? "Đang tải file..." : "Tạo hợp đồng"}
      </Button>
    </>
  );

  const uploadPanel = (
    <div className="flex flex-col items-center justify-center h-full gap-6">
      <div className="text-center">
        <p className="text-lg font-semibold text-text-primary mb-1">
          Bắt đầu bằng cách chọn file hợp đồng
        </p>
        <p className="text-sm text-text-secondary">
          Sau khi chọn file, form nhập liệu sẽ hiện ra bên trái
        </p>
      </div>
      <div className="w-full max-w-md space-y-2">
        <FileUpload value={file} onChange={handleFileChange} label="Kéo thả hoặc nhấp để chọn file hợp đồng" />
      </div>
      <p className="text-xs text-text-secondary">PDF, DOCX, XLSX, JPEG, PNG — tối đa 20MB</p>
    </div>
  );

  // ── Mobile layout ──────────────────────────────────────────────────────────
  if (!isDesktop) {
    return (
      <MobileSheetDialog open={open} onOpenChange={handleClose}>
        <MobileSheetContent mobileVariant="fullscreen" title="Tạo hợp đồng mới">
          <MobileSheetFullscreenHeader title="Tạo hợp đồng mới" />

          {/* Tab bar */}
          <div className="flex border-b border-border shrink-0">
            <button
              type="button"
              onClick={() => setMobileTab("document")}
              className={cn(
                "flex-1 py-2.5 text-sm font-medium transition-colors cursor-pointer",
                mobileTab === "document"
                  ? "text-primary border-b-2 border-primary"
                  : "text-text-secondary",
              )}
            >
              Tài liệu
            </button>
            <button
              type="button"
              onClick={() => setMobileTab("form")}
              className={cn(
                "flex-1 py-2.5 text-sm font-medium transition-colors",
                mobileTab === "form"
                  ? "text-primary border-b-2 border-primary cursor-pointer"
                  : "text-text-disabled cursor-not-allowed",
              )}
              disabled={!file}
            >
              Thông tin
            </button>
          </div>

          <MobileSheetBody>
            {mobileTab === "document" && (
              <div className="flex flex-col gap-4 p-4">
                <FileUpload value={file} onChange={handleFileChange} label="Kéo thả hoặc nhấp để chọn file hợp đồng" />
                {file && <TempFilePreview file={file} sasUrl={uploadedDoc?.sasUrl ?? null} uploading={uploading} />}
              </div>
            )}
            {replaceLinesConfirm}
            {showCreateCustomer && !pendingLines && (
              <CreateCustomerModal
                initialValues={extractedCustomer}
                extractWarnings={extractedCustomer ? extractWarnings : undefined}
                onClose={() => setShowCreateCustomer(false)}
                onCreated={(id) => { setValue("customer_id", id); setShowCreateCustomer(false); }}
              />
            )}
            {/* Form luôn mount khi đã có file (chỉ ẩn ở tab Tài liệu): nút "Tạo hợp đồng" ở footer trỏ tới form
                qua id, form không có trong DOM thì bấm không làm gì */}
            {file && <div className={mobileTab === "form" ? "contents" : "hidden"}>{formContent}</div>}
          </MobileSheetBody>

          <MobileSheetFooter>
            {footerButtons}
          </MobileSheetFooter>
        </MobileSheetContent>
      </MobileSheetDialog>
    );
  }

  // ── Desktop layout ─────────────────────────────────────────────────────────
  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent
        className="p-0 gap-0 overflow-hidden max-h-[90vh]"
        style={{ width: "80vw", maxWidth: "80vw" }}
      >
        <DialogHeader className=" pb-4 border-b border-border shrink-0">
          <DialogTitle className="text-base font-semibold">
            Tạo hợp đồng mới
          </DialogTitle>
        </DialogHeader>

        <div
          className="flex flex-row overflow-hidden"
          style={{ height: "calc(90vh - 130px)" }}
        >
          {/* ── Left: Form — 40% dialog, ẩn khi chưa có file ── */}
          <div
            className="relative flex flex-col border-r border-border overflow-y-auto shrink-0 transition-all duration-300"
            style={{
              width: hasPreview ? "40%" : "0px",
              overflow: hasPreview ? undefined : "hidden",
            }}
          >
            {replaceLinesConfirm}
            {showCreateCustomer && !pendingLines && (
              <CreateCustomerModal
                initialValues={extractedCustomer}
                extractWarnings={extractedCustomer ? extractWarnings : undefined}
                onClose={() => setShowCreateCustomer(false)}
                onCreated={(id) => {
                  setValue("customer_id", id);
                  setShowCreateCustomer(false);
                }}
              />
            )}
            {formContent}

            {/* Footer buttons */}
            <div className="px-5 py-4 border-t border-border flex justify-end gap-2 shrink-0">
              {footerButtons}
            </div>
          </div>

          {/* ── Right: Preview — 60% dialog + min-w-0 để không tràn ── */}
          <div
            className={cn(
              "flex-1 min-w-0 overflow-hidden h-full transition-all duration-300",
              hasPreview ? "pt-4 pl-4" : "p-8",
            )}
          >
            {!hasPreview ? uploadPanel : <TempFilePreview file={file} sasUrl={uploadedDoc?.sasUrl ?? null} uploading={uploading} />}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
