// Danh mục dịch vụ — không còn trạng thái Đang dùng / Đã ẩn (BE bỏ `isActive`, activate, deactivate).
// Dịch vụ chỉ có hai khả năng: còn, hoặc đã xóa mềm (không khôi phục được). Không có giá / mã / nhóm.
import type { PageMeta } from "@/types/vehicle.types";

export interface ServiceCatalogItem {
  id: string
  name: string
  /** BE bỏ key khi rỗng → thiếu = không có mô tả. Tối đa 500 ký tự */
  description?: string
  /** Danh sách đơn vị được phép; phần tử đầu là mặc định. */
  units: string[]
  /** Dòng HĐ thuộc dịch vụ này có gán xe được không (dịch vụ thuê xe = true). Đổi cờ có hiệu lực ngay cho mọi HĐ */
  allowVehicle: boolean
  /** Dòng thuộc dịch vụ này có nhập thời gian (`duration`) không. false → ẩn ô Thời gian, gửi duration bị 400 */
  allowDuration: boolean
}

/** GET /service-catalog — không truyền page/page_size thì trả toàn bộ (vẫn có meta) */
export interface ServiceCatalogParams {
  /** Khớp tên, không phân biệt hoa/thường và dấu ("dieu hoa" khớp "Điều hòa") */
  search?: string
  allow_vehicle?: boolean
  page?: number
  page_size?: number
}

export interface ServiceCatalogListResponse {
  success: boolean
  data: ServiceCatalogItem[]
  meta: PageMeta
}

export interface CreateServiceInput {
  name: string
  units: string[]
  /** Không gửi = false */
  allowVehicle?: boolean
  /** Không gửi = false */
  allowDuration?: boolean
  /** Tùy chọn, ≤ 500 */
  description?: string
}

// Bỏ key / null = giữ nguyên (gồm cả allowVehicle, description). Chuỗi rỗng ở name/units bị 400.
// description: "" = xóa mô tả
export interface UpdateServiceInput {
  name?: string
  /** Gửi là thay toàn bộ danh sách; bỏ key = giữ nguyên. */
  units?: string[]
  allowVehicle?: boolean
  allowDuration?: boolean
  description?: string
}
