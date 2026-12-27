import { DEFAULT_ACCEPTED_FILE_TYPES } from "@/utils/fileValidation";
import type { ExpenseDocType, ExpenseFileField } from "@/types/expense.types";

/** Giới hạn của BE (ExpenseRules / ExpenseFiles) */
export const EXPENSE_NAME_MAX = 200;
export const EXPENSE_NOTE_MAX = 1000;
export const EXPENSE_CATEGORY_DESCRIPTION_MAX = 500;
export const EXPENSE_MAX_FILES = 5;

export const EXPENSE_FILE_FIELDS: ExpenseFileField[] = ["imageIds", "invoiceFileIds", "contractFileIds"];

export const EXPENSE_FILE_CONFIG: Record<
  ExpenseFileField,
  { docType: ExpenseDocType; label: string; accept: string; acceptedTypes: Record<string, string> }
> = {
  imageIds: {
    docType: "expense_image",
    label: "Hình ảnh",
    accept: "image/jpeg,image/png",
    acceptedTypes: { "image/jpeg": "JPEG", "image/png": "PNG" },
  },
  invoiceFileIds: {
    docType: "expense_invoice",
    label: "Hóa đơn",
    accept: ".pdf,.docx,.xlsx,image/jpeg,image/png",
    acceptedTypes: DEFAULT_ACCEPTED_FILE_TYPES,
  },
  contractFileIds: {
    docType: "expense_contract",
    label: "Hợp đồng",
    accept: ".pdf,.docx,.xlsx,image/jpeg,image/png",
    acceptedTypes: DEFAULT_ACCEPTED_FILE_TYPES,
  },
};
