import axiosInstance from "@/api/axios";
import type { UpdateRolePermissionsInput } from "@/types/role.types";

export const getRoles = () =>
  axiosInstance.get("/roles").then((r) => r.data);

export const getRoleDetail = (id: string) =>
  axiosInstance.get(`/roles/${id}`).then((r) => r.data);

// Danh mục field vai trò ẩn được (quyền roles.manage) — `data: HideableField[]`
export const getHideableFields = () =>
  axiosInstance.get("/roles/hideable-fields").then((r) => r.data);

export const updateRolePermissions = (id: string, body: UpdateRolePermissionsInput) =>
  axiosInstance.put(`/roles/${id}/permissions`, body).then((r) => r.data);
