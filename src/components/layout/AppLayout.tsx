import { useEffect, useState } from "react";
import { Outlet, useNavigate } from "react-router-dom";
import Sidebar from "@/components/layout/Sidebar";
import Topbar from "@/components/layout/Topbar";
import { useAuthStore } from "@/stores/authStore";
import { getMe } from "@/api/auth.api";
import { buildLoginUrl } from "@/utils/loginRedirect";
import { syncCurrentUser } from "@/api/axios";

// Rời tab lâu hơn mốc này thì quay lại sẽ gọi lại /auth/me (cập nhật field bị ẩn)
const REFRESH_USER_AFTER_HIDDEN_MS = 5 * 60 * 1000;

export default function AppLayout() {
  const navigate = useNavigate();
  const { user, setUser } = useAuthStore();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [restoring, setRestoring] = useState(!user);

  // Chỉ khôi phục phiên MỘT LẦN lúc mở trang. Không chạy lại khi `user` bị xóa do đăng xuất: lúc đó cookie refresh đã bị
  // BE xóa, gọi /auth/me sẽ 401 → axios đưa về login bằng window.location (tải lại cả trang → màn hình giật 1 nhịp)
  useEffect(() => {
    if (!restoring) return;
    if (user) {
      setRestoring(false);
      return;
    }

    const fetchMe = async () => {
      try {
        const res = await getMe();
        if (res.success) {
          setUser(res.data);
        } else {
          navigate(buildLoginUrl(), { replace: true });
        }
      } catch {
        navigate(buildLoginUrl(), { replace: true });
      } finally {
        setRestoring(false);
      }
    };

    fetchMe();
  }, [restoring, user, setUser, navigate]);

  // Field ẩn theo vai trò có hiệu lực ngay khi admin lưu vai trò (docs-10122026-hidden-fields-remap) → quay lại tab sau
  // một lúc thì gọi lại /auth/me. Danh sách đổi thì main.tsx tự tải lại dữ liệu đang mở
  useEffect(() => {
    let hiddenAt: number | null = null;
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt != null && Date.now() - hiddenAt >= REFRESH_USER_AFTER_HIDDEN_MS) syncCurrentUser();
      hiddenAt = null;
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);

  // Đã đăng xuất (user bị xóa) nhưng route chưa kịp chuyển sang /login → không vẽ layout với user rỗng
  if (restoring || !user) return null;

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar
        collapsed={collapsed}
        onToggle={() => setCollapsed((v) => !v)}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
      />
      <div className="flex flex-1 flex-col overflow-hidden">
        <Topbar onMobileMenuOpen={() => setMobileOpen(true)} />
        <main className="flex-1 overflow-y-auto bg-[#F7F8FA] p-[var(--sp-page)]">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
