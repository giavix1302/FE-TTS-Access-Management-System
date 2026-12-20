export interface LoginRequest {
  /** SĐT hoặc email */
  identifier: string;
  password: string;
  /** true = refresh token 90 ngày */
  rememberMe?: boolean;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    fullName: string;
    phone: string;
    email?: string;
    avatarUrl?: string;
    roles: string[];
    permissions: string[];
    /** Số ngày của từng quyền bị giới hạn. Quyền không có key = không giới hạn */
    dataScopes?: Record<string, number>;
    /** Key field bị ẩn với người dùng (docs-10122026-hidden-fields-remap) */
    hiddenFields?: string[];
  };
}
