import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, Loader2, Search, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createBusinessCustomer, createIndividualCustomer } from "@/api/customers.api";
import { ShortNameSuggestField } from "@/components/shared/ShortNameSuggestField";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { cn } from "@/lib/utils";
import { applyApiErrors, getApiError } from "@/utils/apiError";
import { lookupTaxPayer } from "@/api/tax-payers.api";
import { isValidPhone, normalizePhone, PHONE_INPUT_PATTERN, PHONE_VALIDATION_MESSAGE } from "@/utils/phone";
import type { ExtractedCustomerFields } from "@/types/contract.types";
import { TAX_PAYER_ACTIVE_STATUS } from "@/types/customer.types";
import { isValidTaxCode, normalizeTaxCode, TAX_CODE_MESSAGE } from "@/utils/taxCode";

// Dialog thêm khách hàng nhanh — dùng chung cho form Tạo hợp đồng và form Soạn báo giá.
// Mount khi cần mở (`{show && <CreateCustomerModal .../>}`); tạo xong gọi onCreated(id) để chọn sẵn KH vừa tạo.
export function CreateCustomerModal({
  onClose,
  onCreated,
  initialValues,
  extractWarnings,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
  initialValues?: ExtractedCustomerFields;
  /** Cảnh báo của lần AI đọc hợp đồng, câu về tên viết tắt hiện dưới ô đó */
  extractWarnings?: string[];
}) {
  const queryClient = useQueryClient();
  const [type, setType] = useState<"business" | "individual">(initialValues?.customerType ?? "business");

  // Business fields
  const [internationalName, setInternationalName] = useState(initialValues?.companyName ?? "");
  const [shortName, setShortName] = useState(initialValues?.shortName ?? "");
  // MST công ty 10 số, chi nhánh "0303217354-004" — gửi nguyên dấu "-" (utils/taxCode.ts)
  const [taxCode, setTaxCode] = useState(initialValues?.taxCode ?? "");
  const [taxAddress, setTaxAddress] = useState(initialValues?.address ?? "");
  const [officeAddress, setOfficeAddress] = useState(initialValues?.address ?? "");
  const [representative, setRepresentative] = useState(initialValues?.representativeName ?? "");
  const [representativeTitle, setRepresentativeTitle] = useState(initialValues?.representativeTitle ?? "");
  const [bizPhone, setBizPhone] = useState(normalizePhone(initialValues?.phone ?? ""));
  const [bizEmail, setBizEmail] = useState(initialValues?.email ?? "");

  // Individual fields
  const [fullName, setFullName] = useState(initialValues?.fullName ?? "");
  const [phone, setPhone] = useState(normalizePhone(initialValues?.phone ?? ""));
  const [cccd, setCccd] = useState(initialValues?.nationalId ?? "");
  const [email, setEmail] = useState(initialValues?.email ?? "");
  const [cccdIssueDate, setCccdIssueDate] = useState("");
  const [cccdIssuePlace, setCccdIssuePlace] = useState("");
  const [dob, setDob] = useState("");
  const [permanentAddress, setPermanentAddress] = useState(initialValues?.address ?? "");

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [looking, setLooking] = useState(false);
  const canLookup = isValidTaxCode(taxCode);

  // Tra cứu MST → điền tên công ty + địa chỉ. Chỉ gọi khi bấm nút / Enter, không gọi theo từng ký tự gõ.
  // Ô MST khóa (readOnly) trong lúc chờ nên kết quả về luôn khớp MST đang hiển thị
  async function handleLookup() {
    if (looking) return;
    if (!canLookup) {
      setErrors((current) => ({ ...current, taxCode: TAX_CODE_MESSAGE }));
      return;
    }
    setLooking(true);
    try {
      const t = await lookupTaxPayer(normalizeTaxCode(taxCode));
      // Điền nguyên taxId BE trả về — mã chi nhánh đã có sẵn dấu "-"
      setTaxCode(t.taxId);
      if (t.name) setInternationalName(t.name);
      if (t.address) {
        setTaxAddress(t.address);
        // Địa chỉ văn phòng có thể khác địa chỉ đăng ký → chỉ điền khi người dùng chưa nhập
        setOfficeAddress((current) => current || t.address!);
      }
      setErrors((current) => ({
        ...current,
        taxCode: "",
        ...(t.name ? { internationalName: "" } : {}),
      }));
      if (t.status && t.status !== TAX_PAYER_ACTIVE_STATUS) {
        toast.warning(`Tình trạng: ${t.status}`);
      } else {
        toast.success("Đã điền thông tin từ mã số thuế");
      }
    } catch (err) {
      // Map theo details[].field: lỗi gắn ô MST (400 sai định dạng, 404 không tìm thấy) hiện dưới ô; còn lại (503, 429…) toast
      const { message, details } = getApiError(err);
      const onTaxCode = details?.some((d) => d.field.toLowerCase() === "taxcode");
      if (onTaxCode) setErrors((current) => ({ ...current, taxCode: details!.find((d) => d.field.toLowerCase() === "taxcode")!.message }));
      else toast.error(message ?? "Không tra cứu được mã số thuế, vui lòng thử lại.");
    } finally {
      setLooking(false);
    }
  }

  function handleShortNameChange(value: string) {
    setShortName(value.toUpperCase());
    setErrors((current) => (current.shortName ? { ...current, shortName: "" } : current));
  }

  function validate(): boolean {
    const e: Record<string, string> = {};
    if (type === "business") {
      if (!internationalName.trim()) e.internationalName = "Bắt buộc nhập tên công ty";
      if (!shortName.trim()) e.shortName = "Bắt buộc nhập tên viết tắt";
      else if (!/^[A-Z0-9]+$/.test(shortName))
        e.shortName = "Chỉ chữ in hoa A-Z và số 0-9";
      if (!taxCode.trim()) e.taxCode = "Bắt buộc nhập mã số thuế";
      else if (!isValidTaxCode(taxCode)) e.taxCode = TAX_CODE_MESSAGE;
      if (!isValidPhone(bizPhone, false)) {
        e.bizPhone = PHONE_VALIDATION_MESSAGE;
      }
    } else {
      if (!fullName.trim()) e.fullName = "Bắt buộc nhập họ tên";
      if (!phone.trim()) e.phone = "Bắt buộc nhập số điện thoại";
      else if (!isValidPhone(phone, true)) e.phone = PHONE_VALIDATION_MESSAGE;
      if (!cccd.trim()) e.cccd = "Bắt buộc nhập số CCCD";
      else if (!/^\d{12}$/.test(cccd)) e.cccd = "Phải là 12 số";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  const mutation = useMutation({
    mutationFn: () =>
      type === "business"
        ? createBusinessCustomer({
            internationalName,
            shortName,
            taxCode: normalizeTaxCode(taxCode),
            taxAddress: taxAddress || undefined,
            officeAddress: officeAddress || undefined,
            representative: representative || undefined,
            representativeTitle: representativeTitle || undefined,
            phone: normalizePhone(bizPhone) || undefined,
            email: bizEmail || undefined,
          })
        : createIndividualCustomer({
            fullName,
            phone: normalizePhone(phone),
            nationalId: cccd,
            email: email || undefined,
            nationalIdIssueDate: cccdIssueDate || undefined,
            nationalIdIssuePlace: cccdIssuePlace || undefined,
            dateOfBirth: dob || undefined,
            permanentAddress: permanentAddress || undefined,
          }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.customers.all });
      toast.success("Đã thêm khách hàng");
      onCreated(res.data.id);
    },
    onError: (error) => {
      applyApiErrors(
        error,
        (name: string, { message }) => setErrors((current) => ({ ...current, [name]: message })),
        {
          phone: type === "business" ? "bizPhone" : "phone",
          taxCode: "taxCode",
          shortName: "shortName",
          internationalName: "internationalName",
          fullName: "fullName",
          nationalId: "cccd",
        },
      );
    },
  });

  function handleSubmit() {
    if (!validate()) return;
    mutation.mutate();
  }

  const fieldClass =
    "w-full px-3 py-2 text-sm border border-input rounded-md outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 bg-background";
  const errClass = "text-xs text-error mt-0.5";

  return (
    <Dialog open onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:!max-h-[90dvh] sm:max-w-2xl sm:!overflow-hidden sm:p-0">
      <div className="flex max-h-[90dvh] min-h-0 flex-col overflow-hidden bg-bg-card">
        {/* Header */}
        <DialogHeader className="shrink-0 border-b border-border px-5 py-4 pr-14 text-left">
          <DialogTitle className="text-base font-semibold text-text-primary">
            Thêm khách hàng mới
          </DialogTitle>
        </DialogHeader>

        {/* Type toggle */}
        <div className="px-4 pt-3 shrink-0">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setType("business")}
              className={cn(
                "flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-medium border cursor-pointer transition-colors",
                type === "business"
                  ? "bg-primary text-white border-primary"
                  : "bg-bg-page text-text-secondary border-border hover:border-primary hover:text-primary",
              )}
            >
              <Building2 className="h-4 w-4" /> Doanh nghiệp
            </button>
            <button
              type="button"
              onClick={() => setType("individual")}
              className={cn(
                "flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-medium border cursor-pointer transition-colors",
                type === "individual"
                  ? "bg-primary text-white border-primary"
                  : "bg-bg-page text-text-secondary border-border hover:border-primary hover:text-primary",
              )}
            >
              <User className="h-4 w-4" /> Cá nhân
            </button>
          </div>
        </div>

        {/* Fields */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {type === "business" ? (
            <>
              <div>
                <label className="text-xs font-medium text-text-secondary">
                  Tên đầy đủ <span className="text-error">*</span>
                </label>
                <input
                  value={internationalName}
                  onChange={(e) => setInternationalName(e.target.value)}
                  placeholder="Công ty TNHH ABC"
                  className={cn(fieldClass, "mt-1")}
                />
                {errors.internationalName && (
                  <p className={errClass}>{errors.internationalName}</p>
                )}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-medium text-text-secondary">
                    Tên viết tắt <span className="text-error">*</span>
                  </label>
                  <ShortNameSuggestField
                    companyName={internationalName}
                    value={shortName}
                    onSuggest={handleShortNameChange}
                    error={errors.shortName}
                    initialWarnings={shortName === (initialValues?.shortName ?? "") ? extractWarnings : undefined}
                    className="mt-1"
                  >
                    {(input) => (
                      <input
                        value={shortName}
                        onChange={(e) => handleShortNameChange(e.target.value)}
                        placeholder="ABC"
                        readOnly={input.readOnly}
                        className={cn(fieldClass, input.className)}
                      />
                    )}
                  </ShortNameSuggestField>
                </div>
                <div>
                  <label className="text-xs font-medium text-text-secondary">
                    Mã số thuế <span className="text-error">*</span>
                  </label>
                  <div className="relative mt-1">
                    <input
                      value={taxCode}
                      onChange={(e) => {
                        setTaxCode(e.target.value);
                        if (errors.taxCode) setErrors((current) => ({ ...current, taxCode: "" }));
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleLookup();
                        }
                      }}
                      readOnly={looking}
                      // Không dùng inputMode="numeric": bàn phím số iOS không có phím "-" của mã chi nhánh
                      className={cn(fieldClass, "pr-24")}
                    />
                    <button
                      type="button"
                      onClick={handleLookup}
                      disabled={!canLookup || looking}
                      className="absolute right-1 top-1/2 flex h-7 -translate-y-1/2 cursor-pointer items-center gap-1 rounded px-2 text-xs font-medium text-primary transition-colors hover:bg-primary-light disabled:cursor-not-allowed disabled:text-text-disabled disabled:hover:bg-transparent"
                    >
                      {looking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
                      Kiểm tra
                    </button>
                  </div>
                  {errors.taxCode && (
                    <p className={errClass}>{errors.taxCode}</p>
                  )}
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-text-secondary">
                  Người đại diện
                </label>
                <input
                  value={representative}
                  onChange={(e) => setRepresentative(e.target.value)}
                  placeholder="Nguyễn Văn A"
                  className={cn(fieldClass, "mt-1")}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-text-secondary">Chức vụ người đại diện</label>
                <input
                  value={representativeTitle}
                  onChange={(e) => setRepresentativeTitle(e.target.value)}
                  placeholder="Giám đốc"
                  className={cn(fieldClass, "mt-1")}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-medium text-text-secondary">
                    Điện thoại
                  </label>
                  <input
                    value={bizPhone}
                    onChange={(e) => {
                      setBizPhone(e.target.value);
                      if (errors.bizPhone) setErrors((current) => ({ ...current, bizPhone: "" }));
                    }}
                    onBlur={() => setBizPhone(normalizePhone(bizPhone))}
                    placeholder="0901234567"
                    inputMode="tel"
                    pattern={PHONE_INPUT_PATTERN}
                    className={cn(fieldClass, "mt-1")}
                  />
                  {errors.bizPhone && <p className={errClass}>{errors.bizPhone}</p>}
                </div>
                <div>
                  <label className="text-xs font-medium text-text-secondary">
                    Email
                  </label>
                  <input
                    value={bizEmail}
                    onChange={(e) => setBizEmail(e.target.value)}
                    placeholder="contact@..."
                    className={cn(fieldClass, "mt-1")}
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-text-secondary">
                  Địa chỉ đăng ký thuế
                </label>
                <input
                  value={taxAddress}
                  onChange={(e) => setTaxAddress(e.target.value)}
                  placeholder="123 Đường ABC..."
                  className={cn(fieldClass, "mt-1")}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-text-secondary">
                  Địa chỉ văn phòng
                </label>
                <input
                  value={officeAddress}
                  onChange={(e) => setOfficeAddress(e.target.value)}
                  placeholder="456 Đường XYZ..."
                  className={cn(fieldClass, "mt-1")}
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="text-xs font-medium text-text-secondary">
                  Họ và tên <span className="text-error">*</span>
                </label>
                <input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nguyễn Văn A"
                  className={cn(fieldClass, "mt-1")}
                />
                {errors.fullName && (
                  <p className={errClass}>{errors.fullName}</p>
                )}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-medium text-text-secondary">
                    Số điện thoại <span className="text-error">*</span>
                  </label>
                  <input
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      if (errors.phone) setErrors((current) => ({ ...current, phone: "" }));
                    }}
                    onBlur={() => setPhone(normalizePhone(phone))}
                    placeholder="0901234567"
                    inputMode="tel"
                    pattern={PHONE_INPUT_PATTERN}
                    className={cn(fieldClass, "mt-1")}
                  />
                  {errors.phone && <p className={errClass}>{errors.phone}</p>}
                </div>
                <div>
                  <label className="text-xs font-medium text-text-secondary">
                    Email
                  </label>
                  <input
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="vana@gmail.com"
                    className={cn(fieldClass, "mt-1")}
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-text-secondary">
                  Số CCCD <span className="text-error">*</span>
                </label>
                <input
                  value={cccd}
                  onChange={(e) => setCccd(e.target.value)}
                  placeholder="012345678901"
                  className={cn(fieldClass, "mt-1")}
                  maxLength={12}
                />
                {errors.cccd && <p className={errClass}>{errors.cccd}</p>}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-medium text-text-secondary">
                    Ngày cấp CCCD
                  </label>
                  <input
                    type="date"
                    value={cccdIssueDate}
                    onChange={(e) => setCccdIssueDate(e.target.value)}
                    className={cn(fieldClass, "mt-1")}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-text-secondary">
                    Ngày sinh
                  </label>
                  <input
                    type="date"
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    className={cn(fieldClass, "mt-1")}
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-text-secondary">
                  Nơi cấp CCCD
                </label>
                <input
                  value={cccdIssuePlace}
                  onChange={(e) => setCccdIssuePlace(e.target.value)}
                  placeholder="Cục Cảnh sát QLHC về TTXH"
                  className={cn(fieldClass, "mt-1")}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-text-secondary">
                  Địa chỉ thường trú
                </label>
                <input
                  value={permanentAddress}
                  onChange={(e) => setPermanentAddress(e.target.value)}
                  placeholder="123 Đường ABC..."
                  className={cn(fieldClass, "mt-1")}
                />
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-border flex justify-end gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={mutation.isPending}
            className="cursor-pointer"
          >
            Hủy
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleSubmit}
            disabled={mutation.isPending}
            className="cursor-pointer"
          >
            {mutation.isPending ? "Đang lưu..." : "Thêm khách hàng"}
          </Button>
        </div>
      </div>
      </DialogContent>
    </Dialog>
  );
}
