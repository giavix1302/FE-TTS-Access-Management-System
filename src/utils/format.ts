// Format tiền VNĐ: 50000000 → "50.000.000 ₫"
export const formatCurrency = (value: number): string => {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
  }).format(value);
};

// Như formatCurrency nhưng thiếu số (BE bỏ key khi field bị ẩn theo vai trò / chưa có) → "—", không hiện "0 ₫"
export const formatMoney = (value?: number | null): string => (value == null ? "—" : formatCurrency(value));

// Tiền rút gọn cho biểu đồ (không kèm ₫): 1250000000 → "1,25 tỷ", 45000000 → "45 tr"
export const formatCompactMoney = (value: number): string => {
  const short = (n: number, digits = 1) =>
    new Intl.NumberFormat("vi-VN", { maximumFractionDigits: digits }).format(n);
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${short(value / 1_000_000_000, 2)} tỷ`;
  if (abs >= 1_000_000) return `${short(value / 1_000_000)} tr`;
  return short(value);
};

// Số nguyên có dấu chấm hàng nghìn: 6200 → "6.200" (token, số lượt…)
export const formatNumber = (value: number): string =>
  new Intl.NumberFormat("vi-VN").format(value);

// Đảm bảo parse đúng UTC — BE trả ISO không có Z suffix
const parseUtc = (date: string): Date => {
  const s = date.endsWith("Z") || date.includes("+") ? date : date + "Z";
  return new Date(s);
};

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

// Format ngày: "2026-01-05" → "05/01/2026" (giờ VN UTC+7)
// Chuỗi DateOnly (yyyy-MM-dd) không có giờ → format thẳng, không đổi múi giờ
export const formatDate = (date: string | null | undefined): string => {
  if (!date) return "—";
  const m = DATE_ONLY.exec(date);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return parseUtc(date).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
};

// Ngày cấp CCCD có thể lưu sẵn dạng dd/MM/yyyy (nhập tay ở form KH) → giữ nguyên; dạng ISO thì format.
// Không có → undefined (để InfoField hiện "—")
export const formatIssueDate = (value?: string): string | undefined =>
  /^\d{2}\/\d{2}\/\d{4}$/.test(value ?? "") ? value : value ? formatDate(value) : undefined;

// Ngày thuần BE trả dạng "2026-10-20T00:00:00" (có thể kèm Z) → cắt 10 ký tự đầu, KHÔNG qua Date
// (tránh lệch 1 ngày theo múi giờ). Dùng trước formatDate() và khi gửi lại lên BE (cần yyyy-MM-dd)
export const toDateOnly = (value: string | null | undefined): string | undefined =>
  value ? value.slice(0, 10) : undefined;

// Hôm nay theo giờ VN, dạng yyyy-MM-dd — BE so ngày theo giờ VN, không theo múi giờ máy người dùng
export const todayInVietnam = (): string =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });

// Format datetime: ISO → "05/01/2026 08:00" (giờ VN UTC+7)
export const formatDateTime = (date: string | null | undefined): string => {
  if (!date) return "—";
  return parseUtc(date).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
};

// Tính số ngày còn lại đến hạn
export const daysUntil = (date: string): number => {
  const diff = new Date(date).getTime() - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
};

// Xác định trạng thái hết hạn
/**
 * id (uuid) rút gọn để HIỂN THỊ khi không có số/tên: 8 ký tự cuối (phần ngẫu nhiên của UUIDv7 — đầu chuỗi là
 * timestamp nên bản ghi tạo gần nhau trùng đầu). Chỉ để nhìn, KHÔNG dùng để so sánh / gửi BE.
 * entityId của bảng nối dạng "<uuid>:<uuid>" → rút gọn từng phần.
 */
export const shortId = (id: string | null | undefined): string =>
  id ? id.split(":").map((part) => (part.length > 8 ? part.slice(-8) : part)).join(":") : "";

export const getExpiryStatus = (date: string): "valid" | "expiring" | "expired" => {
  const days = daysUntil(date);
  if (days < 0) return "expired";
  if (days <= 30) return "expiring";
  return "valid";
};
