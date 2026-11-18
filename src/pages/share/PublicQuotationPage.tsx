import type { ReactNode } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Clock, Download, FileText, Link2Off, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getPublicQuotation, getPublicQuotationFileUrl } from "@/api/quotations.api";
import { getApiErrorStatus } from "@/utils/apiError";
import { formatDate, formatDateTime } from "@/utils/format";
import { QUERY_KEYS } from "@/utils/queryKeys";

// Trang khách mở từ link chia sẻ (thường qua Zalo) — không đăng nhập, nằm ngoài AppLayout / ProtectedRoute.
// Gọi API bằng axios riêng (không interceptor refresh, không cookie) — xem quotations.api.ts

function formatFileSize(kb: number) {
  return kb < 1024 ? `${Math.max(1, Math.round(kb))} KB` : `${(kb / 1024).toFixed(1)} MB`;
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center bg-bg-page px-4 py-8 sm:justify-center">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-2">
          <img src="/LOGOTTS.png" alt="TTS" className="h-12 w-auto object-contain" />
        </div>
        {children}
      </div>
    </div>
  );
}

export default function PublicQuotationPage() {
  const { token = "" } = useParams<{ token: string }>();

  const { data, isLoading, isError, error, isFetching, refetch } = useQuery({
    queryKey: QUERY_KEYS.publicQuotation(token),
    queryFn: () => getPublicQuotation(token),
    enabled: !!token,
    // 404 = link chết, không cần thử lại; lỗi tự hiện trong trang (không toast)
    retry: (count, err) => getApiErrorStatus(err) !== 404 && getApiErrorStatus(err) !== 429 && count < 1,
    meta: { silentError: true },
  });

  if (isLoading) {
    return (
      <Shell>
        <div className="flex items-center justify-center gap-2 rounded-2xl bg-bg-card p-10 text-text-secondary shadow-card">
          <Loader2 className="h-5 w-5 animate-spin" />
          Đang tải...
        </div>
      </Shell>
    );
  }

  if (!token || isError || !data) {
    const invalid = !token || getApiErrorStatus(error) === 404;
    return (
      <Shell>
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-bg-card p-8 text-center shadow-card">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-bg-page">
            <Link2Off className="h-7 w-7 text-text-secondary" />
          </div>
          <p className="text-[length:var(--fs-base)] font-medium text-text-primary">
            {invalid ? "Link không tồn tại hoặc đã hết hạn" : "Không tải được bảng báo giá"}
          </p>
          <p className="text-[length:var(--fs-sm)] text-text-secondary">
            {invalid
              ? "Vui lòng liên hệ TTS để nhận link mới."
              : "Kết nối đang gặp sự cố, vui lòng thử lại sau ít phút."}
          </p>
          {!invalid && (
            <Button variant="outline" className="cursor-pointer" disabled={isFetching} onClick={() => refetch()}>
              <RefreshCw className={`mr-1 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
              Thử lại
            </Button>
          )}
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <div className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
        <div className="space-y-1 border-b border-border px-5 py-5 text-center">
          <p className="text-[length:var(--fs-sm)] text-text-secondary">{data.companyName}</p>
          <h1 className="text-[length:var(--fs-title)] font-semibold text-text-primary">Bảng báo giá</h1>
          <p className="break-all font-medium text-primary">Số {data.quotationNumber}</p>
        </div>

        <div className="space-y-4 px-5 py-5">
          <div className="space-y-2 text-[length:var(--fs-sm)]">
            <p className="text-text-secondary">
              Kính gửi: <span className="font-medium text-text-primary">{data.customerName}</span>
            </p>
            <p className="flex items-center gap-1.5 text-text-secondary">
              <CalendarDays className="h-4 w-4 shrink-0" />
              Ngày báo giá: <span className="text-text-primary">{formatDate(data.quotationDate)}</span>
            </p>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-border bg-bg-page px-3 py-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-light">
              <FileText className="h-5 w-5 text-primary" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="break-words text-[length:var(--fs-sm)] font-medium text-text-primary">{data.fileName}</p>
              <p className="text-xs text-text-secondary">{formatFileSize(data.fileSizeKb)}</p>
            </div>
          </div>

          <Button asChild className="h-12 w-full cursor-pointer gap-2 text-[length:var(--fs-base)]">
            <a href={getPublicQuotationFileUrl(token)} rel="noreferrer">
              <Download className="h-5 w-5" />
              Tải bảng báo giá
            </a>
          </Button>

          <p className="flex items-center justify-center gap-1.5 text-xs text-text-secondary">
            <Clock className="h-3.5 w-3.5" />
            Link có hiệu lực đến {formatDateTime(data.expiresAt)}
          </p>
        </div>
      </div>
    </Shell>
  );
}
