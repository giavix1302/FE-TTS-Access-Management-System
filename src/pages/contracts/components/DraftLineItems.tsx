import { useState, type Dispatch, type SetStateAction } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { DatePicker } from "@/components/shared/DatePicker";
import { PartnerVehiclePicker } from "@/pages/contracts/components/PartnerVehiclePicker";
import { VehicleSourceToggle, type VehicleSource } from "@/pages/contracts/components/VehicleSourceToggle";
import { CurrencyInput } from "@/components/shared/CurrencyInput";
import { getServiceCatalog } from "@/api/service-catalog.api";
import { getVehicles } from "@/api/vehicles.api";
import { usePermission } from "@/hooks/usePermission";
import { HIDDEN_FIELDS, HIDDEN_VALUE_MASK } from "@/constants/hiddenFields";
import {
  createEmptyLineDraft,
  getDraftTotal,
  type LineErrors,
  type LineItemDraft,
  type VehicleDraft,
} from "@/utils/draftLineItems";
import { formatCurrency, shortId, todayInVietnam } from "@/utils/format";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { ExtractedFileTotals } from "@/types/contract.types";

// Khối "Dịch vụ & xe" dạng nháp, dùng chung cho form Tạo hợp đồng, form Thêm phụ lục
// và form Soạn/Sửa báo giá (`withVehicles={false}`) — cùng gửi `lineItems[]`, BE trả cùng mã lỗi + field `lineItems[i]...`

// ─── Types ────────────────────────────────────────────────────────────────────
interface ServiceOption {
  id: string;
  name: string;
  description?: string;
  units: string[];
  allowVehicle: boolean;
  allowDuration: boolean;
}

// Ô chọn thêm xe của 1 dòng. Danh sách do BE lọc: `assignable` (at_yard + không còn lần giao chưa trả)
// và `exclude_ids` (xe đã chọn ở bất kỳ dòng nào của form) → không tự lọc currentContract ở FE
function LineVehicleSelect({
  enabled,
  excludeIds,
  disabled,
  onPick,
}: {
  enabled: boolean;
  excludeIds: string[];
  disabled: boolean;
  onPick: (vehicle: { id: string; label: string }) => void;
}) {
  const { data } = useQuery({
    queryKey: [...QUERY_KEYS.vehicles.all, { assignable: true, forDraft: true, excludeIds }],
    queryFn: () => getVehicles({ assignable: true, exclude_ids: excludeIds, page_size: 100 }),
    enabled,
    staleTime: 30 * 1000,
  });
  const options = data?.data ?? [];

  return (
    <Select
      value=""
      onValueChange={(v) => {
        const vehicle = options.find((o) => o.id === v);
        if (vehicle) onPick({ id: vehicle.id, label: `${vehicle.model} · ${vehicle.serialNumber}` });
      }}
      disabled={disabled}
    >
      <SelectTrigger className="w-full cursor-pointer border-border bg-bg-card">
        <SelectValue placeholder="Chọn thêm xe" />
      </SelectTrigger>
      <SelectContent>
        {options.length === 0 ? (
          <p className="px-2 py-1.5 text-sm text-text-secondary">Không còn xe nào trong bãi để gán</p>
        ) : (
          options.map((mv) => (
            <SelectItem key={mv.id} value={String(mv.id)}>
              {mv.model}
              <span className="text-text-secondary">
                {" "}· {mv.serialNumber}
                {mv.workHeight != null && ` · ${mv.workHeight} m`}
              </span>
            </SelectItem>
          ))
        )}
      </SelectContent>
    </Select>
  );
}

// Thêm xe vào dòng: xe công ty hoặc xe đối tác (HĐ nguyên tắc với đối tác chỉ có xe công ty)
function LineVehicleAdd({
  enabled,
  allowPartner,
  excludeIds,
  disabled,
  onPick,
  onQuickAddOpenChange,
}: {
  enabled: boolean;
  allowPartner: boolean;
  excludeIds: string[];
  disabled: boolean;
  onPick: (vehicle: Pick<VehicleDraft, "vehicle_id" | "label" | "partner">) => void;
  onQuickAddOpenChange: (open: boolean) => void;
}) {
  const { hasPermission } = usePermission();
  const canPickCompany = hasPermission("vehicles.view");
  const [source, setSource] = useState<VehicleSource>(canPickCompany ? "company" : "partner");
  const isPartner = allowPartner && source === "partner";
  return (
    <div className="space-y-2">
      {allowPartner && canPickCompany && <VehicleSourceToggle value={source} onChange={setSource} />}
      {isPartner ? (
        <PartnerVehiclePicker
          excludeIds={excludeIds}
          disabled={disabled}
          placeholder="Chọn thêm xe đối tác"
          onQuickAddOpenChange={onQuickAddOpenChange}
          onChange={(v) =>
            onPick({ vehicle_id: v.id, label: `${v.model} · ${v.serialNumber}`, partner: v.partnerName })
          }
        />
      ) : canPickCompany ? (
        <LineVehicleSelect
          enabled={enabled}
          excludeIds={excludeIds}
          disabled={disabled}
          onPick={(v) => onPick({ vehicle_id: v.id, label: v.label })}
        />
      ) : null}
      <p className="text-xs text-text-secondary">
        {isPartner
          ? "Chỉ hiện xe đối tác đang rảnh. Ngày giao và ngày trả nhập tay."
          : "Gán xe chỉ giữ xe cho hợp đồng. Ngày xuất bãi tự ghi khi xe chuyển sang Đang cho thuê."}
      </p>
    </div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────
interface DraftLineItemsProps {
  lineItems: LineItemDraft[];
  setLineItems: Dispatch<SetStateAction<LineItemDraft[]>>;
  lineErrors: LineErrors;
  setLineErrors: Dispatch<SetStateAction<LineErrors>>;
  /** Tổng tiền ghi trong file (AI đọc) — chỉ để đối chiếu, BE tự tính lại */
  fileTotals?: ExtractedFileTotals | null;
  /** Chỉ tải xe at_yard khi dialog đang mở */
  enabled: boolean;
  /** Tiêu đề mục (mặc định "Dịch vụ & xe") */
  title?: string;
  /** Gợi ý khi chưa có dòng nào và người dùng có quyền thêm */
  emptyHint?: string;
  /** false (báo giá): ẩn toàn bộ phần chọn xe và không tải xe at_yard. Mặc định true (HĐ / phụ lục) */
  withVehicles?: boolean;
  /** HĐ nguyên tắc với đối tác: ẩn số ngày làm, không chọn được xe đối tác */
  partnerFramework?: boolean;
  /** Nhãn dòng tổng cuối khối (mặc định "Tổng cộng") */
  totalLabel?: string;
  /** Chú thích dưới dòng tổng */
  totalNote?: string;
  /** Ẩn khối tạm tính — nơi dùng truyền khi tổng tương ứng bị ẩn theo vai trò (tổng HĐ, tổng báo giá) */
  hideTotal?: boolean;
  /**
   * true (báo giá): chọn dịch vụ xong thì điền sẵn `description` của dịch vụ vào ô Ghi chú.
   * Chỉ ghi đè khi ghi chú đang trống hoặc vẫn là mô tả của dịch vụ trước đó (chưa bị người dùng sửa).
   */
  prefillNoteFromDescription?: boolean;
}

export function DraftLineItems({
  lineItems,
  setLineItems,
  lineErrors,
  setLineErrors,
  fileTotals,
  enabled,
  title = "Dịch vụ & xe",
  emptyHint = "Chưa có dịch vụ nào",
  withVehicles = true,
  partnerFramework = false,
  totalLabel = "Tổng cộng",
  totalNote,
  hideTotal: hideTotalProp = false,
  prefillNoteFromDescription = false,
}: DraftLineItemsProps) {
  // Thiếu service_catalog.view thì GET /service-catalog trả 403 → không gọi, ẩn nút thêm dịch vụ
  const { hasPermission, isFieldHidden } = usePermission();
  const canViewCatalog = hasPermission("service_catalog.view");
  // Ẩn field theo vai trò (chỉ che khi đọc, form vẫn hiện đủ ô): thành tiền dòng bị che → bỏ khối tạm tính (tổng là cộng
  // thành tiền các dòng). Đơn giá bị che → dòng đã lưu không điền sẵn được đơn giá: PUT báo giá gửi lại TOÀN BỘ dòng
  // và `unitPrice` bắt buộc nên người dùng phải nhập lại từng dòng (validateLineDrafts chặn khi thiếu giá)
  const hideTotal = hideTotalProp || isFieldHidden(HIDDEN_FIELDS.lineItems.lineTotal);
  const needReenterPrice =
    isFieldHidden(HIDDEN_FIELDS.lineItems.unitPrice) && lineItems.some((li) => li.id != null && li.unit_price == null);
  const { data: serviceCatalogRes } = useQuery({
    queryKey: QUERY_KEYS.serviceCatalog.all,
    queryFn: () => getServiceCatalog(),
    enabled: canViewCatalog,
    staleTime: 5 * 60 * 1000,
  });
  // Dịch vụ đã xóa không còn trong danh sách → mọi dịch vụ trả về đều chọn được
  const services: ServiceOption[] = serviceCatalogRes?.data ?? [];
  const catalogEmpty = canViewCatalog && !!serviceCatalogRes && services.length === 0;
  // Xe đã chọn ở mọi dòng của form (gồm cả id xe đối tác — BE chỉ bỏ qua id lạ) → loại khỏi danh sách (BE 409 VEHICLE_ALREADY_IN_CONTRACT nếu trùng)
  const allSelectedVehicleIds = lineItems.flatMap((li) => li.vehicles.map((vehicle) => vehicle.vehicle_id));

  const draftTotal = getDraftTotal(lineItems);

  function patchLine(key: string, patch: Partial<LineItemDraft>) {
    setLineItems((prev) => prev.map((li) => (li._key === key ? { ...li, ...patch } : li)));
    setLineErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  return (
    <div className="space-y-3 border-t border-border pt-4 pb-4">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium uppercase tracking-wide">{title}</p>
        {/* Đã có dòng → nút thêm chuyển xuống dưới danh sách */}
        {/* Danh mục trống: nút mờ + lý do (chỉ ẩn khi thiếu quyền xem danh mục) */}
        {canViewCatalog && lineItems.length === 0 && (
          <AppTooltip content={catalogEmpty ? "Danh mục chưa có dịch vụ nào" : undefined}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={catalogEmpty}
              onClick={() => setLineItems((prev) => [...prev, createEmptyLineDraft()])}
              className="h-7 text-xs gap-1.5 cursor-pointer hover:bg-primary-light hover:text-primary"
            >
              <Plus className="h-3.5 w-3.5" /> Thêm dịch vụ
            </Button>
          </AppTooltip>
        )}
      </div>

      {needReenterPrice && (
        <p className="rounded-md bg-primary-light px-3 py-2 text-xs text-text-secondary">
          Đơn giá đang bị ẩn với vai trò của bạn nên không điền sẵn được. Nhập lại đơn giá của từng dòng trước khi lưu.
        </p>
      )}

      {lineItems.length === 0 ? (
        <p className="text-sm text-text-secondary py-4 px-3 text-center border border-dashed border-border rounded-lg">
          {!canViewCatalog
            ? "Bạn không có quyền xem danh mục dịch vụ. Hãy nhờ quản lý bổ sung dịch vụ sau."
            : catalogEmpty
              ? "Danh mục chưa có dịch vụ nào. Thêm dịch vụ ở mục Danh mục dịch vụ trước."
              : emptyHint}
        </p>
      ) : (
        <div className="space-y-3">
          {lineItems.map((item, index) => {
            const selectedService = services.find((service) => service.id === item.service_id);
            // Dòng đã lưu (sửa báo giá) có thể thuộc dịch vụ đã xóa / người dùng không xem được danh mục
            // → vẫn hiện tên dịch vụ hiện tại trong ô chọn
            const missingCurrentService = item.service_id !== null && !selectedService;
            // Đơn vị đã lưu có thể không còn trong danh mục → vẫn giữ trong danh sách để ô không trống
            // (sửa báo giá: giữ nguyên dịch vụ + đơn vị thì BE không kiểm tra lại theo danh mục)
            const unitOptions = selectedService
              ? item.unit && !selectedService.units.includes(item.unit)
                ? [item.unit, ...selectedService.units]
                : selectedService.units
              : item.unit
                ? [item.unit]
                : [];
            const lineError = lineErrors[item._key] ?? {};
            return (
              <div key={item._key} className="rounded-lg border border-border bg-bg-card overflow-hidden">
                {/* Header dòng: số thứ tự + xóa */}
                <div className="flex items-center justify-between border-b border-border bg-bg-page px-3 py-2">
                  <p className="text-sm font-medium text-text-primary">Dịch vụ {index + 1}</p>
                  <button
                    type="button"
                    aria-label="Xóa dòng dịch vụ"
                    onClick={() => setLineItems((prev) => prev.filter((li) => li._key !== item._key))}
                    className="rounded p-1 text-text-secondary hover:bg-error hover:text-white cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-3 p-3">
                  <div className="space-y-1.5">
                    <Label className="text-sm">
                      Dịch vụ <span className="text-error">*</span>
                    </Label>
                    <Select
                      value={item.service_id ? String(item.service_id) : ""}
                      onValueChange={(v) => {
                        const svc = services.find((s) => s.id === v);
                        if (!svc) return;
                        // Ghi chú còn nguyên (trống / đúng mô tả dịch vụ cũ) → thay bằng mô tả dịch vụ mới;
                        // người dùng đã tự sửa thì giữ nguyên
                        const prevDescription = selectedService?.description ?? "";
                        const noteUntouched = item.note.trim() === "" || item.note === prevDescription;
                        patchLine(item._key, {
                          ...(prefillNoteFromDescription && noteUntouched ? { note: svc.description ?? "" } : {}),
                          service_id: svc.id,
                          service_name: svc.name,
                          unit: svc.units[0] ?? "",
                          allow_vehicle: svc.allowVehicle,
                          allow_duration: svc.allowDuration,
                          // Dịch vụ không cho gán xe → bỏ xe đã chọn (BE 400 LINE_ITEM_VEHICLE_NOT_ALLOWED)
                          ...(svc.allowVehicle ? {} : { vehicles: [] }),
                          // Dịch vụ không tính thời gian → bỏ thời gian đã nhập (BE 400 LINE_ITEM_DURATION_NOT_ALLOWED)
                          ...(svc.allowDuration ? {} : { duration: undefined }),
                        });
                      }}
                    >
                      <SelectTrigger className="w-full cursor-pointer border-border">
                        <SelectValue placeholder="Chọn dịch vụ" />
                      </SelectTrigger>
                      <SelectContent>
                        {missingCurrentService && (
                          <SelectItem value={String(item.service_id)} disabled>
                            {item.service_name || `Dịch vụ #${shortId(item.service_id)}`}
                          </SelectItem>
                        )}
                        {services.map((s) => (
                          <SelectItem key={s.id} value={String(s.id)}>
                            {s.name} ({s.units.join(", ")})
                            {s.allowVehicle && (
                              <span className="ml-1.5 rounded-full bg-primary-light px-1.5 py-0.5 text-[10px] font-medium text-primary">
                                Có xe
                              </span>
                            )}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {lineError.serviceId && <p className="text-xs text-error">{lineError.serviceId}</p>}
                  </div>

                  {/* Đơn vị · Thời gian (nếu có) · Số lượng · Đơn giá — dịch vụ không tính thời gian thì ô dồn lên */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-sm">
                        Đơn vị <span className="text-error">*</span>
                      </Label>
                      {/* Radix Select tự bắn "" khi giá trị và danh sách đổi cùng lúc (vừa chọn dịch vụ) → bỏ qua,
                          không thì đơn vị vừa điền sẵn bị xóa */}
                      <Select value={item.unit} onValueChange={(unit) => unit && patchLine(item._key, { unit })}>
                        <SelectTrigger>
                          <SelectValue placeholder="Chọn đơn vị" />
                        </SelectTrigger>
                        <SelectContent>
                          {unitOptions.map((unit) => (
                            <SelectItem key={unit} value={unit}>
                              {unit}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {lineError.unit && <p className="text-xs text-error">{lineError.unit}</p>}
                    </div>
                    {/* Dịch vụ không tính thời gian → ẩn ô. Dòng báo giá đã lưu còn thời gian cũ → chỉ đọc
                        (BE chỉ nhận lại đúng giá trị cũ, đổi/xóa → 400) */}
                    {(item.allow_duration || item.duration != null) && (
                      <div className="space-y-1.5">
                        <Label className="text-sm">Thời gian</Label>
                        <Input
                          type="number"
                          step="any"
                          min="0"
                          placeholder="Để trống nếu không tính theo thời gian"
                          value={item.duration ?? ""}
                          disabled={!item.allow_duration}
                          onChange={(e) =>
                            patchLine(item._key, {
                              duration: e.target.value === "" ? undefined : Number(e.target.value),
                            })
                          }
                        />
                        {!item.allow_duration && (
                          <p className="text-xs text-text-secondary">
                            Dịch vụ không còn tính theo thời gian, giữ nguyên giá trị cũ
                          </p>
                        )}
                        {lineError.duration && <p className="text-xs text-error">{lineError.duration}</p>}
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <Label className="text-sm">
                        Số lượng <span className="text-error">*</span>
                      </Label>
                      <Input
                        type="number"
                        step="any"
                        min="0"
                        inputMode="decimal"
                        value={item.quantity ?? ""}
                        onChange={(e) =>
                          patchLine(item._key, {
                            quantity: e.target.value === "" ? undefined : Number(e.target.value),
                          })
                        }
                      />
                      {lineError.quantity && <p className="text-xs text-error">{lineError.quantity}</p>}
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-sm">
                        Đơn giá (₫) <span className="text-error">*</span>
                      </Label>
                      <CurrencyInput
                        value={item.unit_price}
                        onChange={(v) => patchLine(item._key, { unit_price: v })}
                        placeholder="0"
                      />
                      {lineError.unitPrice && <p className="text-xs text-error">{lineError.unitPrice}</p>}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-sm">Ghi chú</Label>
                    <Textarea
                      rows={2}
                      maxLength={500}
                      placeholder="Mô tả thêm cho dòng dịch vụ (không bắt buộc)"
                      className="resize-none"
                      value={item.note}
                      onChange={(e) => patchLine(item._key, { note: e.target.value })}
                    />
                    {lineError.note && <p className="text-xs text-error">{lineError.note}</p>}
                  </div>

                  {/* Xe của dòng — có thể chọn tối đa quantity xe */}
                  {withVehicles && item.allow_vehicle && (
                    <div className="space-y-3 rounded-md bg-bg-page p-3">
                      <div className="space-y-1.5">
                        <Label className="text-sm">
                          Xe ({item.vehicles.length}/{item.quantity ?? 0})
                        </Label>
                        {item.vehicles.length > 0 && (
                          <div className="space-y-2">
                            {item.vehicles.map((vehicleDraft, vehicleIndex) => {
                              const vehicleErrors = ["vehicleId", "partnerVehicleId", "deployDate", "workDays"]
                                .map((field) => lineError[`vehicles[${vehicleIndex}].${field}`])
                                .filter(Boolean);
                              const patchVehicle = (patch: Partial<VehicleDraft>) =>
                                patchLine(item._key, {
                                  vehicles: item.vehicles.map((entry) =>
                                    entry.vehicle_id === vehicleDraft.vehicle_id ? { ...entry, ...patch } : entry,
                                  ),
                                });
                              return (
                                <div
                                  key={vehicleDraft.vehicle_id}
                                  className="space-y-2 rounded-md border border-border bg-bg-card p-2"
                                >
                                  <div className="flex items-center justify-between text-xs font-medium text-text-primary">
                                    <span className="min-w-0 break-words">
                                      {vehicleDraft.label ?? `Xe #${shortId(vehicleDraft.vehicle_id)}`}
                                      {vehicleDraft.partner != null && (
                                        <span className="block font-normal text-warning">
                                          Xe đối tác: {vehicleDraft.partner}
                                        </span>
                                      )}
                                    </span>
                                    <button
                                      type="button"
                                      aria-label="Bỏ xe"
                                      className="cursor-pointer text-text-secondary hover:text-error"
                                      onClick={() =>
                                        patchLine(item._key, {
                                          vehicles: item.vehicles.filter(
                                            (entry) => entry.vehicle_id !== vehicleDraft.vehicle_id,
                                          ),
                                        })
                                      }
                                    >
                                      <X size={14} />
                                    </button>
                                  </div>
                                  {vehicleDraft.partner != null && (
                                    <DatePicker
                                      value={vehicleDraft.deploy_date}
                                      onChange={(deploy_date) => patchVehicle({ deploy_date })}
                                      placeholder="Ngày giao (để trống nếu chưa giao)"
                                      maxDate={todayInVietnam()}
                                    />
                                  )}
                                  {!partnerFramework && (
                                    <Input
                                      type="number"
                                      min={0}
                                      max={3650}
                                      step={1}
                                      value={vehicleDraft.work_days || ""}
                                      onChange={(event) => patchVehicle({ work_days: Number(event.target.value) })}
                                      placeholder="Số ngày làm"
                                    />
                                  )}
                                  <Input
                                    value={vehicleDraft.note}
                                    maxLength={500}
                                    onChange={(event) => patchVehicle({ note: event.target.value })}
                                    placeholder="Ghi chú giao xe"
                                  />
                                  {vehicleErrors.map((message) => (
                                    <p key={message} className="text-xs text-error">{message}</p>
                                  ))}
                                </div>
                              );
                            })}
                          </div>
                        )}
                        <LineVehicleAdd
                          enabled={enabled}
                          allowPartner={!partnerFramework}
                          excludeIds={allSelectedVehicleIds}
                          disabled={item.vehicles.length >= (item.quantity ?? 0)}
                          // Không qua patchLine: mở / đóng khối không được xóa lỗi đang hiện của dòng
                          onQuickAddOpenChange={(open) =>
                            setLineItems((prev) =>
                              prev.map((li) =>
                                li._key === item._key ? { ...li, partner_quick_add_open: open } : li,
                              ),
                            )
                          }
                          onPick={(vehicle) =>
                            patchLine(item._key, {
                              vehicles: [
                                ...item.vehicles,
                                { ...vehicle, work_days: 0, note: "" },
                              ],
                            })
                          }
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Footer dòng: thành tiền */}
                <div className="flex items-center justify-between border-t border-border px-3 py-2 text-sm">
                  <span className="text-text-secondary">Thành tiền</span>
                  <span className="font-medium text-text-primary">
                    {formatCurrency((item.unit_price ?? 0) * (item.quantity ?? 0) * (item.duration ?? 1))}
                  </span>
                </div>
              </div>
            );
          })}

          {/* Nút thêm nằm ngay dưới dịch vụ cuối → không phải cuộn lên đầu khối */}
          {canViewCatalog && !catalogEmpty && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setLineItems((prev) => [...prev, createEmptyLineDraft()])}
              className="h-9 w-full gap-1.5 border-dashed text-xs cursor-pointer hover:bg-primary-light hover:text-primary"
            >
              <Plus className="h-3.5 w-3.5" /> Thêm dịch vụ
            </Button>
          )}

          {/* Tạm tính trước VAT — tổng chính thức (kèm VAT công ty) do BE tính sau khi lưu */}
          {/* Có tổng đọc từ file → hiện thêm tiền thuế + tổng cộng theo file (gộp chung 1 khối) */}
          {hideTotal ? (
          <div className="flex items-center justify-between rounded-lg bg-primary-light px-3 py-2.5 text-sm">
            <span className="font-medium text-text-primary">{totalLabel}</span>
            <span className="font-semibold text-primary">{HIDDEN_VALUE_MASK}</span>
          </div>
          ) : (
          <div className="rounded-lg bg-primary-light px-3 py-2.5">
            {fileTotals && (
              <>
                <div className="flex items-center justify-between text-sm text-text-secondary">
                  <span>Tổng trước thuế</span>
                  <span className="font-medium text-text-primary">{formatCurrency(draftTotal)}</span>
                </div>
                {fileTotals.taxAmount != null && (
                  <div className="mt-1 flex items-center justify-between text-sm text-text-secondary">
                    <span>Tiền thuế{fileTotals.vatRate != null ? ` (${fileTotals.vatRate}%)` : ""}</span>
                    <span className="font-medium text-text-primary">{formatCurrency(fileTotals.taxAmount)}</span>
                  </div>
                )}
                <div className="my-2 border-t border-primary/15" />
              </>
            )}
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-text-primary">{totalLabel}</span>
              <span className="text-base font-semibold text-primary">
                {formatCurrency(fileTotals?.totalAmount ?? draftTotal)}
              </span>
            </div>
            {totalNote && <p className="mt-1 text-xs text-text-secondary">{totalNote}</p>}
          </div>
          )}
        </div>
      )}
    </div>
  );
}
