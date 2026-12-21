import { TriangleAlert } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { getRoleLabel } from "@/constants/role";
import { cn } from "@/lib/utils";
import type { RecipientDraft, RecipientRole } from "@/pages/notification-settings/ruleForm.schema";

interface RecipientsFieldProps {
  /** Cùng thứ tự với `value` */
  roles: RecipientRole[];
  value: RecipientDraft[];
  onChange: (value: RecipientDraft[]) => void;
  /** Lỗi theo vị trí vai trò trong `value` */
  getError: (index: number) => string | undefined;
}

export function RecipientsField({ roles, value, onChange, getError }: RecipientsFieldProps) {
  const patch = (index: number, next: Partial<RecipientDraft>) =>
    onChange(value.map((draft, i) => (i === index ? { ...draft, ...next } : draft)));

  return (
    <div className="flex flex-col gap-2">
      {roles.map((role, index) => {
        const draft = value[index];
        if (!draft) return null;
        const label = getRoleLabel(role.roleName);
        const error = getError(index);
        const checkboxId = `recipient-role-${role.roleId}`;
        // Vai trò mất quyền mà đang nhận tất cả: không có danh sách người để chọn riêng
        const noMembers = role.users.length === 0;

        return (
          <div
            key={role.roleId}
            className={cn(
              "rounded-lg border px-3 py-2.5",
              error ? "border-error" : draft.selected ? "border-primary bg-primary-light/40" : "border-border",
            )}
          >
            <div className="flex flex-wrap items-center gap-2">
              <Checkbox
                id={checkboxId}
                checked={draft.selected}
                onCheckedChange={(checked) => patch(index, { selected: checked === true })}
                className="cursor-pointer"
              />
              <label htmlFor={checkboxId} className="cursor-pointer text-[length:var(--fs-body)] font-medium text-text-primary">
                {label}
              </label>
              {!role.canReceive && (
                <span className="flex items-center gap-1 rounded-full bg-warning-light px-2 py-0.5 text-[length:var(--fs-xs)] font-medium text-warning">
                  <TriangleAlert size={12} />
                  Thiếu quyền xem, không nhận được
                </span>
              )}
            </div>

            {draft.selected && (
              <div className="mt-2 flex flex-col gap-2 pl-6">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[length:var(--fs-body)] text-text-secondary">
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="radio"
                      name={`recipient-mode-${role.roleId}`}
                      checked={draft.allUsers}
                      onChange={() => patch(index, { allUsers: true })}
                      className="cursor-pointer accent-primary"
                    />
                    Tất cả người trong vai trò
                  </label>
                  <AppTooltip content={noMembers ? "Không có người nào để chọn riêng" : undefined}>
                    <label className={cn("flex items-center gap-1.5", noMembers ? "cursor-not-allowed opacity-50" : "cursor-pointer")}>
                      <input
                        type="radio"
                        name={`recipient-mode-${role.roleId}`}
                        checked={!draft.allUsers}
                        disabled={noMembers}
                        onChange={() => patch(index, { allUsers: false })}
                        className={cn("accent-primary", !noMembers && "cursor-pointer")}
                      />
                      Chọn người
                    </label>
                  </AppTooltip>
                </div>

                {!draft.allUsers && (
                  <div className="flex max-h-44 flex-col gap-1.5 overflow-y-auto rounded-md border border-border bg-bg-card p-2">
                    {noMembers ? (
                      <p className="text-[length:var(--fs-body)] text-text-secondary">Chưa có người nào được chọn</p>
                    ) : (
                      role.users.map((user) => {
                        const checked = draft.userIds.includes(user.id);
                        const userCheckboxId = `recipient-${role.roleId}-${user.id}`;
                        return (
                          <div key={user.id} className="flex items-center gap-2">
                            <Checkbox
                              id={userCheckboxId}
                              checked={checked}
                              onCheckedChange={(next) =>
                                patch(index, {
                                  userIds:
                                    next === true
                                      ? [...draft.userIds, user.id]
                                      : draft.userIds.filter((id) => id !== user.id),
                                })
                              }
                              className="cursor-pointer"
                            />
                            <label htmlFor={userCheckboxId} className="min-w-0 cursor-pointer break-words text-[length:var(--fs-body)] text-text-primary">
                              {user.fullName}
                              {!user.isActive && <span className="ml-1 text-text-secondary">(đang khóa)</span>}
                            </label>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            )}

            {error && <p className="mt-1.5 text-[length:var(--fs-xs)] text-error">{error}</p>}
          </div>
        );
      })}
    </div>
  );
}
