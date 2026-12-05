import { useCallback, useSyncExternalStore } from "react"

/**
 * Theo dõi media query. Dùng `useSyncExternalStore` (không setState trong effect): giá trị đúng ngay lần render
 * đầu, tự cập nhật khi đổi kích thước màn hình. Server / môi trường không có `window` → false.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query)
      mql.addEventListener("change", onChange)
      return () => mql.removeEventListener("change", onChange)
    },
    [query],
  )

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  )
}
