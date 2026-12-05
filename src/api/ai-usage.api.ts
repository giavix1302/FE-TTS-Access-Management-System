import axiosInstance from "@/api/axios";
import type { AiUsageParams, AiUsageReport } from "@/types/aiUsage.types";

// Quyền ai_usage.view. Param camelCase (from/to/model/userId); `data` là object, không phải mảng
export const getAiUsage = (params: AiUsageParams): Promise<AiUsageReport> =>
  axiosInstance.get("/ai-usage", { params }).then((r) => r.data.data);
