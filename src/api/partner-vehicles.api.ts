import axiosInstance from "@/api/axios";
import type { ApiResponse } from "@/types/common.types";
import type { CreatePartnerVehicleInput, PartnerVehicle } from "@/types/contract.types";
import type { PageMeta } from "@/types/vehicle.types";

// Xe của công ty đối tác (docs-29122026-framework-contract §5). `contractId` luôn là HĐ nguyên tắc với đối tác; danh sách thuộc về
// ĐỐI TÁC nên mọi HĐ nguyên tắc của cùng đối tác thấy cùng danh sách. HĐ thuê gọi vào đây → 400 CONTRACT_NOT_FRAMEWORK

export interface PartnerVehicleListParams {
  /** Số chế tạo, mã hiệu, tên đối tác */
  search?: string;
  partner_id?: string;
  /** true = chỉ xe đang rảnh. Bỏ key nếu không lọc */
  assignable?: true;
  page?: number;
  page_size?: number;
}

/** Xe của mọi đối tác — dùng cho ô chọn xe khi gán */
export const getPartnerVehicles = (
  params?: PartnerVehicleListParams,
): Promise<ApiResponse<PartnerVehicle[]> & { meta: PageMeta }> =>
  axiosInstance.get("/partner-vehicles", { params }).then((r) => r.data);

export const getContractPartnerVehicles = (contractId: string): Promise<ApiResponse<PartnerVehicle[]>> =>
  axiosInstance.get(`/contracts/${contractId}/partner-vehicles`).then((r) => r.data);

export const createPartnerVehicle = (
  contractId: string,
  body: CreatePartnerVehicleInput,
): Promise<ApiResponse<PartnerVehicle>> =>
  axiosInstance.post(`/contracts/${contractId}/partner-vehicles`, body).then((r) => r.data);

export const updatePartnerVehicle = (
  contractId: string,
  pvId: string,
  body: Partial<CreatePartnerVehicleInput>,
): Promise<ApiResponse<PartnerVehicle>> =>
  axiosInstance.put(`/contracts/${contractId}/partner-vehicles/${pvId}`, body).then((r) => r.data);

export const deletePartnerVehicle = (contractId: string, pvId: string): Promise<void> =>
  axiosInstance.delete(`/contracts/${contractId}/partner-vehicles/${pvId}`).then(() => undefined);
