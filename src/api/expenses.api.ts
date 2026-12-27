import axiosInstance from "@/api/axios";
import { withMimeType } from "@/utils/fileValidation";
import type { ApiResponse } from "@/types/common.types";
import type {
  CreateExpenseCategoryInput,
  CreateExpenseInput,
  ExpenseCategory,
  ExpenseDetail,
  ExpenseDocType,
  ExpenseFile,
  ExpenseListResponse,
  GetExpensesParams,
  UpdateExpenseCategoryInput,
  UpdateExpenseInput,
} from "@/types/expense.types";

// Spec awpms/docs/docs-fe/docs-27122026-expenses.md. BE tự lọc theo quyền (khoản mình khai / mọi người / loại nhạy cảm)

// ─── Loại chi phí ─────────────────────────────────────────────────────────────

// Trả cả danh sách, không phân trang, đã sắp theo tên. Chỉ gồm loại người gọi được chọn
export const getExpenseCategories = (search?: string): Promise<ApiResponse<ExpenseCategory[]>> =>
  axiosInstance.get("/expense-categories", { params: { search } }).then((r) => r.data);

export const createExpenseCategory = (body: CreateExpenseCategoryInput): Promise<ApiResponse<ExpenseCategory>> =>
  axiosInstance.post("/expense-categories", body).then((r) => r.data);

export const updateExpenseCategory = (
  id: string,
  body: UpdateExpenseCategoryInput,
): Promise<ApiResponse<ExpenseCategory>> =>
  axiosInstance.put(`/expense-categories/${id}`, body).then((r) => r.data);

// 204 — loại đang được dùng vẫn xóa được, khoản cũ giữ nguyên loại
export const deleteExpenseCategory = (id: string): Promise<void> =>
  axiosInstance.delete(`/expense-categories/${id}`).then(() => undefined);

// ─── Khoản chi ────────────────────────────────────────────────────────────────

export const getExpenses = (params?: GetExpensesParams): Promise<ExpenseListResponse> =>
  axiosInstance.get("/expenses", { params }).then((r) => r.data);

// Không tồn tại / đã xóa / không được xem → 404 EXPENSE_NOT_FOUND
export const getExpenseById = (id: string): Promise<ApiResponse<ExpenseDetail>> =>
  axiosInstance.get(`/expenses/${id}`).then((r) => r.data);

export const createExpense = (body: CreateExpenseInput): Promise<ApiResponse<ExpenseDetail>> =>
  axiosInstance.post("/expenses", body).then((r) => r.data);

export const updateExpense = (id: string, body: UpdateExpenseInput): Promise<ApiResponse<ExpenseDetail>> =>
  axiosInstance.put(`/expenses/${id}`, body).then((r) => r.data);

export const deleteExpense = (id: string): Promise<void> =>
  axiosInstance.delete(`/expenses/${id}`).then(() => undefined);

// 1–5 file cùng một doc_type mỗi lần, tối đa 10 lần/phút → gộp các file chọn cùng lúc vào 1 request.
// File là file tạm: không gắn vào khoản nào thì BE tự xóa sau ~3 giờ. KHÔNG dùng DELETE /documents (403)
export const uploadExpenseFiles = (docType: ExpenseDocType, files: File[]): Promise<ExpenseFile[]> => {
  const form = new FormData();
  form.append("doc_type", docType);
  files.forEach((f) => form.append("files", withMimeType(f)));
  return axiosInstance.post("/expenses/files", form, { timeout: 120000 }).then((r) => r.data.data);
};
