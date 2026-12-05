// Mã số thuế — cùng luật với BE (`TaxCodeFormat` ở Awpms.Application/Common), áp dụng cho
// GET /tax-payers/{taxCode}, POST / PUT khách hàng doanh nghiệp:
//  - Công ty: 10 chữ số (0303217354)
//  - Chi nhánh: 10 chữ số + "-" + 3 chữ số (0303217354-004). GIỮ NGUYÊN dấu "-" khi gửi, BE lưu và trả đúng dạng này.
//  - 13 chữ số viết liền (0303217354004) bị BE từ chối (400 VALIDATION_ERROR, field taxCode).

export const TAX_CODE_PATTERN = /^\d{10}(-\d{3})?$/;

/** Trùng nguyên văn câu lỗi của BE */
export const TAX_CODE_MESSAGE =
  "Mã số thuế phải gồm 10 chữ số, mã chi nhánh viết dạng 10 chữ số-3 chữ số (vd. 0303217354-004)";

/** Chỉ bỏ khoảng trắng hai đầu — KHÔNG bỏ dấu "-" (BE cần dấu "-" của mã chi nhánh) */
export const normalizeTaxCode = (value: string) => value.trim();

export const isValidTaxCode = (value: string) => TAX_CODE_PATTERN.test(normalizeTaxCode(value));
