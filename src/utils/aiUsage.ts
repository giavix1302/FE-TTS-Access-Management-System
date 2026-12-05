import { todayInVietnam } from "@/utils/format";

// Ngày thuần yyyy-MM-dd tính qua UTC để không lệch theo múi giờ máy người dùng
const toUtc = (iso: string): number => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};

const fromUtc = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

const DAY_MS = 24 * 60 * 60 * 1000;

/** Cộng/trừ ngày: shiftDay("2026-11-30", -6) → "2026-11-24" */
export const shiftDay = (iso: string, days: number): string => fromUtc(toUtc(iso) + days * DAY_MS);

/** Số ngày của khoảng, tính cả 2 đầu (BE cũng tính vậy): 01 → 01 = 1 */
export const countDaysInclusive = (from: string, to: string): number =>
  Math.round((toUtc(to) - toUtc(from)) / DAY_MS) + 1;

export interface AiUsageRangePreset {
  key: string;
  label: string;
  range: () => { from: string; to: string };
}

const firstOfMonth = (iso: string): string => `${iso.slice(0, 8)}01`;

export const AI_USAGE_PRESETS: AiUsageRangePreset[] = [
  {
    key: "7d",
    label: "7 ngày qua",
    range: () => {
      const to = todayInVietnam();
      return { from: shiftDay(to, -6), to };
    },
  },
  {
    key: "30d",
    label: "30 ngày qua",
    range: () => {
      const to = todayInVietnam();
      return { from: shiftDay(to, -29), to };
    },
  },
  {
    key: "this-month",
    label: "Tháng này",
    range: () => {
      const to = todayInVietnam();
      return { from: firstOfMonth(to), to };
    },
  },
  {
    key: "last-month",
    label: "Tháng trước",
    range: () => {
      const lastOfPrev = shiftDay(firstOfMonth(todayInVietnam()), -1);
      return { from: firstOfMonth(lastOfPrev), to: lastOfPrev };
    },
  },
];

/** 1234 → "1,2K", 5600000 → "5,6M" — cho trục biểu đồ (Intl compact của vi-VN ra "1,2 N", khó đọc) */
export const formatCompactNumber = (value: number): string => {
  const trim = (n: number) => String(Number(n.toFixed(1))).replace(".", ",");
  if (value >= 1_000_000_000) return `${trim(value / 1_000_000_000)}B`;
  if (value >= 1_000_000) return `${trim(value / 1_000_000)}M`;
  if (value >= 1_000) return `${trim(value / 1_000)}K`;
  return String(value);
};
