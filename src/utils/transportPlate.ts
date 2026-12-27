// Biển số xe vận chuyển (xe tải / đầu kéo chở xe nâng) khi xe đi làm / về bãi.
// Cùng luật với `TransportPlate.cs` của BE: bỏ khoảng trắng, "-" và ".", in hoa, rồi so mẫu
// 2 số mã tỉnh + 1–2 chữ seri + 4–5 số (60C8199, 60C81996, 51LD12345). Đổi luật thì sửa cùng lúc với BE.

const TRANSPORT_PLATE_PATTERN = /^\d{2}[A-Z]{1,2}\d{4,5}$/;

// Trùng nguyên văn câu lỗi BE
export const TRANSPORT_PLATE_MESSAGE =
  "Biển số xe vận chuyển không hợp lệ (dạng 60C81996, 60C8199 hoặc 51LD12345)";

/** "60c-819.96" → "60C81996"; rỗng → "" */
export const normalizeTransportPlate = (value: string): string =>
  value.replace(/[\s.-]/g, "").toUpperCase();

/** Ô trống là hợp lệ (field tùy chọn) */
export const isValidTransportPlate = (value: string): boolean => {
  const plate = normalizeTransportPlate(value);
  return plate === "" || TRANSPORT_PLATE_PATTERN.test(plate);
};

/** Hiển thị biển số BE đã lưu liền: "60C81996" → "60C-819.96", "60C8199" → "60C-8199". Không khớp mẫu → giữ nguyên */
export const formatTransportPlate = (plate: string): string => {
  const match = /^(\d{2}[A-Z]{1,2})(\d{4,5})$/.exec(plate);
  if (!match) return plate;
  const [, prefix, digits] = match;
  return digits.length === 5 ? `${prefix}-${digits.slice(0, 3)}.${digits.slice(3)}` : `${prefix}-${digits}`;
};
