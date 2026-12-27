export const DRIVE_NAME_MAX = 200;
/** Số mục tối đa mỗi lần di chuyển / xóa / gắn vào hợp đồng */
export const DRIVE_MAX_IDS = 100;
/** BE: tối đa 10 file mỗi request, và cả request không quá 110MB (Program.cs maxRequestBytes) → chừa phần dư */
export const DRIVE_UPLOAD_MAX_FILES = 10;
export const DRIVE_UPLOAD_MAX_BYTES = 100 * 1024 * 1024;
export const DRIVE_ROOT_LABEL = "Kho tài liệu";
