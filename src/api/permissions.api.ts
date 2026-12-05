import axiosInstance from "@/api/axios";

export const getPermissions = () =>
  axiosInstance.get("/permissions").then((r) => r.data);
