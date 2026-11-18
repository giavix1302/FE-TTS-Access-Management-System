// navigator.clipboard chỉ chạy trên HTTPS hoặc localhost — `vite --host` qua IP LAN sẽ không có / bị từ chối.
// Trả false để nơi gọi tự fallback (chọn sẵn text + nhắc Ctrl+C)
export async function copyText(text: string): Promise<boolean> {
  if (!window.isSecureContext || !navigator.clipboard?.writeText) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
