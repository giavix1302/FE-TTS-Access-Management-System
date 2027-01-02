// Giới hạn nhập của BE (docs-29122026-pre-deploy-fixes §4) — sai thì BE trả 400 VALIDATION_ERROR kèm field

/** Dòng dịch vụ của hợp đồng, phụ lục, báo giá */
export const LINE_QUANTITY_MAX = 1_000_000;
/** Đơn giá, và thành tiền của dòng (giá × số lượng × thời gian) */
export const LINE_AMOUNT_MAX = 999_999_999_999;

/** Ngày bắt đầu hợp đồng, phụ lục */
export const START_DATE_MIN = "2000-01-01";
export const START_DATE_MAX = "2100-12-31";

export const DOWNTIME_DAYS_MAX = 9999;

/** Đơn giá, số lượng, thời gian: tối đa 2 số lẻ. Không so `v * 100` với số nguyên: số lớn (trên 100 triệu) bị lệch do làm tròn */
export const hasAtMost2Decimals = (v: number) => Number(v.toFixed(2)) === v;
export const MAX_2_DECIMALS_MESSAGE = "Tối đa 2 chữ số thập phân";
export const LINE_QUANTITY_MAX_MESSAGE = "Số lượng tối đa 1.000.000";
export const UNIT_PRICE_MAX_MESSAGE = "Đơn giá tối đa 999.999.999.999 ₫";
export const LINE_TOTAL_MAX_MESSAGE = "Thành tiền của dòng (giá × số lượng × thời gian) tối đa 999.999.999.999 ₫";
