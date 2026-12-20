export interface Permission {
  id: string;
  module: string;
  action: string;
  description: string;
  /** true = quyền có thể giới hạn theo số ngày gần nhất (docs-05122026 §2) */
  dataScoped?: boolean;
}

/** Quyền trong chi tiết vai trò — `scopeDays` thiếu key = Tất cả */
export interface RolePermission extends Permission {
  scopeDays?: number;
}

export interface Role {
  id: string;
  name: string;
  description: string;
  permissions: string[];
}

export interface RoleDetail {
  id: string;
  name: string;
  description: string;
  permissions: RolePermission[];
  /** Key field vai trò đang ẩn, theo thứ tự danh mục (docs-10122026-hidden-fields-remap). Thiếu = BE chưa hỗ trợ */
  hiddenFields?: string[];
}

/** Một mục của `GET /roles/hideable-fields` — BE trả đúng thứ tự nên hiển thị (10/12: không còn `requiredBy`) */
export interface HideableField {
  key: string;
  entity: string;
  label: string;
}

export interface RoleDataScope {
  permissionId: string;
  /** null = Tất cả */
  scopeDays: number | null;
}

export interface UpdateRolePermissionsInput {
  permissionIds: string[];
  /** Toàn bộ giới hạn của vai trò: quyền không có trong mảng = Tất cả. Không gửi = giữ giới hạn cũ */
  dataScopes?: RoleDataScope[];
  /** TOÀN BỘ field vai trò ẩn. Không gửi = giữ nguyên, `[]` = bỏ ẩn hết */
  hiddenFields?: string[];
}
