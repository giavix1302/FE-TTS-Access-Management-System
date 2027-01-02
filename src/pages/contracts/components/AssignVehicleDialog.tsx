import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  MobileSheetDialog,
  MobileSheetContent,
  MobileSheetHeader,
  MobileSheetTitle,
  MobileSheetBody,
  MobileSheetFooter,
} from "@/components/shared/MobileSheet";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { DatePicker } from "@/components/shared/DatePicker";
import { SearchPicker } from "@/components/shared/SearchPicker";
import { addContractVehicle } from "@/api/contracts.api";
import { getVehicles } from "@/api/vehicles.api";
import { getServiceErrorMessage } from "@/constants/serviceErrors";
import { isFrameworkContract, isPartnerFramework } from "@/constants/contractType";
import { useDebounce } from "@/hooks/useDebounce";
import { usePermission } from "@/hooks/usePermission";
import { applyApiErrors, getApiError, isConcurrentUpdateError } from "@/utils/apiError";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { PickOption } from "@/pages/contracts/components/PickList";
import { PartnerVehiclePicker, type PartnerVehicleChoice } from "@/pages/contracts/components/PartnerVehiclePicker";
import { VehicleSourceToggle, type VehicleSource } from "@/pages/contracts/components/VehicleSourceToggle";
import { todayInVietnam } from "@/utils/format";
import { PARTNER_QUICK_ADD_OPEN_MESSAGE, vehicleLabel } from "@/utils/partnerVehicle";
import { suggestWorkDays, type LineView } from "@/utils/contractLines";
import type { ContractDetail, ContractVehicle } from "@/types/contract.types";

interface AssignVehicleDialogProps {
  contractId: string;
  /** HĐ nguyên tắc: chỉ gán xe công ty, không có số ngày làm */
  contract: Pick<ContractDetail, "contractType" | "customer">;
  /** Dòng dịch vụ được gán xe; undefined = đóng dialog */
  line?: LineView;
  /** Có = đang gán xe thay thế cho lần giao này. */
  replaces?: ContractVehicle;
  onClose: () => void;
}

export function AssignVehicleDialog({ line, onClose, ...rest }: AssignVehicleDialogProps) {
  return (
    <MobileSheetDialog open={!!line} onOpenChange={(v) => !v && onClose()}>
      {/* key theo dòng → form mount lại với state sạch mỗi lần mở, không cần reset trong effect */}
      {line && <AssignVehicleForm key={line.id} line={line} onClose={onClose} {...rest} />}
    </MobileSheetDialog>
  );
}

function AssignVehicleForm({
  contractId,
  contract,
  line,
  replaces,
  onClose,
}: Omit<AssignVehicleDialogProps, "line"> & { line: LineView }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const isFramework = isFrameworkContract(contract);
  // Với đối tác: không số ngày làm, chỉ gán xe công ty
  const partnerFramework = isPartnerFramework(contract);
  const { hasPermission } = usePermission();
  // GET /vehicles cần vehicles.view; xe đối tác chỉ cần contracts.view. HĐ nguyên tắc với đối tác không gán được xe đối tác
  const canPickCompany = hasPermission("vehicles.view");
  const canPickPartner = !partnerFramework;
  const [source, setSource] = useState<VehicleSource>(canPickCompany ? "company" : "partner");
  const isPartner = source === "partner";
  const [partnerVehicle, setPartnerVehicle] = useState<PartnerVehicleChoice>();
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [deployDate, setDeployDate] = useState<string>();
  // Giữ cả option đã chọn: danh sách lọc từ server nên xe đã chọn có thể không còn trong trang kết quả
  const [selectedVehicle, setSelectedVehicle] = useState<PickOption | undefined>();
  const vehicleId = isPartner ? partnerVehicle?.id : selectedVehicle?.id;
  // Đề xuất từ dòng (1 Tháng → 30 ngày…); form mount lại theo key={line.id} nên chỉ cần khởi tạo 1 lần.
  // Xe thay thế chỉ làm phần còn lại của dòng → không điền sẵn
  const suggestedDays = replaces || partnerFramework ? undefined : suggestWorkDays(line);
  const [workDays, setWorkDays] = useState(suggestedDays ?? 0);
  const [note, setNote] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const debouncedSearch = useDebounce(search.trim(), 300);

  // `assignable`: BE chỉ trả xe at_yard và không còn lần giao nào chưa trả (ở bất kỳ HĐ nào), lọc trước khi phân trang
  const { data: vehiclesRes, isLoading } = useQuery({
    queryKey: [...QUERY_KEYS.vehicles.all, { assignable: true, forContract: true, search: debouncedSearch }],
    queryFn: () =>
      getVehicles({
        assignable: true,
        page_size: 50,
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
      }),
    staleTime: 30 * 1000,
    enabled: canPickCompany && !isPartner,
  });

  const options = (vehiclesRes?.data ?? []).map((v) => ({
    id: v.id,
    primary: v.model,
    secondary: v.serialNumber,
    badge: v.workHeight != null ? `${v.workHeight} m` : undefined,
  }));

  const mutation = useMutation({
    mutationFn: () =>
      addContractVehicle(contractId, {
        lineItemId: line.id,
        ...(isPartner
          ? { partnerVehicleId: vehicleId!, ...(deployDate ? { deployDate } : {}) }
          : { vehicleId: vehicleId! }),
        ...(partnerFramework ? {} : { workDays }),
        ...(note.trim() ? { note: note.trim() } : {}),
        ...(replaces ? { replacesContractVehicleId: replaces.id } : {}),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all });
      toast.success("Đã gán xe vào dòng dịch vụ", {
        ...(workDays === 0 && !isFramework
          ? { description: "Nhớ nhập số ngày làm cho xe để tính ngày kết thúc hợp đồng." }
          : {}),
      });
      onClose();
    },
    onError: (err) => {
      // Xe không ở bãi / còn lần giao chưa trả → lỗi nằm ở ô chọn xe (map theo field, không theo 400 / 409)
      applyApiErrors(
        err,
        (name: string, { message }) => setFieldErrors((current) => ({ ...current, [name]: message })),
        ["vehicleId", "partnerVehicleId", "deployDate", "workDays", "note"],
        getServiceErrorMessage(err),
      );
      // 409 / 404: dữ liệu đang lệch với BE → đồng bộ lại HĐ và danh sách xe
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.detail(contractId) });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.vehicles.all });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.partnerVehiclesAll });
      const code = getApiError(err).code;
      // Đóng để refetch detail ẩn nút Gán xe (cờ allowVehicle đổi giữa chừng / HĐ đã đóng / dòng bị xóa)
      if (
        isConcurrentUpdateError(err) ||
        code === "CONTRACT_NOT_ACTIVE" ||
        code === "LINE_ITEM_NOT_FOUND" ||
        code === "LINE_ITEM_VEHICLE_NOT_ALLOWED" ||
        code === "LINE_ITEM_VEHICLE_ON_SITE" ||
        code === "VEHICLE_ALREADY_REPLACED"
      ) {
        onClose();
      }
    },
  });

  return (
    <MobileSheetContent mobileVariant="sheet" className="min-w-0 max-w-full sm:!max-h-[90dvh] sm:max-w-md sm:!overflow-x-hidden sm:!overflow-y-auto">
      <MobileSheetHeader>
        <MobileSheetTitle>{replaces ? "Gán xe thay thế" : "Gán xe vào dòng dịch vụ"}</MobileSheetTitle>
      </MobileSheetHeader>

      <form
        className="min-w-0 max-w-full overflow-x-hidden"
        onSubmit={(e) => {
          e.preventDefault();
          if (!vehicleId) return;
          if (quickAddOpen) {
            toast.error(PARTNER_QUICK_ADD_OPEN_MESSAGE);
            return;
          }
          setFieldErrors({});
          mutation.mutate();
        }}
      >
        <MobileSheetBody className="min-w-0 max-w-full">
          <div className="min-w-0 rounded-md bg-bg-page px-3 py-2">
            <p className="text-[length:var(--fs-sm)] text-text-secondary">Dòng dịch vụ</p>
            <AppTooltip content={line.service.name} onlyWhenTruncated>
              <p className="truncate text-[length:var(--fs-base)] font-medium text-text-primary">
                {line.service.name}
                <span className="font-normal text-text-secondary">
                  {" "}
                  {/* Dòng thuê xe: quantity là số xe, thời lượng nằm ở duration (cùng cách diễn giải với formatLineCalculation) */}
                  ·{" "}
                  {line.service.allowVehicle
                    ? `${line.quantity} xe${line.duration != null ? ` × ${line.duration} ${line.unit}` : ""}`
                    : `${line.quantity} ${line.unit}`}
                </span>
              </p>
            </AppTooltip>
            {replaces && (
              <p className="mt-1 truncate text-[length:var(--fs-sm)] text-text-secondary">
                Thay cho xe {vehicleLabel(replaces.vehicle)}
              </p>
            )}
          </div>

          <div className="min-w-0 max-w-full space-y-1.5">
            <Label>
              Xe <span className="text-error">*</span>
            </Label>
            {canPickPartner && canPickCompany && (
              <VehicleSourceToggle
                value={source}
                onChange={(next) => {
                  setSource(next);
                  setFieldErrors({});
                }}
              />
            )}
            {isPartner ? (
              <PartnerVehiclePicker
                value={partnerVehicle}
                onQuickAddOpenChange={setQuickAddOpen}
                onChange={(vehicle) => {
                  setPartnerVehicle(vehicle);
                  setFieldErrors((current) => ({ ...current, partnerVehicleId: "" }));
                }}
              />
            ) : (
              <SearchPicker
                value={selectedVehicle?.id}
                valueLabel={selectedVehicle && `${selectedVehicle.primary} · ${selectedVehicle.secondary}`}
                options={options}
                onPick={(id) => {
                  setSelectedVehicle(options.find((o) => o.id === id));
                  setFieldErrors((current) => ({ ...current, vehicleId: "" }));
                }}
                search={search}
                onSearchChange={setSearch}
                loading={isLoading}
                placeholder="Tìm theo model hoặc số serial..."
                emptyText={search.trim() ? "Không tìm thấy xe phù hợp" : "Không có xe nào trong bãi"}
              />
            )}
            {(fieldErrors.vehicleId || fieldErrors.partnerVehicleId) && (
              <p className="text-[length:var(--fs-sm)] text-error">
                {fieldErrors.partnerVehicleId || fieldErrors.vehicleId}
              </p>
            )}
            <p className="text-[length:var(--fs-sm)] text-text-secondary">
              {isPartner
                ? "Chỉ hiện xe đối tác đang rảnh."
                : "Chỉ hiện xe Trong bãi và chưa gán vào hợp đồng nào. Gán xe chỉ giữ xe cho hợp đồng, ngày " +
                  "xuất bãi tự ghi khi xe chuyển sang Đang cho thuê."}
            </p>
          </div>

          {isPartner && (
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label>Ngày giao</Label>
                {deployDate && (
                  <button
                    type="button"
                    onClick={() => setDeployDate(undefined)}
                    className="cursor-pointer text-[length:var(--fs-sm)] text-primary hover:underline"
                  >
                    Bỏ chọn
                  </button>
                )}
              </div>
              <DatePicker
                value={deployDate}
                onChange={setDeployDate}
                placeholder="Để trống nếu chưa giao"
                maxDate={todayInVietnam()}
              />
              {fieldErrors.deployDate && (
                <p className="text-[length:var(--fs-sm)] text-error">{fieldErrors.deployDate}</p>
              )}
            </div>
          )}

          {!partnerFramework && <div className="space-y-1">
            <Label htmlFor="assign-work-days">Số ngày làm</Label>
            <Input
              id="assign-work-days"
              type="number"
              min={0}
              max={3650}
              step={1}
              placeholder="0"
              // 0 hiện thành ô trống: giữ số 0 trong ô thì gõ tiếp sẽ ra "030"
              value={workDays || ""}
              onChange={(e) => setWorkDays(Number(e.target.value))}
            />
            {fieldErrors.workDays && (
              <p className="text-[length:var(--fs-sm)] text-error">{fieldErrors.workDays}</p>
            )}
            {isFramework && (
              <p className="text-[length:var(--fs-sm)] text-text-secondary">
                Để trống nếu chưa biết. Có nhập thì hệ thống nhắc khi xe đến hạn trả.
              </p>
            )}
            {suggestedDays != null && (
              <p className="text-[length:var(--fs-sm)] text-text-secondary">
                Gợi ý theo dòng dịch vụ ({line.duration ?? 1} {line.unit} ≈ {suggestedDays} ngày)
                {workDays !== suggestedDays && (
                  <>
                    {" · "}
                    <button
                      type="button"
                      onClick={() => setWorkDays(suggestedDays)}
                      className="cursor-pointer text-primary underline-offset-2 hover:underline"
                    >
                      Dùng gợi ý
                    </button>
                  </>
                )}
              </p>
            )}
            {replaces && (
              <p className="text-[length:var(--fs-sm)] text-text-secondary">
                Nhập số ngày xe này làm, không cộng dồn với xe được thay.
              </p>
            )}
            {line.addendumId != null && (
              <p className="text-[length:var(--fs-sm)] text-text-secondary">
                Dòng thuộc phụ lục: số ngày được tính từ ngày bắt đầu phụ lục.
              </p>
            )}
          </div>}

          <div className="space-y-1">
            <Label htmlFor="assign-note">Ghi chú</Label>
            <Textarea
              id="assign-note"
              rows={2}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            {fieldErrors.note && (
              <p className="text-[length:var(--fs-sm)] text-error">{fieldErrors.note}</p>
            )}
          </div>
        </MobileSheetBody>

        <MobileSheetFooter>
          <Button type="button" variant="outline" onClick={onClose} className="cursor-pointer">
            Hủy
          </Button>
          <Button
            type="submit"
            disabled={mutation.isPending || !vehicleId}
            className="cursor-pointer"
          >
            {mutation.isPending ? "Đang lưu..." : "Gán xe"}
          </Button>
        </MobileSheetFooter>
      </form>
    </MobileSheetContent>
  );
}
