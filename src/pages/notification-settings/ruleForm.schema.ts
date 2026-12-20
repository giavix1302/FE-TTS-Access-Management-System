import { z } from "zod";
import { getRoleLabel } from "@/constants/role";
import type {
  NotificationRecipientInput,
  NotificationRoleOption,
  NotificationRule,
  NotificationRuleUser,
  UpdateNotificationRuleInput,
} from "@/types/notification.types";

// Giới hạn trùng validator BE (UpdateNotificationRuleCommandValidator)
const MAX_DAYS = 365;
const MAX_TIMES = 100;

/** 1 vai trò chọn được (hoặc đang có sẵn) trong dialog cấu hình */
export interface RecipientRole {
  roleId: string;
  roleName: string;
  /** false = đang có trong cấu hình nhưng thiếu quyền xem dữ liệu của loại này */
  canReceive: boolean;
  users: NotificationRuleUser[];
}

export interface RecipientDraft {
  roleId: string;
  selected: boolean;
  allUsers: boolean;
  userIds: string[];
}

// Vai trò được phép chọn (GET …/recipients) + vai trò đang có sẵn nhưng đã mất quyền: BE không liệt kê nữa
// nhưng vẫn cho gửi lại, nên phải giữ để lưu không làm mất. Vai trò này chỉ biết những người đã chọn
export function buildRecipientRoles(rule: NotificationRule, options: NotificationRoleOption[]): RecipientRole[] {
  const eligible = new Set(options.map((o) => o.roleId));
  return [
    ...options.map((o) => ({ roleId: o.roleId, roleName: o.roleName, canReceive: true, users: o.users })),
    ...rule.recipients
      .filter((r) => !eligible.has(r.roleId))
      .map((r) => ({ roleId: r.roleId, roleName: r.roleName, canReceive: r.canReceive, users: r.users })),
  ];
}

export function buildRecipientDrafts(rule: NotificationRule, roles: RecipientRole[]): RecipientDraft[] {
  return roles.map((role) => {
    const current = rule.recipients.find((r) => r.roleId === role.roleId);
    const members = new Set(role.users.map((u) => u.id));
    return {
      roleId: role.roleId,
      selected: !!current,
      allUsers: current?.allUsers ?? true,
      userIds: current?.users.map((u) => u.id).filter((id) => members.has(id)) ?? [],
    };
  });
}

const toRecipientInputs = (drafts: RecipientDraft[]): NotificationRecipientInput[] =>
  drafts
    .filter((d) => d.selected)
    .map((d) =>
      d.allUsers ? { roleId: d.roleId, allUsers: true } : { roleId: d.roleId, allUsers: false, userIds: d.userIds },
    );

// So sánh tập người nhận, không phụ thuộc thứ tự tick
const recipientsSignature = (drafts: RecipientDraft[]): string =>
  toRecipientInputs(drafts)
    .map((r) => `${r.roleId}:${r.allUsers ? "*" : [...(r.userIds ?? [])].sort().join(",")}`)
    .sort()
    .join("|");

export const getRuleDefaults = (rule: NotificationRule, drafts: RecipientDraft[]) => ({
  isEnabled: rule.isEnabled,
  upcomingEnabled: rule.upcoming?.enabled ?? false,
  daysBefore: String(rule.upcoming?.daysBefore ?? ""),
  upcomingInterval: String(rule.upcoming?.intervalDays ?? ""),
  upcomingMaxCount: String(rule.upcoming?.maxCount ?? ""),
  overdueEnabled: rule.overdue?.enabled ?? false,
  overdueInterval: String(rule.overdue?.intervalDays ?? ""),
  overdueMaxCount: String(rule.overdue?.maxCount ?? ""),
  recipients: drafts,
});

export type RuleFormValues = ReturnType<typeof getRuleDefaults>;

const parseInRange = (value: string, min: number, max: number): number | undefined => {
  const text = value.trim();
  if (!/^\d+$/.test(text)) return undefined;
  const n = Number(text);
  return n >= min && n <= max ? n : undefined;
};

/** Các ngày còn lại (trước hạn) sẽ gửi nhắc, vd 15/5/3 → [15, 10, 5]. Trống nếu số liệu chưa hợp lệ */
export function getUpcomingDays(daysBefore: string, interval: string, maxCount: string): number[] {
  const days = parseInRange(daysBefore, 0, MAX_DAYS);
  const step = parseInRange(interval, 1, MAX_DAYS);
  const count = parseInRange(maxCount, 1, MAX_TIMES);
  if (days === undefined || step === undefined || count === undefined) return [];
  if ((count - 1) * step > days) return [];
  return Array.from({ length: count }, (_, i) => days - i * step);
}

export function makeRuleSchema(rule: NotificationRule, initialRecipients: RecipientDraft[]) {
  return z
    .object({
      isEnabled: z.boolean(),
      upcomingEnabled: z.boolean(),
      daysBefore: z.string(),
      upcomingInterval: z.string(),
      upcomingMaxCount: z.string(),
      overdueEnabled: z.boolean(),
      overdueInterval: z.string(),
      overdueMaxCount: z.string(),
      recipients: z.array(
        z.object({
          roleId: z.string(),
          selected: z.boolean(),
          allUsers: z.boolean(),
          userIds: z.array(z.string()),
        }),
      ),
    })
    .superRefine((v, ctx) => {
      const issue = (path: (string | number)[], message: string) =>
        ctx.addIssue({ code: "custom", path, message });

      const check = (key: keyof typeof v, value: string, min: number, max: number) => {
        const n = parseInRange(value, min, max);
        if (n === undefined) issue([key], `Nhập số nguyên từ ${min} đến ${max}`);
        return n;
      };

      // Số chỉ kiểm tra khi lịch đang bật (tắt thì FE không gửi số)
      if (rule.upcoming && v.upcomingEnabled) {
        const days = check("daysBefore", v.daysBefore, 0, MAX_DAYS);
        const step = check("upcomingInterval", v.upcomingInterval, 1, MAX_DAYS);
        const count = check("upcomingMaxCount", v.upcomingMaxCount, 1, MAX_TIMES);
        if (days !== undefined && step !== undefined && count !== undefined && (count - 1) * step > days) {
          issue(
            ["upcomingMaxCount"],
            `Nhắc trước ${days} ngày, mỗi ${step} ngày thì tối đa ${Math.floor(days / step) + 1} lần`,
          );
        }
      }
      if (rule.overdue && v.overdueEnabled) {
        check("overdueInterval", v.overdueInterval, 1, MAX_DAYS);
        check("overdueMaxCount", v.overdueMaxCount, 0, MAX_TIMES);
      }

      const hasSchedule = !!rule.upcoming || !!rule.overdue;
      const anyScheduleOn = (!!rule.upcoming && v.upcomingEnabled) || (!!rule.overdue && v.overdueEnabled);
      if (v.isEnabled && hasSchedule && !anyScheduleOn) {
        issue(
          [rule.upcoming ? "upcomingEnabled" : "overdueEnabled"],
          "Cần bật ít nhất một lịch nhắc, hoặc tắt loại thông báo này",
        );
      }

      if (v.isEnabled && !v.recipients.some((r) => r.selected)) {
        issue(["recipients"], "Chọn ít nhất một vai trò nhận, hoặc tắt loại thông báo này");
      }
      // BE chỉ kiểm tra người nhận khi `recipients` được gửi (tức là có thay đổi)
      else if (recipientsSignature(v.recipients) !== recipientsSignature(initialRecipients)) {
        v.recipients.forEach((r, i) => {
          if (r.selected && !r.allUsers && r.userIds.length === 0) {
            issue(["recipients", i, "userIds"], "Chọn ít nhất một người, hoặc chọn tất cả người trong vai trò");
          }
        });
      }
    });
}

// PUT sửa từng phần: chỉ gửi phần đã đổi. `recipients` gửi là thay toàn bộ
export function buildRuleBody(
  rule: NotificationRule,
  initialRecipients: RecipientDraft[],
  values: RuleFormValues,
): UpdateNotificationRuleInput {
  const body: UpdateNotificationRuleInput = {};

  if (values.isEnabled !== rule.isEnabled) body.isEnabled = values.isEnabled;

  if (rule.upcoming) {
    const next = values.upcomingEnabled
      ? {
          enabled: true,
          daysBefore: Number(values.daysBefore),
          intervalDays: Number(values.upcomingInterval),
          maxCount: Number(values.upcomingMaxCount),
        }
      : { ...rule.upcoming, enabled: false };
    const changed =
      next.enabled !== rule.upcoming.enabled ||
      next.daysBefore !== rule.upcoming.daysBefore ||
      next.intervalDays !== rule.upcoming.intervalDays ||
      next.maxCount !== rule.upcoming.maxCount;
    if (changed) body.upcoming = next.enabled ? next : { enabled: false };
  }

  if (rule.overdue) {
    const next = values.overdueEnabled
      ? {
          enabled: true,
          intervalDays: Number(values.overdueInterval),
          maxCount: Number(values.overdueMaxCount),
        }
      : { ...rule.overdue, enabled: false };
    const changed =
      next.enabled !== rule.overdue.enabled ||
      next.intervalDays !== rule.overdue.intervalDays ||
      next.maxCount !== rule.overdue.maxCount;
    if (changed) body.overdue = next.enabled ? next : { enabled: false };
  }

  if (recipientsSignature(values.recipients) !== recipientsSignature(initialRecipients)) {
    body.recipients = toRecipientInputs(values.recipients);
  }

  return body;
}

// ─── Tóm tắt trên danh sách ───────────────────────────────────────────────────

export function describeSchedule(rule: NotificationRule): string[] {
  if (rule.kind === "event") return ["Gửi ngay khi có thao tác (người thao tác không nhận)"];
  const lines: string[] = [];
  const { upcoming, overdue } = rule;
  if (upcoming) {
    lines.push(
      upcoming.enabled
        ? `Trước hạn: từ ${upcoming.daysBefore} ngày, mỗi ${upcoming.intervalDays} ngày, ${upcoming.maxCount} lần`
        : "Trước hạn: tắt",
    );
  }
  if (overdue) {
    const until = overdue.maxCount === 0 ? "đến khi xử lý xong" : `${overdue.maxCount} lần`;
    lines.push(overdue.enabled ? `Quá hạn: mỗi ${overdue.intervalDays} ngày, ${until}` : "Quá hạn: tắt");
  }
  return lines;
}

export function describeRecipients(rule: NotificationRule): string {
  if (rule.recipients.length === 0) return "Chưa chọn vai trò nhận";
  return rule.recipients
    .map((r) => `${getRoleLabel(r.roleName)} (${r.allUsers ? "tất cả" : `${r.users.length} người`})`)
    .join(", ");
}
