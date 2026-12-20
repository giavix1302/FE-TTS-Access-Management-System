import axiosInstance from "@/api/axios";
import type { ApiResponse } from "@/types/common.types";
import type {
  CreateServiceInput,
  ServiceCatalogItem,
  ServiceCatalogListResponse,
  ServiceCatalogParams,
  UpdateServiceInput,
} from "@/types/serviceCatalog.types";

// Màn Danh mục: truyền search / allow_vehicle / page / page_size (BE lọc + phân trang).
// Ô chọn dịch vụ (dòng HĐ, báo giá): không truyền page → BE trả toàn bộ dịch vụ còn lại, đã sắp theo tên
export const getServiceCatalog = (params?: ServiceCatalogParams): Promise<ServiceCatalogListResponse> =>
  axiosInstance.get("/service-catalog", { params }).then((r) => r.data);

export const getServiceCatalogById = (id: string): Promise<ApiResponse<ServiceCatalogItem>> =>
  axiosInstance.get(`/service-catalog/${id}`).then((r) => r.data);

// 201 — data là cả object vừa tạo
export const createServiceCatalog = (body: CreateServiceInput): Promise<ApiResponse<ServiceCatalogItem>> =>
  axiosInstance.post("/service-catalog", body).then((r) => r.data);

// 200 — data là object sau khi sửa
export const updateServiceCatalog = (
  id: string,
  body: UpdateServiceInput,
): Promise<ApiResponse<ServiceCatalogItem>> =>
  axiosInstance.put(`/service-catalog/${id}`, body).then((r) => r.data);

// Xóa mềm, không khôi phục: 204 No Content. Quyền service_catalog.delete.
// Không tồn tại / đã xóa → 404 SERVICE_NOT_FOUND
export const deleteServiceCatalog = (id: string): Promise<void> =>
  axiosInstance.delete(`/service-catalog/${id}`).then(() => undefined);
