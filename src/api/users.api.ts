import axiosInstance from "@/api/axios";

export const getUsers = (params?: Record<string, unknown>) =>
  axiosInstance.get("/users", { params }).then((r) => r.data);

export const getUserById = (id: string) =>
  axiosInstance.get(`/users/${id}`).then((r) => r.data);

export const createUser = (body: unknown) =>
  axiosInstance.post("/users", body).then((r) => r.data);

export const updateUser = (id: string, body: unknown) =>
  axiosInstance.put(`/users/${id}`, body).then((r) => r.data);

export const activateUser = (id: string) =>
  axiosInstance.put(`/users/${id}/activate`).then((r) => r.data);

export const deactivateUser = (id: string) =>
  axiosInstance.put(`/users/${id}/deactivate`).then((r) => r.data);

export const resetPassword = (id: string) =>
  axiosInstance.post(`/users/${id}/reset-password`).then((r) => r.data);

export const updateUserRoles = (id: string, roleIds: string[]) =>
  axiosInstance.put(`/users/${id}/roles`, { roleIds }).then((r) => r.data);

export const uploadAvatar = (id: string, file: File) => {
  const fd = new FormData();
  fd.append("file", file);
  return axiosInstance.post(`/users/${id}/avatar`, fd).then((r) => r.data);
};
