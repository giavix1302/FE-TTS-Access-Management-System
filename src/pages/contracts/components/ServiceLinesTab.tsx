import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarCheck, CornerDownRight, Info, Pencil, Plus, Trash2, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import { EmptyState } from "@/components/shared/EmptyState";
import { removeContractVehicle, deleteLineItem, getIncidents } from "@/api/contracts.api";
import { getVehicleStatusBadge } from "@/constants/vehicleStatus";
import { getServiceErrorMessage } from "@/constants/serviceErrors";
import { getContractLockedReason, isContractOpen } from "@/constants/contractStatus";
import { useContractScope } from "@/hooks/useDataScope";
import { usePermission } from "@/hooks/usePermission";
import { cn } from "@/lib/utils";
import { getApiError } from "@/utils/apiError";
import {
  buildLineViews,
  formatLineCalculation,
  getLineSlots,
  splitLinesByAddendum,
  type LineView,
} from "@/utils/contractLines";
import { formatCurrency, formatDate, formatMoney, toDateOnly } from "@/utils/format";
import { HIDDEN_FIELDS, HIDDEN_VALUE_MASK } from "@/constants/hiddenFields";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { LineItemDialog } from "@/pages/contracts/components/LineItemDialog";
import { AssignVehicleDialog } from "@/pages/contracts/components/AssignVehicleDialog";
import { PartnerDateDialog } from "@/pages/contracts/components/PartnerDateDialog";
import { isPartnerFramework } from "@/constants/contractType";
import { getPartnerDeliveryBadge, isPartnerVehicle, vehicleLabel } from "@/utils/partnerVehicle";
import { EditDeploymentDialog } from "@/pages/contracts/components/EditDeploymentDialog";
import type { Addendum, ContractDetail, ContractVehicle, LineItem } from "@/types/contract.types";

const ICON_BTN = "h-8 w-8 cursor-pointer p-0";
const SUB_LABEL = "text-[length:var(--fs-xs)] font-medium uppercase tracking-wide text-text-secondary";

interface DeploymentSegmentProps {
  cv: ContractVehicle;
  /** Lần giao này là xe thay thế (nằm dưới xe bị thay trong cùng card) */
  isReplacement: boolean;
  /** Đã có xe thay thế → làm xám icon (nền xám do DeploymentCard) */
  replaced: boolean;
  /** contracts.update — mở được form ở MỌI trạng thái HĐ (HĐ đã đóng chỉ sửa ghi chú) */
  canEdit: boolean;
  /** contracts.update: hiện nút gỡ xe / gán xe thay thế (bị chặn do trạng thái thì mờ, không ẩn) */
  canWrite: boolean;
  /** HĐ đã đóng → lý do khóa (nút mờ + tooltip); HĐ còn mở → undefined */
  lockedReason?: string;
  /** HĐ nằm ngoài phạm vi contracts.update → khóa luôn nút sửa (kể cả ghi chú) */
  scopeLockedReason?: string;
  /** Có sự cố replacement nhưng chưa có xe thay */
  awaiting: boolean;
  /** HĐ nguyên tắc với đối tác: không có số ngày làm */
  hideWorkDays: boolean;
  /** Xe đối tác chưa trả: mở hộp nhập ngày giao / ngày trả (xe đối tác không có trạng thái để đổi) */
  onEnterDate: () => void;
  onEdit: () => void;
  onRemove: () => void;
  onReplace?: () => void;
}

// Một cặp nhãn + giá trị trên dòng thông số
function InlineStat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
      <span className="text-text-secondary">{label}</span>
      <span className="font-medium tabular-nums">{children}</span>
    </span>
  );
}

const Divider = () => (
  <span aria-hidden className="text-border">
    |
  </span>
);

// 1 lần giao xe trong card: phần trên = icon (căn giữa 2 hàng) + xe/trạng thái/thao tác + Ngày xuất/trả/số ngày;
// phần dưới (tách riêng) = ghi chú + nút gán xe thay thế.
// Badge trạng thái + nút gỡ chỉ cho lần giao chưa trả — badge là trạng thái LIVE của xe, không phải của lần giao.
function DeploymentSegment({
  cv,
  isReplacement,
  replaced,
  canEdit,
  canWrite,
  lockedReason,
  scopeLockedReason,
  awaiting,
  hideWorkDays,
  onEnterDate,
  onEdit,
  onRemove,
  onReplace,
}: DeploymentSegmentProps) {
  const active = !cv.returnDate;
  const isPartner = isPartnerVehicle(cv.vehicle);
  const badge = isPartner ? getPartnerDeliveryBadge(cv) : getVehicleStatusBadge(cv.vehicle.status ?? "");
  const deployLabel = isPartner ? "ngày giao" : "ngày xuất bãi";
  const showEnterDate = isPartner && active && canWrite;
  // Ghi được ngày xuất / số ngày làm khi có quyền và HĐ còn mở (HĐ đóng chỉ sửa ghi chú)
  const canWriteDates = canWrite && !lockedReason;
  const editLabel = canWriteDates
    ? `Sửa ${deployLabel}${hideWorkDays ? "" : " / số ngày làm"} / ghi chú`
    : "Sửa ghi chú";
  // Gỡ chỉ được khi HĐ còn mở, xe chưa trả và chưa xuất bãi (chưa có sự cố — BE kiểm tra)
  const removeBlockedReason =
    lockedReason ??
    (!active
      ? "Xe đã trả, không gỡ được"
      : cv.deployDate
        ? isPartner
          ? "Xe đã giao, không thể gỡ. Muốn kết thúc hãy nhập ngày trả"
          : "Xe đã xuất bãi, không thể gỡ. Muốn kết thúc hãy đổi trạng thái xe về Trong bãi"
        : undefined);

  return (
    <div>
      <div className="flex items-center gap-3 px-3 py-2.5">
        {isReplacement && (
          <CornerDownRight size={22} strokeWidth={2.75} className="shrink-0 text-text-secondary" aria-hidden />
        )}
        <div
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-bg-card",
            active && !replaced ? "text-primary shadow-sm" : "text-text-secondary",
          )}
        >
          <Truck size={22} />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {/* Xe đã có xe thay → làm nhạt chữ (không làm nhạt nút thao tác) */}
            <div
              className={cn("flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5", replaced && "opacity-60")}
            >
              {/* Chỉ cắt tên xe (tối đa ~15rem) để serial luôn thấy đủ; tooltip hiện khi tên bị cắt.
                  Serial là tag vuông viền mảnh (khác badge trạng thái bo tròn) → tách rõ 2 loại thông tin */}
              <div className="flex min-w-0 items-center gap-2.5">
                <AppTooltip content={cv.vehicle.model} onlyWhenTruncated>
                  {/* Xe đối tác: id không phải id của /vehicles → không có trang để mở */}
                  {isPartner ? (
                    <span className="block min-w-0 max-w-[15rem] truncate text-[length:var(--fs-base)] font-semibold leading-5 text-text-primary">
                      {cv.vehicle.model}
                    </span>
                  ) : (
                    <Link
                      to={`/vehicles/${cv.vehicle.id}`}
                      className="block min-w-0 max-w-[15rem] truncate text-[length:var(--fs-base)] font-semibold leading-5 text-text-primary hover:text-primary hover:underline"
                    >
                      {cv.vehicle.model}
                    </Link>
                  )}
                </AppTooltip>
                <span className="inline-flex h-5 shrink-0 items-center justify-center rounded border border-border bg-bg-card px-1.5 font-mono text-[length:var(--fs-xs)] leading-none text-text-secondary">
                  {cv.vehicle.serialNumber}
                </span>
              </div>
              {active && (
                <span
                  className={cn(
                    "inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[length:var(--fs-xs)] font-medium leading-none",
                    badge.className,
                  )}
                >
                  {badge.label}
                </span>
              )}
              {isPartner && (
                <span className="inline-flex min-h-5 items-center rounded-full bg-warning-light px-2 py-0.5 text-[length:var(--fs-xs)] font-medium text-warning">
                  Xe đối tác: {cv.vehicle.partnerName}
                </span>
              )}
              {isReplacement && <span className="text-[length:var(--fs-xs)] text-warning">Xe thay thế</span>}
              {awaiting && <span className="text-[length:var(--fs-xs)] text-warning">Đang chờ xe thay thế</span>}
            </div>

            <div className="flex shrink-0 items-center gap-0.5">
              {canEdit && (
                <AppTooltip content={scopeLockedReason ?? editLabel}>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!!scopeLockedReason}
                    onClick={onEdit}
                    className={ICON_BTN}
                    aria-label={editLabel}
                  >
                    <Pencil size={14} />
                  </Button>
                </AppTooltip>
              )}
              {canWrite && (
                <AppTooltip content={removeBlockedReason ?? "Gỡ xe khỏi dòng dịch vụ"}>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!!removeBlockedReason}
                    onClick={onRemove}
                    className={cn(ICON_BTN, "hover:bg-error hover:text-white")}
                    aria-label="Gỡ xe khỏi dòng dịch vụ"
                  >
                    <Trash2 size={14} />
                  </Button>
                </AppTooltip>
              )}
            </div>
          </div>

          <div
            className={cn(
              "mt-1 flex flex-wrap items-center gap-x-3.5 gap-y-0.5 border-t border-dashed border-border pt-2 text-[length:var(--fs-sm)] text-text-primary",
              replaced && "opacity-60",
            )}
          >
            <InlineStat label={isPartner ? "Ngày giao:" : "Ngày xuất bãi:"}>
              {cv.deployDate ? (
                formatDate(toDateOnly(cv.deployDate))
              ) : (
                <span className="font-normal text-text-secondary">{isPartner ? "Chưa giao" : "Chưa xuất"}</span>
              )}
            </InlineStat>
            <Divider />
            <InlineStat label="Ngày trả xe:">
              {cv.returnDate ? (
                <span className="text-success">{formatDate(toDateOnly(cv.returnDate))}</span>
              ) : (
                <span className="font-normal text-warning">Chưa trả</span>
              )}
            </InlineStat>
            {!hideWorkDays && <Divider />}
            {/* Gán xe mới luôn có workDays = 0 → nhắc nhập (endDate HĐ cộng workDays theo chuỗi thay xe) */}
            {hideWorkDays ? null : cv.workDays > 0 ? (
              <InlineStat label="Số ngày làm:">{cv.workDays} ngày</InlineStat>
            ) : canWriteDates ? (
              <button
                type="button"
                onClick={onEdit}
                className="cursor-pointer text-warning underline-offset-2 hover:underline"
              >
                Nhập số ngày làm
              </button>
            ) : (
              <span className="text-warning">Chưa nhập số ngày</span>
            )}
          </div>
        </div>
      </div>

      {/* Phần dưới tách riêng (ghi chú + gán xe thay thế) để icon chỉ căn giữa 2 hàng phía trên */}
      {(cv.note || onReplace || showEnterDate) && (
        <div className="flex flex-wrap items-center gap-3 border-t border-border/70 px-3 py-2">
          <div className="min-w-0 flex-1">
            {cv.note && (
              <AppTooltip content={cv.note} onlyWhenTruncated>
                <p className={cn("truncate text-[length:var(--fs-sm)] text-text-secondary", replaced && "opacity-60")}>
                  <span className="font-medium">Ghi chú:</span> <span className="italic">{cv.note}</span>
                </p>
              </AppTooltip>
            )}
          </div>
          {showEnterDate && (
            <AppTooltip content={lockedReason}>
              <Button
                variant="outline"
                size="sm"
                disabled={!!lockedReason}
                onClick={onEnterDate}
                className="shrink-0 cursor-pointer bg-bg-card"
              >
                <CalendarCheck size={14} />
                {cv.deployDate ? "Nhập ngày trả" : "Nhập ngày giao"}
              </Button>
            </AppTooltip>
          )}
          {onReplace && (
            <AppTooltip content={lockedReason}>
              <Button
                variant="outline"
                size="sm"
                disabled={!!lockedReason}
                onClick={onReplace}
                className="shrink-0 cursor-pointer bg-bg-card"
              >
                <Plus size={14} />
                Gán xe thay thế
              </Button>
            </AppTooltip>
          )}
        </div>
      )}
    </div>
  );
}

// 1 card = 1 chuỗi thay xe: xe gốc ở trên, xe thay thế (và xe thay của xe thay…) nối bên dưới cùng card.
// Card nổi (nền xanh) khi trong chuỗi còn xe chưa trả.
function DeploymentCard({
  chain,
  renderSegment,
}: {
  chain: ContractVehicle[];
  renderSegment: (cv: ContractVehicle, isReplacement: boolean, replaced: boolean) => React.ReactNode;
}) {
  const active = chain.some((d) => !d.returnDate);
  return (
    <div
      className={cn(
        "divide-y overflow-hidden rounded-lg border",
        active ? "divide-primary/20 border-primary/30 bg-primary-light/40" : "divide-border border-border bg-bg-page",
      )}
    >
      {/* Xe đã có xe thay (mọi xe trừ cuối chuỗi) → nền xám để nổi bật xe đang thay thế */}
      {chain.map((cv, i) => {
        const replaced = i < chain.length - 1;
        return (
          <div key={cv.id} className={cn(replaced && "bg-bg-page")}>
            {renderSegment(cv, i > 0, replaced)}
          </div>
        );
      })}
    </div>
  );
}

interface LineBlockProps {
  line: LineView;
  index: number;
  canEdit: boolean;
  /** contracts.update — hiện nút sửa / xóa dòng (HĐ đóng → mờ, không ẩn) */
  canWriteLines: boolean;
  /** contracts.update + xem được ít nhất 1 nguồn xe — hiện nút gán xe */
  canAssign: boolean;
  /** HĐ đã đóng → lý do khóa; còn mở → undefined */
  lockedReason?: string;
  /** HĐ ngoài phạm vi contracts.update → khóa cả nút sửa lần giao */
  scopeLockedReason?: string;
  onEditLine: () => void;
  onDeleteLine: () => void;
  onAssign: () => void;
  onEditCv: (cv: ContractVehicle) => void;
  onRemoveCv: (cv: ContractVehicle) => void;
  onReplaceCv: (cv: ContractVehicle) => void;
  onEnterDateCv: (cv: ContractVehicle) => void;
  hideWorkDays: boolean;
  /** Id các lần giao đã có sự cố replacement */
  replacementIncidentCvIds: Set<string>;
}

function LineBlock({
  line,
  index,
  canEdit,
  canWriteLines,
  canAssign,
  lockedReason,
  scopeLockedReason,
  onEditLine,
  onDeleteLine,
  onAssign,
  onEditCv,
  onRemoveCv,
  onReplaceCv,
  onEnterDateCv,
  hideWorkDays,
  replacementIncidentCvIds,
}: LineBlockProps) {
  const { isFieldHidden } = usePermission();
  const unitPriceHidden = isFieldHidden(HIDDEN_FIELDS.lineItems.unitPrice);
  const lineTotalHidden = isFieldHidden(HIDDEN_FIELDS.lineItems.lineTotal);
  const hasVehicles = line.deployments.length > 0;
  const deleteBlockedReason =
    lockedReason ??
    (!hasVehicles
      ? undefined
      : line.deployments.some((d) => d.deployDate)
        ? "Dòng đã có xe xuất bãi, không thể xóa"
        : "Dòng đã có xe, gỡ xe trước");
  const { occupied, awaitingIds } = getLineSlots(line.deployments, replacementIncidentCvIds);
  // allowVehicle = false là loại dịch vụ không có xe (vận chuyển…), không phải trạng thái → vẫn ẩn vùng xe
  const canUseVehicleActions = canAssign && line.service.allowVehicle;
  const assignBlockedReason =
    lockedReason ?? (occupied >= line.quantity ? `Dòng đã đủ ${line.quantity} xe` : undefined);

  // Gom chuỗi thay xe: mỗi lần giao bị thay tối đa 1 lần (1 sự cố replacement / lần giao) nên chuỗi là thẳng.
  // Gốc = lần giao không thay cho ai (hoặc xe bị thay không thuộc dòng này — phòng dữ liệu lạ).
  const chains = useMemo(() => {
    const ids = new Set(line.deployments.map((d) => d.id));
    const replacementOf = new Map<string, ContractVehicle>();
    for (const d of line.deployments) {
      if (d.replacesContractVehicleId != null && ids.has(d.replacesContractVehicleId)) {
        replacementOf.set(d.replacesContractVehicleId, d);
      }
    }
    return line.deployments
      .filter((d) => d.replacesContractVehicleId == null || !ids.has(d.replacesContractVehicleId))
      .map((root) => {
        const chain = [root];
        for (let next = replacementOf.get(root.id); next && chain.length <= ids.size; next = replacementOf.get(next.id)) {
          chain.push(next);
        }
        return chain;
      });
  }, [line.deployments]);
  // Chuỗi còn xe chưa trả → "Xe hiện tại"; mọi xe đã trả → "Đã giao trước đó"
  const currentChains = chains.filter((c) => c.some((d) => !d.returnDate));
  const historyChains = chains.filter((c) => c.every((d) => !!d.returnDate));

  const renderSegment = (cv: ContractVehicle, isReplacement: boolean, replaced: boolean) => (
    <DeploymentSegment
      cv={cv}
      isReplacement={isReplacement}
      replaced={replaced}
      canEdit={canEdit}
      canWrite={canWriteLines}
      lockedReason={lockedReason}
      scopeLockedReason={scopeLockedReason}
      awaiting={awaitingIds.has(cv.id)}
      hideWorkDays={hideWorkDays}
      onEnterDate={() => onEnterDateCv(cv)}
      onEdit={() => onEditCv(cv)}
      onRemove={() => onRemoveCv(cv)}
      // Xe thay thế nhận lại chỗ của xe bị thay nên không cần dòng còn dư chỗ; xe cũ không cần trả trước
      onReplace={canUseVehicleActions && awaitingIds.has(cv.id) ? () => onReplaceCv(cv) : undefined}
    />
  );

  return (
    <div className="space-y-3 px-5 py-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-[length:var(--fs-base)] font-medium text-text-primary">
            {index + 1}. {line.service.name} <span className="font-normal text-text-secondary">({line.unit})</span>
          </p>
          <p className="mt-0.5 text-[length:var(--fs-sm)] text-text-secondary">{formatLineCalculation(line, unitPriceHidden)}</p>
          {line.note && (
            <p className="mt-0.5 whitespace-pre-line text-[length:var(--fs-sm)] text-text-secondary">
              <span className="font-medium not-italic">Mô tả:</span> <span className="italic">{line.note}</span>
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:flex-col sm:items-end">
          {/* Thành tiền bị ẩn theo vai trò (null) → "******", không hiểu thành 0 ₫ */}
          {(lineTotalHidden || line.lineTotal != null) && (
            <span className="text-[length:var(--fs-base)] font-semibold text-text-primary">
              {lineTotalHidden ? HIDDEN_VALUE_MASK : formatMoney(line.lineTotal)}
            </span>
          )}
          {canWriteLines && (
            <div className="flex items-center gap-0.5">
              <AppTooltip content={lockedReason ?? "Sửa đơn giá / số lượng / ghi chú"}>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!!lockedReason}
                  onClick={onEditLine}
                  className={ICON_BTN}
                  aria-label="Sửa đơn giá / số lượng / ghi chú"
                >
                  <Pencil size={14} />
                </Button>
              </AppTooltip>
              <AppTooltip content={deleteBlockedReason ?? "Xóa dòng dịch vụ"}>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!!deleteBlockedReason}
                  onClick={onDeleteLine}
                  className={cn(ICON_BTN, "hover:bg-error hover:text-white")}
                  aria-label="Xóa dòng dịch vụ"
                >
                  <Trash2 size={14} />
                </Button>
              </AppTooltip>
            </div>
          )}
        </div>
      </div>

      {/* Xe của dòng: hiện tại trước, lịch sử sau (theo id tăng dần) */}
      {currentChains.length > 0 && (
        <div className="space-y-1.5">
          <p className={SUB_LABEL}>
            Xe hiện tại ({occupied}/{line.quantity})
          </p>
          <div className="space-y-2">
            {currentChains.map((chain) => (
              <DeploymentCard key={chain[0].id} chain={chain} renderSegment={renderSegment} />
            ))}
          </div>
        </div>
      )}
      {historyChains.length > 0 && (
        <div className="space-y-1.5">
          <p className={SUB_LABEL}>Đã giao trước đó ({historyChains.length})</p>
          <div className="space-y-2">
            {historyChains.map((chain) => (
              <DeploymentCard key={chain[0].id} chain={chain} renderSegment={renderSegment} />
            ))}
          </div>
        </div>
      )}

      {/* allowVehicle = true mà chưa gán xe lần nào → nhắc. allowVehicle = false (vận chuyển,
          nhân công…) thì ẩn hẳn vùng xe, không hiện "—" gây hiểu nhầm là còn thiếu xe.
          Dòng đã có xe dù cờ bị tắt sau đó: vẫn hiện xe đã gán ở trên (sửa ngày xuất bãi / số ngày làm) */}
      {line.service.allowVehicle && !hasVehicles && (
        <p className="text-[length:var(--fs-sm)] text-text-secondary">Chưa gán xe</p>
      )}

      {/* Mỗi dòng có tối đa quantity chỗ; xe chờ thay vẫn giữ chỗ (getLineSlots).
          Cờ allowVehicle tra LIVE từ danh mục (có sẵn trong detail, staff vẫn dùng được);
          không đoán theo tên dịch vụ. Cờ tắt → chặn cả gán xe thay thế */}
      {canUseVehicleActions && (
        <AppTooltip content={assignBlockedReason}>
          <Button
            variant="outline"
            size="sm"
            disabled={!!assignBlockedReason}
            onClick={onAssign}
            className="cursor-pointer"
          >
            <Plus size={14} />
            Gán xe
          </Button>
        </AppTooltip>
      )}
    </div>
  );
}

// Tiền HĐ / phụ lục là `null` khi bị ẩn theo vai trò (contracts.totals / contract_addendums.totals) → `hidden` = true:
// cả 3 dòng hiện "******". Không bị ẩn mà null cả 3 (dữ liệu thiếu) thì nơi gọi không render khối tổng (hasTotals)
interface TotalsProps {
  label: string;
  subtotal?: number | null;
  taxAmount?: number | null;
  totalAmount?: number | null;
  hidden?: boolean;
}

const hasTotals = (t: Omit<TotalsProps, "label">) =>
  !!t.hidden || t.subtotal != null || t.taxAmount != null || t.totalAmount != null;

// Số tiền của khối tổng: bị ẩn → "******", null → undefined (bỏ dòng)
const moneyOrMask = (value: number | null | undefined, hidden?: boolean): string | undefined =>
  hidden ? HIDDEN_VALUE_MASK : value != null ? formatCurrency(value) : undefined;

function TotalsFooter({ label, subtotal: subtotalRaw, taxAmount: taxRaw, totalAmount: totalRaw, hidden }: TotalsProps) {
  const subtotal = moneyOrMask(subtotalRaw, hidden);
  const taxAmount = moneyOrMask(taxRaw, hidden);
  const totalAmount = moneyOrMask(totalRaw, hidden);
  return (
    <div className="space-y-1.5 border-t-2 border-primary/20 bg-primary-light px-5 py-3">
      {subtotal != null && (
        <div className="flex justify-between text-[length:var(--fs-sm)] text-text-secondary">
          <span>Cộng tiền hàng</span>
          <span className="font-medium text-text-primary">{subtotal}</span>
        </div>
      )}
      {taxAmount != null && (
        <div className="flex justify-between text-[length:var(--fs-sm)] text-text-secondary">
          <span>VAT</span>
          <span className="font-medium text-text-primary">{taxAmount}</span>
        </div>
      )}
      {totalAmount != null && (
        <div
          className={cn(
            "flex justify-between",
            (subtotal != null || taxAmount != null) && "border-t border-primary/20 pt-1.5",
          )}
        >
          <span className="text-[length:var(--fs-base)] font-semibold text-text-primary">{label}</span>
          <span className="text-[length:var(--fs-title)] font-bold text-primary">{totalAmount}</span>
        </div>
      )}
    </div>
  );
}

interface ServiceLinesSectionProps {
  contract: ContractDetail;
  contractId: string;
  /** contracts.update */
  canEdit: boolean;
  /** true = lấp đầy card chi tiết phụ lục: chỉ danh sách dòng cuộn, không hiện khối tổng (đã có ở mục Thông tin) */
  fill?: boolean;
  /** Có = chỉ hiện dòng của phụ lục này (tiền lấy theo phụ lục); không có = dòng HĐ gốc */
  addendum?: Addendum;
  /** VEHICLE_HAS_INCIDENTS → dẫn sang tab Sự cố */
  onGoToIncidents?: () => void;
}

// Khối "Dịch vụ & xe" dùng chung cho tab Hợp đồng (dòng gốc) và từng phụ lục (dòng phụ lục).
// Không có viền ngoài — nơi dùng tự bọc card. Toàn bộ thao tác dòng / xe / sửa ngày xuất nằm ở đây
// nên dòng phụ lục có đủ UI như dòng gốc.
export function ServiceLinesSection({
  contract,
  contractId,
  canEdit,
  fill,
  addendum,
  onGoToIncidents,
}: ServiceLinesSectionProps) {
  const queryClient = useQueryClient();
  const { hasPermission, isFieldHidden } = usePermission();

  // Tên "isActive" giữ nguyên: nghĩa là HĐ còn mở (active hoặc chưa bắt đầu), thao tác như nhau
  const isActive = isContractOpen(contract.status);
  // Quy ước: quyền quyết định HIỆN nút; HĐ đã đóng chỉ làm nút mờ + tooltip lý do (lockedReason)
  // HĐ đã đóng nằm ngoài phạm vi contracts.update (docs-05122026) → lý do phạm vi được ưu tiên
  const { updateScopeReason } = useContractScope(contract);
  const lockedReason = getContractLockedReason(contract.status, updateScopeReason);
  const canWriteLines = canEdit;
  // Thêm dòng cần CẢ contracts.update lẫn service_catalog.view (lấy danh sách để chọn)
  const canAddService = canEdit && hasPermission("service_catalog.view");
  const partnerFramework = isPartnerFramework(contract);
  // Xe công ty cần vehicles.view (GET /vehicles); xe đối tác chỉ cần contracts.view nhưng không gán được vào HĐ nguyên tắc với đối tác
  const canAssign = canEdit && (hasPermission("vehicles.view") || !partnerFramework);

  const [lineDialogOpen, setLineDialogOpen] = useState(false);
  const [editingLine, setEditingLine] = useState<LineItem | undefined>();
  const [deletingLine, setDeletingLine] = useState<LineView | undefined>();
  const [assigningLine, setAssigningLine] = useState<LineView | undefined>();
  const [replacementTarget, setReplacementTarget] = useState<ContractVehicle | undefined>();
  const [editingCv, setEditingCv] = useState<ContractVehicle | undefined>();
  const [datingCv, setDatingCv] = useState<ContractVehicle | undefined>();
  const [removingCv, setRemovingCv] = useState<ContractVehicle | undefined>();

  const { data: incidentsRes } = useQuery({
    queryKey: [...QUERY_KEYS.contracts.detail(contractId), "incidents"],
    queryFn: () => getIncidents(contractId),
  });

  const replacementIncidentCvIds = useMemo(
    () =>
      new Set(
        (incidentsRes?.data ?? [])
          .filter((incident) => incident.incidentType === "replacement")
          .map((incident) => incident.contractVehicle.id),
      ),
    [incidentsRes],
  );

  // lineItems gồm cả dòng gốc lẫn dòng phụ lục → tách theo addendumId
  const addendumId = addendum?.id;
  const baseLines = useMemo(() => {
    const { base, byAddendum } = splitLinesByAddendum(buildLineViews(contract.lineItems, contract.vehicles));
    return addendumId != null ? (byAddendum.get(addendumId) ?? []) : base;
  }, [contract.lineItems, contract.vehicles, addendumId]);
  // Tiền do BE tính: HĐ gốc chỉ cộng dòng gốc, phụ lục tự tính từ dòng của nó
  const totals = addendum ?? contract;
  // Tiền HĐ gốc theo key contracts.totals, tiền phụ lục theo contract_addendums.totals
  const totalsHidden = isFieldHidden(addendum ? HIDDEN_FIELDS.addendums.totals : HIDDEN_FIELDS.contracts.totals);

  const unreturned = contract.vehicles.filter((v) => !v.returnDate && !isPartnerVehicle(v.vehicle));

  const syncContract = () => queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all });

  const deleteLineMutation = useMutation({
    mutationFn: (itemId: string) => deleteLineItem(contractId, itemId),
    onSuccess: () => {
      syncContract();
      toast.success("Đã xóa dòng dịch vụ");
      setDeletingLine(undefined);
    },
    onError: (err) => {
      toast.error(getServiceErrorMessage(err));
      // Dữ liệu lệch với BE (đã có xe / HĐ đã đóng / dòng không còn) → đồng bộ lại
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.contracts.detail(contractId),
      });
      setDeletingLine(undefined);
    },
  });

  const removeVehicleMutation = useMutation({
    mutationFn: (cvId: string) => removeContractVehicle(contractId, cvId),
    onSuccess: () => {
      syncContract();
      toast.success("Đã gỡ xe khỏi dòng dịch vụ");
      setRemovingCv(undefined);
    },
    onError: (err) => {
      const message = getServiceErrorMessage(err);
      if (getApiError(err).code === "VEHICLE_HAS_INCIDENTS" && onGoToIncidents) {
        toast.error(message, {
          action: { label: "Xem sự cố", onClick: onGoToIncidents },
        });
      } else {
        toast.error(message);
      }
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.contracts.detail(contractId),
      });
      setRemovingCv(undefined);
    },
  });

  const openAddLine = () => {
    setEditingLine(undefined);
    setLineDialogOpen(true);
  };

  const openEditLine = (line: LineItem) => {
    setEditingLine(line);
    setLineDialogOpen(true);
  };

  const renderLines = (lines: LineView[]) => (
    <div className="divide-y divide-border">
      {lines.map((line, index) => (
        <LineBlock
          key={line.id}
          line={line}
          index={index}
          canEdit={canEdit}
          canWriteLines={canWriteLines}
          canAssign={canAssign}
          lockedReason={lockedReason}
          scopeLockedReason={updateScopeReason}
          onEditLine={() => openEditLine(line)}
          onDeleteLine={() => setDeletingLine(line)}
          onAssign={() => setAssigningLine(line)}
          onEditCv={setEditingCv}
          onRemoveCv={setRemovingCv}
          onEnterDateCv={setDatingCv}
          hideWorkDays={partnerFramework}
          replacementIncidentCvIds={replacementIncidentCvIds}
          onReplaceCv={(cv) => {
            setReplacementTarget(cv);
            setAssigningLine(line);
          }}
        />
      ))}
    </div>
  );

  const showTotals = hasTotals({ ...totals, hidden: totalsHidden });

  return (
    <>
      <div className={cn("min-w-0", fill && "flex min-h-0 flex-1 flex-col")}>
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-3">
          <span className="font-medium text-text-primary">
            Dịch vụ & xe
            {baseLines.length > 0 && <span className="font-normal text-text-secondary"> ({baseLines.length} dòng)</span>}
          </span>
          {canAddService && (
            <AppTooltip content={lockedReason}>
              <Button
                variant="outline"
                size="sm"
                disabled={!!lockedReason}
                onClick={() => openAddLine()}
                className="cursor-pointer"
              >
                <Plus size={14} />
                Thêm dịch vụ
              </Button>
            </AppTooltip>
          )}
        </div>

        {/* Thông báo HĐ đã đóng chỉ ở tab Hợp đồng, không lặp lại ở từng phụ lục */}
        {canEdit && !isActive && !addendum && (
          <div className="flex gap-2 border-b border-border bg-warning-light px-5 py-2.5 text-[length:var(--fs-sm)] text-warning">
            <Info size={14} className="mt-0.5 shrink-0" />
            <p>
              {updateScopeReason
                ? `${updateScopeReason}: không sửa được dòng dịch vụ, xe hay ghi chú của lần giao xe.`
                : "Hợp đồng không còn hiệu lực: không thêm / sửa / xóa dòng hay gán / gỡ xe được, không đổi được " +
                  "ngày giao xe và số ngày làm. Vẫn sửa được ghi chú của lần giao xe."}
              {unreturned.length > 0 &&
                ` Còn ${unreturned.length} xe chưa trả — mở trang xe và đổi trạng thái về Trong bãi để ghi ngày trả.`}
            </p>
          </div>
        )}

        {baseLines.length === 0 ? (
          addendum ? (
            <p className="px-5 py-4 text-[length:var(--fs-sm)] text-text-secondary">
              Phụ lục chưa có dịch vụ
              {canAddService && !lockedReason
                ? ". Bấm “Thêm dịch vụ” để lập dòng và gán xe."
                : canWriteLines
                  ? ". Bạn không có quyền xem danh mục dịch vụ nên chưa thể thêm dòng."
                  : "."}
            </p>
          ) : (
            <EmptyState
              title="Chưa có dịch vụ nào"
              description={
                canEdit && lockedReason
                  ? lockedReason
                  : canAddService
                    ? "Thêm dịch vụ từ danh mục để bắt đầu lập dòng và gán xe."
                    : canWriteLines
                    ? "Bạn không có quyền xem danh mục dịch vụ nên chưa thể thêm dòng."
                    : undefined
              }
              action={
                canAddService ? (
                  <AppTooltip content={lockedReason}>
                    <Button
                      size="sm"
                      disabled={!!lockedReason}
                      onClick={() => openAddLine()}
                      className="cursor-pointer"
                    >
                      <Plus size={14} />
                      Thêm dịch vụ
                    </Button>
                  </AppTooltip>
                ) : undefined
              }
            />
          )
        ) : (
          <>
            <div className={cn(fill && "min-h-0 flex-1 overflow-y-auto")}>{renderLines(baseLines)}</div>
            {/* Tổng tiền do BE tính — không cộng lại ở FE */}
            {!fill && showTotals && (
              <TotalsFooter
                label={addendum ? "Tổng phụ lục" : "Tổng cộng"}
                subtotal={totals.subtotal}
                taxAmount={totals.taxAmount}
                totalAmount={totals.totalAmount}
                hidden={totalsHidden}
              />
            )}
          </>
        )}
      </div>

      <LineItemDialog
        open={lineDialogOpen}
        onOpenChange={(v) => {
          setLineDialogOpen(v);
          if (!v) setEditingLine(undefined);
        }}
        contractId={contractId}
        addendum={addendum}
        editItem={editingLine}
      />

      <AssignVehicleDialog
        contractId={contractId}
        contract={contract}
        line={assigningLine}
        replaces={replacementTarget}
        onClose={() => {
          setAssigningLine(undefined);
          setReplacementTarget(undefined);
        }}
      />

      {datingCv && (
        <PartnerDateDialog contractId={contractId} cv={datingCv} onClose={() => setDatingCv(undefined)} />
      )}

      <EditDeploymentDialog
        contractId={contractId}
        contract={contract}
        editItem={editingCv}
        canSwap={canAssign}
        isContractActive={isActive}
        onClose={() => setEditingCv(undefined)}
      />

      <ConfirmModal
        open={!!deletingLine}
        onOpenChange={(v) => {
          if (!v) setDeletingLine(undefined);
        }}
        title="Xóa dòng dịch vụ"
        description={
          deletingLine
            ? `Xác nhận xóa dòng “${deletingLine.service.name}”? ${addendum ? "Tổng tiền phụ lục" : "Tổng tiền hợp đồng"} sẽ được tính lại.`
            : undefined
        }
        variant="danger"
        confirmLabel="Xóa"
        loading={deleteLineMutation.isPending}
        onConfirm={() => deletingLine && deleteLineMutation.mutate(deletingLine.id)}
      />

      <ConfirmModal
        open={!!removingCv}
        onOpenChange={(v) => {
          if (!v) setRemovingCv(undefined);
        }}
        title="Gỡ xe khỏi dòng dịch vụ"
        description={
          removingCv
            ? `Xác nhận gỡ xe ${vehicleLabel(removingCv.vehicle)} khỏi dòng dịch vụ này?`
            : undefined
        }
        variant="danger"
        confirmLabel="Gỡ xe"
        loading={removeVehicleMutation.isPending}
        onConfirm={() => removingCv && removeVehicleMutation.mutate(removingCv.id)}
      />
    </>
  );
}

// Tab Hợp đồng: khối dịch vụ & xe của HĐ gốc trong 1 card
export function ServiceLinesTab(props: Omit<ServiceLinesSectionProps, "addendum">) {
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-bg-card">
      <ServiceLinesSection {...props} />
    </div>
  );
}
