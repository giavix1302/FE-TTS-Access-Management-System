import { z } from "zod";

// Schema bảo hiểm / kiểm định — dùng chung form Thêm (VehicleDetailPage) và form Sửa (VehicleRecordEditDialogs)

export const insuranceSchema = z
  .object({
    insuranceNumber: z.string().trim().max(100, "Tối đa 100 ký tự").optional(),
    provider: z.string().trim().max(200, "Tối đa 200 ký tự").optional(),
    issueDate: z.string().optional(),
    expiryDate: z.string({ error: "Bắt buộc chọn ngày hết hạn" }).min(1, "Bắt buộc chọn ngày hết hạn"),
  })
  .refine((v) => !v.issueDate || v.expiryDate > v.issueDate, {
    path: ["expiryDate"],
    message: "Ngày hết hạn phải sau ngày cấp",
  });
export type InsuranceForm = z.infer<typeof insuranceSchema>;
export interface InsuranceAutofillFields extends Partial<InsuranceForm> {
  documentId: number;
}

export const inspectionSchema = z
  .object({
    inspectionNumber: z.string().trim().max(100, "Tối đa 100 ký tự").optional(),
    inspectionDate: z.string().optional(),
    expiryDate: z.string({ error: "Bắt buộc chọn ngày hết hạn" }).min(1, "Bắt buộc chọn ngày hết hạn"),
    result: z.enum(["passed", "failed"]).optional(),
  })
  .refine((v) => !v.inspectionDate || v.expiryDate > v.inspectionDate, {
    path: ["expiryDate"],
    message: "Ngày hết hạn phải sau ngày kiểm định",
  });
export type InspectionForm = z.infer<typeof inspectionSchema>;
export interface InspectionAutofillFields extends Partial<InspectionForm> {
  documentId: number;
}
