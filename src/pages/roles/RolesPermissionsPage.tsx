import { useState, type ReactNode } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getApiError, getApiErrorMessage } from "@/utils/apiError";
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  Info,
  LocateFixed,
  Lock,
  Shield,
  ShieldCheck,
} from "lucide-react";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { usePermission } from "@/hooks/usePermission";
import { PageHeader } from "@/components/shared/PageHeader";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type {
  HideableField,
  Permission,
  Role,
  RoleDetail,
  UpdateRolePermissionsInput,
} from "@/types/role.types";
import { getRoles, getRoleDetail, getHideableFields, updateRolePermissions } from "@/api/roles.api";
import { getPermissions } from "@/api/permissions.api";
import { syncCurrentUser } from "@/api/axios";
import { useAuthStore } from "@/stores/authStore";
import { orderHiddenFields } from "@/utils/hiddenFields";
import { getRoleLabel } from "@/constants/role";
import { HiddenFieldsSection } from "@/pages/roles/components/HiddenFieldsSection";


// ─── Constants ────────────────────────────────────────────────────────────────

const MODULE_LABEL: Record<string, string> = {
  vehicles:            "Quản lý xe",
  contracts:           "Hợp đồng",
  customers:           "Khách hàng",
  users:               "Người dùng",
  service_catalog:     "Danh mục dịch vụ",
  quotations:          "Báo giá",
  quotation_templates: "Mẫu báo giá",
  expenses:            "Chi phí",
  expense_categories:  "Loại chi phí",
  drive:               "Kho tài liệu",
  dashboard:           "Tổng quan",
  notifications:       "Thông báo",
  company:             "Cài đặt công ty",
  extract:             "AI Extract",
  roles:               "Phân quyền",
  audit:               "Nhật ký hệ thống",
  ai_usage:            "Thống kê AI",
};

const ACTION_LABEL: Record<string, string> = {
  view:    "Xem",
  create:  "Thêm",
  update:  "Sửa",
  delete:  "Xóa",
  use:     "Sử dụng",
  finance: "Tài chính",
  manage:  "Cấu hình",
};

// Giới hạn dữ liệu theo thời gian (docs-05122026 §2): 1–3650 ngày gần nhất, tính theo ngày tạo (giờ VN)
const SCOPE_DAYS_MAX = 3650;

// Mã quyền dạng "contracts.view" — trùng key trong `dataScopes` của /auth/me
const permissionCode = (p: Permission) => `${p.module}.${p.action}`;

const permissionLabel = (p: Permission) =>
  p.description || `${MODULE_LABEL[p.module] ?? p.module} — ${ACTION_LABEL[p.action] ?? p.action}`;

/** Giới hạn đang soạn của 1 quyền: "all" = Tất cả; "days" = N ngày gần nhất (giữ chuỗi để ô số xóa trống được) */
interface ScopeDraft {
  mode: "all" | "days";
  days: string;
}

const draftToDays = (draft: ScopeDraft | undefined): number | null =>
  draft?.mode === "days" ? Number(draft.days) : null;

// Lỗi BE trả theo vị trí trong payload: dataScopes[i].scopeDays / dataScopes[i].permissionId / permissionIds[j]
function mapRoleErrorToPermission(field: string, payload: UpdateRolePermissionsInput): string | undefined {
  const scope = /^dataScopes\[(\d+)\]/i.exec(field);
  if (scope) return payload.dataScopes?.[Number(scope[1])]?.permissionId;
  const perm = /^permissionIds\[(\d+)\]/i.exec(field);
  if (perm) return payload.permissionIds[Number(perm[1])];
  return undefined;
}

// hiddenFields[i] (VALIDATION_ERROR / FIELD_NOT_HIDEABLE) → key field. "hiddenFields" không
// kèm vị trí (HIDDEN_FIELD_EXCEEDS_OWN, trùng key) → undefined, trang toast message
function mapRoleErrorToHiddenField(field: string, payload: UpdateRolePermissionsInput): string | undefined {
  const match = /^hiddenFields\[(\d+)\]/i.exec(field);
  return match ? payload.hiddenFields?.[Number(match[1])] : undefined;
}

// ─── ScopePopover ─────────────────────────────────────────────────────────────
// Nút icon mở popover chọn phạm vi dữ liệu (Tất cả / giới hạn). Sửa trực tiếp vào bản nháp — lưu cùng nút "Lưu thay đổi".
// Dùng cho 1 quyền (thẻ quyền) và cho cả nhóm (header module: áp 1 giá trị cho mọi quyền giới hạn được của nhóm).

// Mốc chọn nhanh — BE chỉ nhận số ngày nên tháng/năm quy đổi cố định: 3 tháng = 90, 6 tháng = 180, 1 năm = 365
const SCOPE_PRESETS = [
  { days: 30, label: "30 ngày" },
  { days: 90, label: "3 tháng" },
  { days: 180, label: "6 tháng" },
  { days: 365, label: "1 năm" },
] as const;

const formatScopeDays = (days: number | string) =>
  SCOPE_PRESETS.find((p) => p.days === Number(days))?.label ?? `${days} ngày`;

const isPresetDays = (days: string) => SCOPE_PRESETS.some((p) => String(p.days) === days);

// Dropdown mốc + "Tùy chỉnh" (hiện ô nhập số ngày). Mount mỗi lần mở popover → `custom` khởi tạo lại theo giá trị hiện tại
function ScopeDaysPicker({
  days,
  max,
  onChange,
}: {
  days: string;
  max?: number;
  onChange: (days: string) => void;
}) {
  const [custom, setCustom] = useState(() => !!days && !isPresetDays(days));

  return (
    <div className="mt-3 space-y-2">
      <Select
        value={custom ? "custom" : days}
        onValueChange={(value) => {
          if (value === "custom") {
            setCustom(true);
            return;
          }
          setCustom(false);
          onChange(value);
        }}
      >
        <SelectTrigger aria-label="Khoảng thời gian" className="h-9 w-full cursor-pointer">
          <SelectValue placeholder="Chọn khoảng thời gian" />
        </SelectTrigger>
        <SelectContent>
          {SCOPE_PRESETS.map((preset) => {
            const overMax = max != null && preset.days > max;
            return (
              <SelectItem
                key={preset.days}
                value={String(preset.days)}
                disabled={overMax}
                className="cursor-pointer"
              >
                {preset.label} gần nhất
                {preset.label !== `${preset.days} ngày` && (
                  <span className="ml-1 text-[#718096]">({preset.days} ngày)</span>
                )}
              </SelectItem>
            );
          })}
          <SelectItem value="custom" className="cursor-pointer">
            Tùy chỉnh số ngày
          </SelectItem>
        </SelectContent>
      </Select>

      {custom && (
        <div className="flex items-center gap-2">
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={max ?? SCOPE_DAYS_MAX}
            step={1}
            autoFocus
            value={days}
            onChange={(e) => onChange(e.target.value)}
            aria-label="Số ngày gần nhất"
            className="h-9 w-28"
          />
          <span className="text-[length:var(--fs-body)] text-[#718096]">ngày gần nhất</span>
        </div>
      )}
    </div>
  );
}

interface ScopePopoverProps {
  /** undefined = các quyền trong nhóm đang khác nhau (chỉ ở header nhóm) */
  value: ScopeDraft | undefined;
  onChange: (draft: ScopeDraft) => void;
  /** Giới hạn của chính người sửa — có thì không chọn được Tất cả, mốc lớn hơn bị mờ */
  max?: number;
  /** Có = nút mờ + tooltip lý do, không mở popover */
  disabledReason?: string;
  title: string;
  hint: string;
  /** Nút to hơn, có viền (header nhóm) */
  large?: boolean;
  hasError?: boolean;
}

function ScopePopover({ value, onChange, max, disabledReason, title, hint, large, hasError }: ScopePopoverProps) {
  const limited = value?.mode === "days";
  const buttonClass = (active: boolean) =>
    cn(
      "flex shrink-0 items-center justify-center transition-colors",
      // Nút trên thẻ 20px = đúng chiều cao dòng tên quyền → thẳng hàng với checkbox và tên
      large ? "h-8 w-8 rounded-md border bg-white" : "h-5 w-5 rounded-full",
      hasError
        ? "border-error bg-error-light text-error"
        : limited
          ? "border-[#1A5FAB] bg-[#1A5FAB] text-white"
          : large
            ? "border-[#E2E8F0] text-[#4A5568]" + (active ? " hover:border-[#1A5FAB] hover:text-[#1A5FAB]" : "")
            : "bg-[#E8F0FB] text-[#1A5FAB]" + (active ? " hover:bg-[#D3E3F7]" : ""),
      active ? "cursor-pointer" : "cursor-not-allowed opacity-50",
    );
  const iconSize = large ? 16 : 12;

  const tooltip =
    limited && value?.days
      ? `${title}: ${formatScopeDays(value.days)} gần nhất`
      : value
        ? `${title}: Tất cả`
        : `${title}: đang khác nhau giữa các quyền`;

  const choose = (mode: ScopeDraft["mode"]) =>
    onChange({
      mode,
      // Chuyển sang giới hạn mà chưa có số ngày → mặc định 30 ngày (hoặc giới hạn của người sửa nếu nhỏ hơn)
      days: mode === "days" ? value?.days || String(Math.min(30, max ?? 30)) : "",
    });

  if (disabledReason) {
    return (
      <AppTooltip content={disabledReason}>
        <button
          type="button"
          disabled
          onClick={(e) => e.stopPropagation()}
          aria-label={title}
          className={buttonClass(false)}
        >
          <LocateFixed size={iconSize} />
        </button>
      </AppTooltip>
    );
  }

  return (
    <Popover>
      <AppTooltip content={tooltip}>
        <PopoverTrigger asChild>
          <button
            type="button"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            aria-label={title}
            className={buttonClass(true)}
          >
            <LocateFixed size={iconSize} />
          </button>
        </PopoverTrigger>
      </AppTooltip>
      <PopoverContent
        align="end"
        className="w-72 p-3"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <p className="text-[length:var(--fs-body)] font-semibold text-[#2D3748]">{title}</p>
        <p className="mt-0.5 text-[length:var(--fs-xs)] text-[#718096]">{hint}</p>

        <div className="mt-3 grid grid-cols-2 gap-1 rounded-lg bg-[#F4F6F8] p-1">
          {(["all", "days"] as const).map((mode) => {
            const blocked = mode === "all" && max != null;
            return (
              <button
                key={mode}
                type="button"
                disabled={blocked}
                onClick={() => choose(mode)}
                className={cn(
                  "rounded-md px-2 py-1.5 text-[length:var(--fs-body)] font-medium transition-colors",
                  value?.mode === mode ? "bg-white text-[#1A5FAB] shadow-sm" : "text-[#4A5568]",
                  blocked ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:text-[#1A5FAB]",
                )}
              >
                {mode === "all" ? "Tất cả" : "Giới hạn"}
              </button>
            );
          })}
        </div>

        {limited && (
          <ScopeDaysPicker
            days={value?.days ?? ""}
            max={max}
            onChange={(days) => onChange({ mode: "days", days })}
          />
        )}

        {max != null && (
          <p className="mt-2 text-[length:var(--fs-xs)] text-[#718096]">
            Bạn chỉ được đặt tối đa {max} ngày (theo giới hạn của chính bạn).
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

const SCOPE_HINT: Record<string, string> = {
  contracts:
    "Tính theo ngày tạo (giờ Việt Nam). Chỉ áp cho hợp đồng đã đóng, hợp đồng đang mở luôn được xem và thao tác.",
  quotations: "Tính theo ngày tạo báo giá (giờ Việt Nam).",
};
const scopeHint = (module: string) => SCOPE_HINT[module] ?? "Tính theo ngày tạo (giờ Việt Nam).";

// ─── PermissionEditor ─────────────────────────────────────────────────────────

interface EditorTabTriggerProps {
  value: EditorTab;
  icon: ReactNode;
  label: string;
  count: string;
  /** Có thay đổi chưa lưu trong tab */
  dirty: boolean;
  /** BE báo lỗi ở tab */
  error: boolean;
}

// Tab kiểu gạch chân: icon + nhãn + số đếm; chấm cam = chưa lưu, chấm đỏ = có lỗi
function EditorTabTrigger({ value, icon, label, count, dirty, error }: EditorTabTriggerProps) {
  return (
    <TabsTrigger
      value={value}
      className="relative -mb-px cursor-pointer gap-2 rounded-none border-b-2 border-transparent bg-transparent px-1 pb-3 pt-1 text-[length:var(--fs-base)] text-[#718096] shadow-none hover:text-[#1A5FAB] data-[state=active]:border-[#1A5FAB] data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-[#1A5FAB] data-[state=active]:shadow-none"
    >
      {icon}
      {label}
      <span className="rounded-full bg-[#E8F0FB] px-2 py-0.5 text-[length:var(--fs-xs)] font-medium text-[#1A5FAB]">
        {count}
      </span>
      {(error || dirty) && (
        <span
          aria-label={error ? "Có lỗi" : "Chưa lưu"}
          className={cn("absolute right-[-6px] top-0.5 h-2 w-2 rounded-full", error ? "bg-error" : "bg-amber-500")}
        />
      )}
    </TabsTrigger>
  );
}

interface HideableCatalog {
  data: HideableField[] | undefined;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
}

type EditorTab = "permissions" | "hidden";

interface PermissionEditorProps {
  roleDetail: RoleDetail;
  allPermissions: Permission[];
  hideable: HideableCatalog;
  onSaved: () => void;
}

function PermissionEditor({ roleDetail, allPermissions, hideable, onSaved }: PermissionEditorProps) {
  const queryClient = useQueryClient();
  const { getScopeDays } = usePermission();
  const currentUser = useAuthStore((s) => s.user);
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(roleDetail.permissions.map((p) => p.id))
  );
  const [scopes, setScopes] = useState<Record<string, ScopeDraft>>(() =>
    Object.fromEntries(
      roleDetail.permissions
        .filter((p) => p.dataScoped)
        .map((p) => [p.id, p.scopeDays ? { mode: "days", days: String(p.scopeDays) } : { mode: "all", days: "" }])
    )
  );
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<EditorTab>("permissions");
  const [showConfirm, setShowConfirm] = useState(false);
  // Ẩn field (docs-10122026-hidden-fields-remap). roleDetail.hiddenFields thiếu = BE chưa hỗ trợ → không hiện khối, không gửi
  const supportsHidden = roleDetail.hiddenFields !== undefined;
  const originalHidden = new Set(roleDetail.hiddenFields ?? []);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(roleDetail.hiddenFields ?? []));
  const [hiddenServerErrors, setHiddenServerErrors] = useState<Record<string, string>>({});
  // Field chính người sửa bị ẩn: vai trò phải ẩn theo (BE 403 HIDDEN_FIELD_EXCEEDS_OWN)
  const editorHidden = new Set(currentUser?.hiddenFields ?? []);
  const hiddenLabelOf = (key: string) => hideable.data?.find((f) => f.key === key)?.label ?? key;

  const isAdminRole = roleDetail.name === "admin";
  const showHiddenTab = supportsHidden && !isAdminRole;
  // Giới hạn của chính người sửa với quyền đó — undefined = không giới hạn
  const editorMax = (p: Permission) => getScopeDays(permissionCode(p));

  // Vai trò đang rộng hơn người sửa ở một quyền → BE chặn MỌI lần lưu vai trò này (DATA_SCOPE_EXCEEDS_OWN)
  const broaderPermission = roleDetail.permissions.find((p) => {
    if (!p.dataScoped) return false;
    const max = editorMax(p);
    return max != null && (p.scopeDays == null || p.scopeDays > max);
  });
  // Vai trò đang xem được một field mà người sửa bị ẩn → BE chặn mọi lần lưu (HIDDEN_FIELD_EXCEEDS_OWN)
  const visibleToRoleOnly = supportsHidden
    ? [...editorHidden].find((key) => !originalHidden.has(key))
    : undefined;
  const blockedReason = broaderPermission
    ? `Vai trò đang có quyền "${permissionLabel(broaderPermission)}" ở phạm vi ${
        broaderPermission.scopeDays ? `${broaderPermission.scopeDays} ngày` : "Tất cả"
      }, rộng hơn giới hạn ${editorMax(broaderPermission)} ngày của bạn nên bạn không lưu được vai trò này`
    : visibleToRoleOnly
      ? `Vai trò này xem được trường "${hiddenLabelOf(visibleToRoleOnly)}" mà bạn không xem được nên bạn không sửa được vai trò này`
      : undefined;
  const readOnly = isAdminRole || !!blockedReason;

  const permissionById = new Map(allPermissions.map((p) => [p.id, p]));
  const originalScopeDays = new Map(roleDetail.permissions.map((p) => [p.id, p.scopeDays ?? null]));

  const scopeError = (p: Permission): string | undefined => {
    const draft = scopes[p.id];
    const max = editorMax(p);
    if (!draft || draft.mode === "all") {
      return max != null ? `Bạn chỉ được đặt tối đa ${max} ngày cho quyền này` : undefined;
    }
    const days = Number(draft.days);
    if (!/^\d+$/.test(draft.days.trim()) || days < 1 || days > SCOPE_DAYS_MAX) {
      return `Nhập số ngày từ 1 đến ${SCOPE_DAYS_MAX}`;
    }
    if (max != null && days > max) return `Tối đa ${max} ngày theo giới hạn của bạn`;
    return undefined;
  };

  const selectedScoped = [...selected]
    .map((id) => permissionById.get(id))
    .filter((p): p is Permission => !!p?.dataScoped);
  const hasScopeErrors = selectedScoped.some((p) => !!scopeError(p));

  const originalIds = new Set(roleDetail.permissions.map((p) => p.id));
  const isHiddenDirty =
    supportsHidden && (hidden.size !== originalHidden.size || [...hidden].some((key) => !originalHidden.has(key)));
  const isPermDirty =
    selected.size !== originalIds.size ||
    [...selected].some((id) => !originalIds.has(id)) ||
    selectedScoped.some((p) => draftToDays(scopes[p.id]) !== (originalScopeDays.get(p.id) ?? null));
  const isDirty = isPermDirty || isHiddenDirty;

  const grouped = allPermissions.reduce<Record<string, Permission[]>>((acc, p) => {
    if (!acc[p.module]) acc[p.module] = [];
    acc[p.module].push(p);
    return acc;
  }, {});

  // dataScopes là TOÀN BỘ giới hạn của vai trò: chỉ quyền đang tick + giới hạn ngày; quyền không có = Tất cả
  // hiddenFields cũng là TOÀN BỘ tập field ẩn của vai trò (theo thứ tự danh mục); [] = bỏ ẩn hết
  const buildPayload = (): UpdateRolePermissionsInput => ({
    permissionIds: [...selected],
    dataScopes: selectedScoped
      .filter((p) => scopes[p.id]?.mode === "days")
      .map((p) => ({ permissionId: p.id, scopeDays: Number(scopes[p.id].days) })),
    ...(supportsHidden && { hiddenFields: orderHiddenFields(hideable.data ?? [], hidden) }),
  });

  const { mutate, isPending } = useMutation({
    mutationFn: (body: UpdateRolePermissionsInput) => updateRolePermissions(roleDetail.id, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.roles.all });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.roles.detail(roleDetail.id) });
      toast.success("Đã cập nhật phân quyền");
      setServerErrors({});
      setHiddenServerErrors({});
      setShowConfirm(false);
      // Field ẩn có hiệu lực ngay → vai trò của chính mình thì cập nhật lại danh sách ẩn của mình
      if (currentUser?.roles?.includes(roleDetail.name)) syncCurrentUser();
      onSaved();
    },
    onError: (err, payload) => {
      // details[].field chỉ vị trí trong payload → gắn lỗi vào đúng dòng quyền; không khớp dòng nào thì toast
      const { details } = getApiError(err);
      const mapped: Record<string, string> = {};
      const mappedHidden: Record<string, string> = {};
      const unmatched: string[] = [];
      details?.forEach((d) => {
        const id = mapRoleErrorToPermission(d.field, payload);
        const key = mapRoleErrorToHiddenField(d.field, payload);
        if (id != null && permissionById.has(id)) mapped[id] = d.message;
        else if (key != null) mappedHidden[key] = d.message;
        else unmatched.push(d.message);
      });
      setServerErrors(mapped);
      setHiddenServerErrors(mappedHidden);
      setShowConfirm(false);
      // Lỗi chỉ nằm ở tab Ẩn trường → mở tab đó để người dùng thấy dòng lỗi
      if (Object.keys(mappedHidden).length && !Object.keys(mapped).length) setTab("hidden");
      else if (Object.keys(mapped).length) setTab("permissions");
      if ((!Object.keys(mapped).length && !Object.keys(mappedHidden).length) || unmatched.length) {
        toast.error(unmatched[0] ?? getApiErrorMessage(err));
      }
    },
  });

  const clearServerError = (id: string) =>
    setServerErrors((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });

  // Tick lần đầu một quyền giới hạn được: người sửa bị giới hạn thì mặc định = số ngày của họ (không được chọn Tất cả)
  const ensureScopeDraft = (ids: string[]) => {
    setScopes((prev) => {
      const next = { ...prev };
      ids.forEach((id) => {
        const p = permissionById.get(id);
        if (!p?.dataScoped || next[id]) return;
        const max = editorMax(p);
        next[id] = max != null ? { mode: "days", days: String(max) } : { mode: "all", days: "" };
      });
      return next;
    });
  };

  const changeHidden = (next: Set<string>) => {
    if (readOnly) return;
    // Lỗi BE gắn theo field: field đã đổi thì bỏ lỗi đó
    setHiddenServerErrors((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([key]) => next.has(key) === hidden.has(key))),
    );
    setHidden(next);
  };

  const toggle = (id: string) => {
    if (readOnly) return;
    clearServerError(id);
    const adding = !selected.has(id);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    if (adding) ensureScopeDraft([id]);
  };

  const toggleModule = (permissions: Permission[]) => {
    if (readOnly) return;
    const allChecked = permissions.every((p) => selected.has(p.id));
    permissions.forEach((p) => clearServerError(p.id));
    setSelected((prev) => {
      const next = new Set(prev);
      permissions.forEach((p) =>
        allChecked ? next.delete(p.id) : next.add(p.id)
      );
      return next;
    });
    if (!allChecked) ensureScopeDraft(permissions.map((p) => p.id));
  };

  const updateScope = (id: string, patch: Partial<ScopeDraft>) => {
    clearServerError(id);
    setScopes((prev) => ({ ...prev, [id]: { ...(prev[id] ?? { mode: "all", days: "" }), ...patch } }));
  };

  const saveDisabledReason =
    blockedReason ?? (hasScopeErrors ? "Kiểm tra lại phạm vi dữ liệu của các quyền" : undefined);
  // Lý do không sửa được phạm vi (nút phạm vi mờ + tooltip)
  const lockReason = isAdminRole ? "Vai trò Admin luôn có toàn quyền, không chỉnh sửa được" : blockedReason;

  // Nhóm đang thu gọn — mặc định mở hết
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const toggleCollapsed = (module: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(module)) next.delete(module);
      else next.add(module);
      return next;
    });

  return (
    <div className="flex flex-col gap-4 sm:h-full sm:min-h-0">
      {/* Header role */}
      <div className="flex items-center gap-3 rounded-lg border border-[#E2E8F0] bg-white px-4 py-3">
        <Shield size={18} className="shrink-0 text-[#1A5FAB]" />
        <div>
          <p className="text-[length:var(--fs-base)] font-semibold text-[#1A3A5C]">
            {getRoleLabel(roleDetail.name)}
          </p>
          <p className="text-[length:var(--fs-body)] text-[#718096]">{roleDetail.description}</p>
        </div>
      </div>

      {isAdminRole ? (
        <div className="flex items-start gap-2 rounded-lg border border-[#E2E8F0] bg-[#F7F8FA] px-4 py-3 text-[length:var(--fs-body)] text-[#4A5568]">
          <Lock size={16} className="mt-0.5 shrink-0" />
          <span>
            Vai trò Admin luôn có toàn quyền, không bị giới hạn dữ liệu và xem được mọi trường, không chỉnh sửa được.
          </span>
        </div>
      ) : (
        <>
          {blockedReason && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[length:var(--fs-body)] text-red-800">
              <Lock size={16} className="mt-0.5 shrink-0" />
              <span>{blockedReason}.</span>
            </div>
          )}

        </>
      )}

      <Tabs
        value={showHiddenTab ? tab : "permissions"}
        onValueChange={(v) => setTab(v as EditorTab)}
        className="flex flex-col gap-4 sm:min-h-0 sm:flex-1"
      >
        {showHiddenTab && (
          <TabsList className="h-auto w-full justify-start gap-6 rounded-none border-b border-[#E2E8F0] bg-transparent p-0">
            <EditorTabTrigger
              value="permissions"
              icon={<ShieldCheck size={16} />}
              label="Quyền truy cập"
              count={`${selected.size}`}
              dirty={isPermDirty}
              error={Object.keys(serverErrors).length > 0}
            />
            <EditorTabTrigger
              value="hidden"
              icon={<EyeOff size={16} />}
              label="Ẩn trường thông tin"
              count={`${hidden.size}`}
              dirty={isHiddenDirty}
              error={Object.keys(hiddenServerErrors).length > 0}
            />
          </TabsList>
        )}

        <TabsContent value="permissions" className="m-0 flex flex-col gap-4 sm:min-h-0 sm:flex-1 sm:overflow-y-auto sm:pb-1 sm:pr-1">
          {!isAdminRole && (
            <>
              {/* Hiệu lực: quyền + giới hạn áp dụng khi access token được làm mới */}
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[length:var(--fs-body)] text-amber-800">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <span>
                  Quyền và phạm vi dữ liệu áp dụng cho người dùng thuộc vai trò này khi phiên đăng nhập được làm mới
                  (chậm nhất sau 15 phút).
                </span>
              </div>

              <div className="flex items-start gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 py-3 text-[length:var(--fs-body)] text-[#4A5568]">
                <Info size={16} className="mt-0.5 shrink-0 text-[#1A5FAB]" />
                <span>
                  Một số quyền có thể giới hạn <b>phạm vi dữ liệu</b> theo ngày tạo (giờ Việt Nam). Với hợp đồng, giới
                  hạn chỉ áp cho hợp đồng đã đóng, hợp đồng đang mở luôn được xem và thao tác. Với báo giá, tính theo
                  ngày tạo báo giá.
                </span>
              </div>
            </>
          )}

          {/* Permission groups — mỗi nhóm thu gọn được; quyền dạng thẻ, bấm cả thẻ để tick */}
          <div className="flex flex-col gap-3">
            {Object.entries(grouped).map(([module, perms]) => {
              const allChecked = perms.every((p) => selected.has(p.id));
              const isCollapsed = collapsed.has(module);
              const moduleLabel = MODULE_LABEL[module] ?? module;
              // Phạm vi cả nhóm: áp cho mọi quyền giới hạn được của nhóm
              const scopedPerms = perms.filter((p) => p.dataScoped);
              const scopeTargets = scopedPerms.some((p) => selected.has(p.id))
                ? scopedPerms.filter((p) => selected.has(p.id))
                : scopedPerms;
              const moduleDrafts = scopeTargets.map((p) => scopes[p.id] ?? { mode: "all" as const, days: "" });
              const moduleScope = moduleDrafts.every(
                (d) => d.mode === moduleDrafts[0]?.mode && (d.mode === "all" || d.days === moduleDrafts[0]?.days),
              )
                ? moduleDrafts[0]
                : undefined;
              const moduleMaxes = scopedPerms.map(editorMax).filter((m): m is number => m != null);
              const moduleMax = moduleMaxes.length ? Math.min(...moduleMaxes) : undefined;
              const moduleHasError =
                scopedPerms.some((p) => selected.has(p.id) && (!!serverErrors[p.id] || (!readOnly && !!scopeError(p))));

              return (
                <div key={module} className="rounded-lg border border-[#E2E8F0] bg-white">
                  {/* Header nhóm: checkbox = tick cả nhóm; bấm phần còn lại = thu gọn / mở */}
                  <div
                    role="button"
                    tabIndex={0}
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleCollapsed(module)}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), toggleCollapsed(module))}
                    className="flex cursor-pointer items-center gap-3 px-4 py-3"
                  >
                    <Checkbox
                      checked={allChecked}
                      disabled={readOnly}
                      aria-label={`Chọn tất cả quyền nhóm ${moduleLabel}`}
                      onClick={(e) => e.stopPropagation()}
                      onCheckedChange={() => toggleModule(perms)}
                      className="cursor-pointer"
                    />
                    <span className="text-[length:var(--fs-base)] font-semibold text-[#1A202C]">{moduleLabel}</span>
                    <div className="ml-auto flex items-center gap-2">
                      {scopedPerms.length > 0 && (
                        <ScopePopover
                          large
                          title={`Phạm vi dữ liệu nhóm ${moduleLabel}`}
                          hint={`Áp dụng cho ${scopeTargets.length} quyền có thể giới hạn của nhóm. ${scopeHint(module)}`}
                          value={moduleScope}
                          max={moduleMax}
                          disabledReason={lockReason}
                          hasError={moduleHasError}
                          onChange={(draft) => scopeTargets.forEach((p) => updateScope(p.id, draft))}
                        />
                      )}
                      <span className="rounded-full bg-[#E8F0FB] px-2.5 py-0.5 text-[length:var(--fs-xs)] font-medium text-[#1A5FAB]">
                        {perms.filter((p) => selected.has(p.id)).length}/{perms.length}
                      </span>
                      {isCollapsed ? (
                        <ChevronRight size={16} className="text-[#718096]" />
                      ) : (
                        <ChevronDown size={16} className="text-[#718096]" />
                      )}
                    </div>
                  </div>

                  {!isCollapsed && (
                    <div className="grid grid-cols-1 gap-3 border-t border-[#E2E8F0] p-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                      {perms.map((p) => {
                        const checked = selected.has(p.id);
                        const draft = scopes[p.id] ?? { mode: "all" as const, days: "" };
                        const error =
                          serverErrors[p.id] ??
                          (checked && p.dataScoped && !readOnly ? scopeError(p) : undefined);
                        const label = permissionLabel(p);
                        return (
                          <div
                            key={p.id}
                            role="checkbox"
                            aria-checked={checked}
                            aria-disabled={readOnly}
                            tabIndex={readOnly ? -1 : 0}
                            onClick={() => toggle(p.id)}
                            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), toggle(p.id))}
                            className={cn(
                              "flex min-w-0 gap-3 rounded-lg border px-3 py-2.5 transition-colors",
                              error
                                ? "border-error bg-error-light/40"
                                : checked
                                  ? "border-[#1A5FAB] bg-[#EFF6FF]"
                                  : "border-[#E2E8F0] bg-white",
                              readOnly ? "cursor-default" : "cursor-pointer hover:border-[#1A5FAB]",
                            )}
                          >
                            {/* Checkbox, tên quyền và nút phạm vi cùng nằm trên dòng cao 20px (leading-5) → thẳng hàng */}
                            <div className="flex h-5 shrink-0 items-center">
                              <Checkbox
                                checked={checked}
                                disabled={readOnly}
                                tabIndex={-1}
                                aria-hidden
                                className="pointer-events-none"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <AppTooltip content={label} onlyWhenTruncated>
                                <p className="truncate text-[length:var(--fs-body)] font-medium leading-5 text-[#2D3748]">{label}</p>
                              </AppTooltip>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                <span className="text-[length:var(--fs-xs)] text-[#718096]">{permissionCode(p)}</span>
                                {p.dataScoped && checked && draft.mode === "days" && draft.days && (
                                  <span className="rounded-full bg-[#1A5FAB]/10 px-1.5 text-[length:var(--fs-xs)] font-medium text-[#1A5FAB]">
                                    {formatScopeDays(draft.days)}
                                  </span>
                                )}
                              </div>
                              {error && <p className="mt-1 text-[length:var(--fs-xs)] text-error">{error}</p>}
                            </div>
                            {/* Chỉ quyền giới hạn được mới có nút phạm vi; chưa tick thì mờ (chọn quyền trước) */}
                            {p.dataScoped && (
                              <div className="flex h-5 shrink-0 items-center">
                                <ScopePopover
                                  title={`Phạm vi dữ liệu: ${label}`}
                                  hint={scopeHint(p.module)}
                                  value={draft}
                                  max={editorMax(p)}
                                  disabledReason={lockReason ?? (checked ? undefined : "Chọn quyền này trước để đặt phạm vi dữ liệu")}
                                  hasError={!!error}
                                  onChange={(next) => updateScope(p.id, next)}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

        </TabsContent>

        {/* Ẩn trường — vai trò Admin luôn xem được mọi trường nên không có tab này */}
        {showHiddenTab && (
          <TabsContent value="hidden" className="m-0 sm:min-h-0 sm:flex-1 sm:overflow-y-auto sm:pb-1 sm:pr-1">
            <HiddenFieldsSection
              catalog={hideable.data}
              isLoading={hideable.isLoading}
              isError={hideable.isError}
              onRetry={hideable.refetch}
              hidden={hidden}
              onChange={changeHidden}
              editorHidden={editorHidden}
              lockReason={blockedReason}
              serverErrors={hiddenServerErrors}
            />
          </TabsContent>
        )}
      </Tabs>

      {/* Thanh lưu dùng chung 2 tab (1 lần PUT) — dính đáy khi cuộn; vai trò Admin cố định, không có thao tác lưu */}
      {!isAdminRole && (
        <div className="sticky bottom-0 z-10 flex shrink-0 sm:static flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-white/95 px-4 py-3 shadow-popover backdrop-blur">
          <p className="text-[length:var(--fs-body)] text-[#718096]">
            {isDirty
              ? `Có thay đổi chưa lưu ở: ${[isPermDirty && "Quyền truy cập", isHiddenDirty && "Ẩn trường thông tin"]
                  .filter(Boolean)
                  .join(", ")}`
              : "Chưa có thay đổi"}
          </p>
          <AppTooltip content={isDirty ? saveDisabledReason : blockedReason}>
            <Button
              onClick={() => setShowConfirm(true)}
              disabled={!isDirty || isPending || !!saveDisabledReason}
              className="cursor-pointer bg-[#1A5FAB] hover:bg-[#15499A]"
            >
              Lưu thay đổi
            </Button>
          </AppTooltip>
        </div>
      )}

      <ConfirmModal
        open={showConfirm}
        onOpenChange={setShowConfirm}
        title="Xác nhận cập nhật phân quyền"
        description={`Thay đổi quyền và phạm vi dữ liệu của vai trò "${getRoleLabel(roleDetail.name)}" áp dụng cho người dùng thuộc vai trò này khi phiên đăng nhập được làm mới (chậm nhất sau 15 phút)${isHiddenDirty ? "; thay đổi ẩn trường có hiệu lực ngay" : ""}. Bạn có chắc chắn muốn tiếp tục?`}
        confirmLabel="Xác nhận"
        cancelLabel="Hủy"
        variant="primary"
        loading={isPending}
        onConfirm={() => mutate(buildPayload())}
      />
    </div>
  );
}

// ─── RoleCard ─────────────────────────────────────────────────────────────────

interface RoleCardProps {
  role: Role;
  selected: boolean;
  onClick: () => void;
}

function RoleCard({ role, selected, onClick }: RoleCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "w-full cursor-pointer rounded-lg border p-4 text-left transition-all",
        selected
          ? "border-[#1A5FAB] bg-[#E8F0FB] shadow-sm"
          : "border-[#E2E8F0] bg-white hover:border-[#1A5FAB] hover:bg-[#F8FAFC]"
      )}
    >
      <div className="flex items-center gap-3">
        <div
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
            selected ? "bg-[#1A5FAB]" : "bg-[#E2E8F0]"
          )}
        >
          <Shield size={16} className={selected ? "text-white" : "text-[#718096]"} />
        </div>
        <div className="flex-1 overflow-hidden">
          <p
            className={cn(
              "text-[length:var(--fs-base)] font-semibold",
              selected ? "text-[#1A5FAB]" : "text-[#1A3A5C]"
            )}
          >
            {getRoleLabel(role.name)}
          </p>
          <p className="truncate text-[length:var(--fs-body)] text-[#718096]">
            {role.description}
          </p>
        </div>
        <Badge
          className={cn(
            "shrink-0 text-[length:var(--fs-xs)]",
            selected
              ? "bg-[#1A5FAB] text-white hover:bg-[#1A5FAB]"
              : "bg-[#F4F6F8] text-[#718096] hover:bg-[#F4F6F8]"
          )}
        >
          {role.permissions.length} quyền
        </Badge>
      </div>
    </button>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function RolesPermissionsPage() {
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<"list" | "editor">("list");

  const { data: rolesData } = useQuery({
    queryKey: QUERY_KEYS.roles.all,
    queryFn: getRoles,
  });

  const { data: permissionsData } = useQuery({
    queryKey: QUERY_KEYS.permissions.all,
    queryFn: getPermissions,
  });

  // Danh mục field ẩn được — khối hiện lỗi + Thử lại tại chỗ nên không toast
  const hideableQuery = useQuery({
    queryKey: QUERY_KEYS.roles.hideableFields,
    queryFn: getHideableFields,
    staleTime: Infinity,
    meta: { silentError: true },
  });
  const hideable: HideableCatalog = {
    data: hideableQuery.data?.data,
    isLoading: hideableQuery.isLoading,
    isError: hideableQuery.isError,
    refetch: () => void hideableQuery.refetch(),
  };

  const roles: Role[] = rolesData?.data ?? [];

  // Mới vào trang: desktop chọn sẵn Admin (không có thì vai trò đầu tiên). Tính từ dữ liệu, không dùng effect.
  // Mobile vẫn mở ở danh sách (mobileView = "list") nên chỉ dùng id này để nạp editor, không tô sáng thẻ.
  const defaultRoleId = (roles.find((r) => r.name === "admin") ?? roles[0])?.id ?? null;
  const activeRoleId = selectedRoleId ?? defaultRoleId;

  const { data: roleDetailData } = useQuery({
    queryKey: QUERY_KEYS.roles.detail(activeRoleId!),
    queryFn: () => getRoleDetail(activeRoleId!),
    enabled: activeRoleId !== null,
  });

  const allPermissions: Permission[] = permissionsData?.data ?? [];
  const roleDetail: RoleDetail | null = roleDetailData?.data ?? null;

  const handleSelectRole = (id: string) => {
    setSelectedRoleId(id);
    setMobileView("editor");
  };

  const handleSaved = () => {};

  return (
    <div className="flex flex-col gap-[var(--sp-section)] sm:h-[calc(100vh-4rem-2*var(--sp-page))]">
      <PageHeader title="Phân quyền vai trò" />

      {/* ── Desktop layout: 2 cột — tiêu đề, danh sách vai trò, header vai trò + tab đứng yên; chỉ nội dung tab cuộn ── */}
      <div className="hidden min-h-0 flex-1 gap-6 sm:grid sm:grid-cols-[280px_1fr] sm:grid-rows-[minmax(0,1fr)]">
        {/* Cột trái — danh sách roles (nhiều vai trò thì tự cuộn trong cột) */}
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto pb-1">
          <p className="text-[length:var(--fs-body)] font-medium text-[#718096]">
            Chọn vai trò để chỉnh sửa
          </p>
          {roles.map((role) => (
            <RoleCard
              key={role.id}
              role={role}
              selected={activeRoleId === role.id}
              onClick={() => setSelectedRoleId(role.id)}
            />
          ))}
        </div>

        {/* Cột phải — editor */}
        <div className="min-h-0">
          {roleDetail ? (
            <PermissionEditor
              key={roleDetail.id}
              roleDetail={roleDetail}
              allPermissions={allPermissions}
              hideable={hideable}
              onSaved={handleSaved}
            />
          ) : (
            <div className="flex h-full min-h-[300px] items-center justify-center rounded-lg border border-dashed border-[#E2E8F0] text-[length:var(--fs-body)] text-[#718096]">
              Chọn một vai trò để xem và chỉnh sửa phân quyền
            </div>
          )}
        </div>
      </div>

      {/* ── Mobile layout: 2 màn ── */}
      <div className="sm:hidden">
        {mobileView === "list" ? (
          <div className="flex flex-col gap-3">
            <p className="text-[length:var(--fs-body)] font-medium text-[#718096]">
              Chọn vai trò để chỉnh sửa
            </p>
            {roles.map((role) => (
              <RoleCard
                key={role.id}
                role={role}
                selected={selectedRoleId === role.id}
                onClick={() => handleSelectRole(role.id)}
              />
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <button
              type="button"
              onClick={() => setMobileView("list")}
              className="flex cursor-pointer items-center gap-1 text-[length:var(--fs-body)] text-[#1A5FAB]"
            >
              <ChevronLeft size={16} />
              Danh sách vai trò
            </button>
            {roleDetail && (
              <PermissionEditor
                key={roleDetail.id}
                roleDetail={roleDetail}
                allPermissions={allPermissions}
                hideable={hideable}
                onSaved={() => {
                  handleSaved();
                  setMobileView("list");
                }}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
