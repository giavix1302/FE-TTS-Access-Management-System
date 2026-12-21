import { useState, type ReactNode } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/shared/Switch";
import {
  MobileSheetBody,
  MobileSheetContent,
  MobileSheetDialog,
  MobileSheetFooter,
  MobileSheetHeader,
  MobileSheetTitle,
} from "@/components/shared/MobileSheet";
import { getNotificationRecipientOptions, updateNotificationRule } from "@/api/notifications.api";
import { applyApiErrors, getApiError, getApiErrorMessage, isConcurrentUpdateError } from "@/utils/apiError";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { cn } from "@/lib/utils";
import { RecipientsField } from "@/pages/notification-settings/components/RecipientsField";
import {
  buildRecipientDrafts,
  buildRecipientRoles,
  buildRuleBody,
  getRuleDefaults,
  getUpcomingDays,
  makeRuleSchema,
  type RuleFormValues,
} from "@/pages/notification-settings/ruleForm.schema";
import type {
  NotificationRoleOption,
  NotificationRule,
  UpdateNotificationRuleInput,
} from "@/types/notification.types";

const FORM_ID = "notification-rule-form";

// Tên field lỗi của BE → ô trên form
const FIELD_MAP: Record<string, string> = {
  isEnabled: "isEnabled",
  upcoming: "upcomingEnabled",
  "upcoming.enabled": "upcomingEnabled",
  "upcoming.daysBefore": "daysBefore",
  "upcoming.intervalDays": "upcomingInterval",
  "upcoming.maxCount": "upcomingMaxCount",
  overdue: "overdueEnabled",
  "overdue.enabled": "overdueEnabled",
  "overdue.intervalDays": "overdueInterval",
  "overdue.maxCount": "overdueMaxCount",
  recipients: "recipients",
};

function NumberField({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="flex flex-col gap-1.5 text-[length:var(--fs-body)] font-medium">
        {label}
        {children}
      </Label>
      {error && <p className="text-[length:var(--fs-xs)] text-error">{error}</p>}
    </div>
  );
}

function ScheduleBlock({
  title,
  toggle,
  error,
  children,
}: {
  title: string;
  toggle: ReactNode;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[length:var(--fs-base)] font-semibold text-text-primary">{title}</span>
        {toggle}
      </div>
      {error && <p className="text-[length:var(--fs-xs)] text-error">{error}</p>}
      {children}
    </div>
  );
}

// Mount sau khi đã có danh sách vai trò mới nhất → giá trị mặc định đúng ngay từ đầu
function RuleForm({
  rule,
  options,
  pendingChange,
  onClose,
}: {
  rule: NotificationRule;
  options: NotificationRoleOption[];
  pendingChange: (pending: boolean) => void;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [{ roles, drafts }] = useState(() => {
    const roles = buildRecipientRoles(rule, options);
    return { roles, drafts: buildRecipientDrafts(rule, roles) };
  });

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<RuleFormValues>({
    resolver: zodResolver(makeRuleSchema(rule, drafts)),
    defaultValues: getRuleDefaults(rule, drafts),
  });

  const [upcomingEnabled, overdueEnabled, daysBefore, upcomingInterval, upcomingMaxCount] = useWatch({
    control,
    name: ["upcomingEnabled", "overdueEnabled", "daysBefore", "upcomingInterval", "upcomingMaxCount"],
  });
  const upcomingDays = getUpcomingDays(daysBefore, upcomingInterval, upcomingMaxCount);

  const { mutate, isPending } = useMutation({
    mutationFn: (body: UpdateNotificationRuleInput) => updateNotificationRule(rule.type, body),
    onMutate: () => pendingChange(true),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.notificationRules.all });
      toast.success("Đã lưu cấu hình thông báo");
      onClose();
    },
    onError: (err, body) => {
      if (getApiError(err).code === "NOTIFICATION_RULE_NOT_FOUND") {
        toast.error(getApiErrorMessage(err));
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.notificationRules.all });
        onClose();
        return;
      }
      applyApiErrors(err, setError, (field) => {
        // recipients[i].… theo vị trí trong payload → đúng dòng vai trò trên form
        const match = /^recipients\[(\d+)\]/.exec(field);
        if (!match) return FIELD_MAP[field];
        const roleId = body.recipients?.[Number(match[1])]?.roleId;
        const index = drafts.findIndex((d) => d.roleId === roleId);
        return index >= 0 ? `recipients.${index}.userIds` : "recipients";
      });
      if (isConcurrentUpdateError(err)) onClose();
    },
    onSettled: () => pendingChange(false),
  });

  const submit = handleSubmit((values) => {
    const body = buildRuleBody(rule, drafts, values);
    if (Object.keys(body).length === 0) onClose();
    else mutate(body);
  });

  const toggle = (name: "isEnabled" | "upcomingEnabled" | "overdueEnabled", label: string) => (
    <Controller
      control={control}
      name={name}
      // Lỗi "bật ít nhất một lịch" / "chọn vai trò" phụ thuộc chéo giữa các công tắc → kiểm tra lại cùng lúc
      rules={{ deps: ["isEnabled", "upcomingEnabled", "overdueEnabled", "recipients"] }}
      render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} aria-label={label} />}
    />
  );

  const numberInput = (
    name: "daysBefore" | "upcomingInterval" | "upcomingMaxCount" | "overdueInterval" | "overdueMaxCount",
    disabled: boolean,
    deps?: "upcomingMaxCount",
  ) => <Input {...register(name, { deps })} inputMode="numeric" disabled={disabled} className="border-border" />;

  const recipientsError = errors.recipients?.message ?? errors.recipients?.root?.message;

  return (
    <form id={FORM_ID} onSubmit={submit} className="sm:flex sm:min-h-0 sm:flex-col sm:gap-4">
      <MobileSheetBody className="sm:min-h-0 sm:overflow-y-auto sm:pr-1">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[length:var(--fs-base)] font-semibold text-text-primary">Bật loại thông báo này</p>
            <p className="text-[length:var(--fs-body)] text-text-secondary">
              {rule.kind === "event"
                ? "Gửi ngay khi có người thao tác. Người thao tác không nhận thông báo về việc của chính mình."
                : "Mỗi ngày một lần, đến giờ gửi hệ thống quét dữ liệu và nhắc theo lịch bên dưới."}
            </p>
          </div>
          {toggle("isEnabled", "Bật loại thông báo này")}
        </div>

        {rule.upcoming && (
          <ScheduleBlock
            title="Nhắc trước hạn"
            toggle={toggle("upcomingEnabled", "Nhắc trước hạn")}
            error={errors.upcomingEnabled?.message}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <NumberField label="Trước hạn (ngày)" error={errors.daysBefore?.message}>
                {numberInput("daysBefore", !upcomingEnabled, "upcomingMaxCount")}
              </NumberField>
              <NumberField label="Mỗi (ngày)" error={errors.upcomingInterval?.message}>
                {numberInput("upcomingInterval", !upcomingEnabled, "upcomingMaxCount")}
              </NumberField>
              <NumberField label="Số lần" error={errors.upcomingMaxCount?.message}>
                {numberInput("upcomingMaxCount", !upcomingEnabled)}
              </NumberField>
            </div>
            {upcomingEnabled && upcomingDays.length > 0 && (
              <p className="text-[length:var(--fs-xs)] text-text-secondary">
                Gửi khi còn {upcomingDays.slice(0, 8).join(", ")}
                {upcomingDays.length > 8 ? ", …" : ""} ngày (0 là đúng ngày hết hạn).
              </p>
            )}
          </ScheduleBlock>
        )}

        {rule.overdue && (
          <ScheduleBlock
            title="Nhắc quá hạn"
            toggle={toggle("overdueEnabled", "Nhắc quá hạn")}
            error={errors.overdueEnabled?.message}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <NumberField label="Mỗi (ngày)" error={errors.overdueInterval?.message}>
                {numberInput("overdueInterval", !overdueEnabled)}
              </NumberField>
              <NumberField label="Số lần (0 = đến khi xử lý xong)" error={errors.overdueMaxCount?.message}>
                {numberInput("overdueMaxCount", !overdueEnabled)}
              </NumberField>
            </div>
            <p className="text-[length:var(--fs-xs)] text-text-secondary">Bắt đầu từ ngày sau ngày hết hạn.</p>
          </ScheduleBlock>
        )}

        <div className="flex flex-col gap-2">
          <p className="text-[length:var(--fs-base)] font-semibold text-text-primary">Người nhận</p>
          <p className="text-[length:var(--fs-body)] text-text-secondary">
            Chỉ liệt kê vai trò có quyền xem dữ liệu của loại này. Chọn "Tất cả" thì người được thêm vào vai trò sau này
            cũng nhận.
          </p>
          {recipientsError && <p className={cn("text-[length:var(--fs-xs)] text-error")}>{recipientsError}</p>}
          <Controller
            control={control}
            name="recipients"
            render={({ field }) => (
              <RecipientsField
                roles={roles}
                value={field.value}
                onChange={field.onChange}
                getError={(index) => {
                  const error = errors.recipients?.[index]?.userIds;
                  return error?.message ?? error?.root?.message;
                }}
              />
            )}
          />
        </div>
      </MobileSheetBody>

      <MobileSheetFooter className="sm:[form>&]:mt-0">
        <Button type="button" variant="outline" className="cursor-pointer border-border" onClick={onClose} disabled={isPending}>
          Hủy
        </Button>
        <Button type="submit" className="cursor-pointer bg-primary text-white hover:bg-primary-dark" disabled={isPending}>
          {isPending ? "Đang lưu..." : "Lưu"}
        </Button>
      </MobileSheetFooter>
    </form>
  );
}

// Chỉ mount khi đang sửa (`{editing && <RuleFormDialog />}`) nên mỗi lần mở là form mới
export function RuleFormDialog({ rule, onClose }: { rule: NotificationRule; onClose: () => void }) {
  const [pending, setPending] = useState(false);
  const options = useQuery({
    queryKey: QUERY_KEYS.notificationRules.recipients(rule.type),
    queryFn: () => getNotificationRecipientOptions(rule.type),
    // Người trong vai trò có thể vừa đổi ở màn khác → luôn tải lại khi mở
    refetchOnMount: "always",
    meta: { silentError: true },
  });

  return (
    // Đang lưu thì Esc / bấm nền không đóng
    <MobileSheetDialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <MobileSheetContent
        mobileVariant="sheet"
        title={rule.label}
        className="sm:!flex sm:max-w-xl sm:!max-h-[90dvh] sm:flex-col sm:!overflow-hidden"
      >
        <MobileSheetHeader>
          <MobileSheetTitle>{rule.label}</MobileSheetTitle>
        </MobileSheetHeader>
        {options.data && options.isFetchedAfterMount ? (
          <RuleForm rule={rule} options={options.data} pendingChange={setPending} onClose={onClose} />
        ) : options.isError && !options.isFetching ? (
          <MobileSheetBody className="items-center py-8">
            <p className="text-center text-[length:var(--fs-body)] text-text-secondary">
              {getApiErrorMessage(options.error, "Không tải được danh sách người nhận")}
            </p>
            <Button type="button" variant="outline" size="sm" className="cursor-pointer" onClick={() => options.refetch()}>
              Thử lại
            </Button>
          </MobileSheetBody>
        ) : (
          <MobileSheetBody className="items-center py-10">
            <p className="text-[length:var(--fs-body)] text-text-secondary">Đang tải...</p>
          </MobileSheetBody>
        )}
      </MobileSheetContent>
    </MobileSheetDialog>
  );
}
