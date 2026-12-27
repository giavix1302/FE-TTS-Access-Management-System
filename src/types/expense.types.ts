import type { ContractDocument } from "@/types/contract.types";
import type { PageMeta } from "@/types/vehicle.types";

// Module Chi phí — spec awpms/docs/docs-fe/docs-27122026-expenses.md

export interface ExpenseCategory {
  id: string;
  name: string;
  description?: string | null;
  /** Nhạy cảm: chỉ người có `expenses.view_sensitive` và người khai mới thấy các khoản thuộc loại này */
  isSensitive: boolean;
}

export interface CreateExpenseCategoryInput {
  name: string;
  description?: string;
  isSensitive?: boolean;
}

/** PUT sửa từng phần: bỏ key = giữ nguyên, `description: ""` = xóa mô tả */
export type UpdateExpenseCategoryInput = Partial<CreateExpenseCategoryInput>;

/** Loại gắn trên khoản chi. `isDeleted` = loại đã bị xóa sau khi khai (khoản cũ vẫn giữ, khoản mới không chọn được) */
export interface ExpenseCategoryBrief {
  id: string;
  name: string;
  isSensitive: boolean;
  isDeleted: boolean;
}

interface ExpenseBase {
  id: string;
  category: ExpenseCategoryBrief;
  name: string;
  amount: number;
  /** yyyy-MM-dd */
  expenseDate: string;
  note?: string | null;
  createdAt: string;
  createdBy?: { id: string; fullName: string } | null;
}

export interface ExpenseListItem extends ExpenseBase {
  imageCount: number;
  invoiceFileCount: number;
  contractFileCount: number;
}

/** `sasUrl` là link tạm (~1 giờ) */
export type ExpenseFile = ContractDocument;

export interface ExpenseDetail extends ExpenseBase {
  images: ExpenseFile[];
  invoiceFiles: ExpenseFile[];
  contractFiles: ExpenseFile[];
  updatedAt: string;
}

export interface GetExpensesParams {
  /** Tên, ghi chú */
  search?: string;
  category_id?: string;
  created_by?: string;
  /** Theo ngày chi, tính cả hai đầu */
  from_date?: string;
  to_date?: string;
  page?: number;
  page_size?: number;
}

export interface ExpenseListResponse {
  success: boolean;
  data: ExpenseListItem[];
  meta: PageMeta;
}

export type ExpenseDocType = "expense_image" | "expense_invoice" | "expense_contract";

/** Tên danh sách file trong body POST / PUT — cũng là tên field BE trả trong lỗi (`imageIds[0]`) */
export type ExpenseFileField = "imageIds" | "invoiceFileIds" | "contractFileIds";

export interface CreateExpenseInput {
  categoryId: string;
  name: string;
  amount: number;
  expenseDate: string;
  note?: string;
  imageIds?: string[];
  invoiceFileIds?: string[];
  contractFileIds?: string[];
}

/**
 * PUT sửa từng phần: bỏ key = giữ nguyên, `note: ""` = xóa ghi chú.
 * Danh sách file gửi = thay CẢ danh sách của loại đó; file bị bỏ ra sẽ bị BE xóa hẳn
 */
export type UpdateExpenseInput = Partial<CreateExpenseInput>;
