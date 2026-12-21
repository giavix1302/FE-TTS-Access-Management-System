import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Settings2, ShieldOff, TriangleAlert } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { Switch } from "@/components/shared/Switch";
import { Button } from "@/components/ui/button";
import { getNotificationRules, updateNotificationRule } from "@/api/notifications.api";
import { usePermission } from "@/hooks/usePermission";
import { getNotificationTypeConfig } from "@/constants/notification";
import { getRoleLabel } from "@/constants/role";
import { getApiErrorMessage } from "@/utils/apiError";
import { QUERY_KEYS } from "@/utils/queryKeys";
import { cn } from "@/lib/utils";
import { SendTimeCard } from "@/pages/notification-settings/components/SendTimeCard";
import { RuleFormDialog } from "@/pages/notification-settings/components/RuleFormDialog";
import { describeRecipients, describeSchedule } from "@/pages/notification-settings/ruleForm.schema";
import type { NotificationRule } from "@/types/notification.types";

const GROUPS = [
  { kind: "reminder", title: "Nhắc theo ngày" },
  { kind: "event", title: "Báo ngay" },
] as const;

function RuleCard({
  rule,
  toggling,
  onToggle,
  onEdit,
}: {
  rule: NotificationRule;
  toggling: boolean;
  onToggle: (isEnabled: boolean) => void;
  onEdit: () => void;
}) {
  const Icon = getNotificationTypeConfig(rule.type).icon;
  const blockedRoles = rule.recipients.filter((r) => !r.canReceive).map((r) => getRoleLabel(r.roleName));

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-bg-card p-4">
      <div className="flex items-start gap-3">
        <div
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
            rule.isEnabled ? "bg-primary-light text-primary" : "bg-bg-page text-text-secondary",
          )}
        >
          <Icon size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[length:var(--fs-base)] font-semibold text-text-primary">{rule.label}</p>
          {!rule.isEnabled && <p className="text-[length:var(--fs-xs)] text-text-secondary">Đang tắt</p>}
        </div>
        <Switch
          checked={rule.isEnabled}
          onCheckedChange={onToggle}
          disabled={toggling}
          aria-label={`Bật thông báo "${rule.label}"`}
        />
      </div>

      <div className="flex flex-col gap-1 text-[length:var(--fs-body)] text-text-secondary">
        {describeSchedule(rule).map((line) => (
          <p key={line}>{line}</p>
        ))}
        <p>
          Người nhận: <span className="font-medium text-text-primary">{describeRecipients(rule)}</span>
        </p>
        {blockedRoles.length > 0 && (
          <p className="flex items-start gap-1.5 text-warning">
            <TriangleAlert size={14} className="mt-0.5 shrink-0" />
            <span>{blockedRoles.join(", ")}: thiếu quyền xem dữ liệu loại này nên không nhận được.</span>
          </p>
        )}
      </div>

      <Button type="button" variant="outline" size="sm" className="mt-auto cursor-pointer gap-1.5 self-end" onClick={onEdit}>
        <Settings2 size={14} />
        Cấu hình
      </Button>
    </div>
  );
}

export default function NotificationSettingsPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = usePermission();
  const canManage = hasPermission("notifications.manage");
  const [editing, setEditing] = useState<NotificationRule | null>(null);

  const rules = useQuery({
    queryKey: QUERY_KEYS.notificationRules.all,
    queryFn: getNotificationRules,
    enabled: canManage,
    // `canReceive` đổi theo quyền của vai trò (sửa ở màn Phân quyền) → luôn tải lại khi vào trang
    refetchOnMount: "always",
    meta: { silentError: true },
  });

  // Bật / tắt nhanh trên thẻ. Bật lại có thể bị BE từ chối (chưa có người nhận, tắt hết lịch) → toast message
  const toggle = useMutation({
    mutationFn: ({ type, isEnabled }: { type: string; isEnabled: boolean }) =>
      updateNotificationRule(type, { isEnabled }),
    onSuccess: (_data, { isEnabled }) => toast.success(isEnabled ? "Đã bật thông báo" : "Đã tắt thông báo"),
    onError: (err) => toast.error(getApiErrorMessage(err)),
    // Trả promise → công tắc khóa tới khi danh sách mới về
    onSettled: () => queryClient.invalidateQueries({ queryKey: QUERY_KEYS.notificationRules.all, exact: true }),
  });

  if (!canManage) {
    return (
      <div className="flex flex-col gap-[var(--sp-section)]">
        <PageHeader title="Cấu hình thông báo" />
        <div className="rounded-lg border border-border bg-bg-card">
          <EmptyState
            icon={<ShieldOff className="h-7 w-7 text-text-secondary" />}
            title="Không có quyền cấu hình thông báo"
            description="Liên hệ quản trị viên nếu bạn cần truy cập."
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-[var(--sp-section)]">
      <PageHeader
        title="Cấu hình thông báo"
        subtitle="Thay đổi có hiệu lực từ lần gửi kế tiếp"
      />

      <SendTimeCard />

      {rules.data ? (
        GROUPS.map((group) => {
          const items = rules.data.filter((r) => r.kind === group.kind);
          if (items.length === 0) return null;
          return (
            <section key={group.kind} className="flex flex-col gap-3">
              <h2 className="text-[length:var(--fs-base)] font-semibold text-text-primary">{group.title}</h2>
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
                {items.map((rule) => (
                  <RuleCard
                    key={rule.type}
                    rule={rule}
                    toggling={toggle.isPending && toggle.variables?.type === rule.type}
                    onToggle={(isEnabled) => toggle.mutate({ type: rule.type, isEnabled })}
                    onEdit={() => setEditing(rule)}
                  />
                ))}
              </div>
            </section>
          );
        })
      ) : rules.isError ? (
        <div className="flex flex-col items-center gap-3 py-12 text-text-secondary">
          <p className="text-[length:var(--fs-base)]">Không tải được cấu hình thông báo</p>
          <Button type="button" variant="outline" size="sm" className="cursor-pointer" onClick={() => rules.refetch()}>
            Thử lại
          </Button>
        </div>
      ) : (
        <p className="py-12 text-center text-[length:var(--fs-body)] text-text-secondary">Đang tải...</p>
      )}

      {editing && <RuleFormDialog key={editing.type} rule={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
