import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Download, FileText, Loader2, RefreshCw } from "lucide-react";
import { getVehicleDocumentBundle } from "@/api/vehicles.api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getApiError, getApiErrorMessage } from "@/utils/apiError";
import { getDocumentBundleNotices } from "@/utils/documentBundle";
import { saveBlob } from "@/utils/documentFile";
import { QUERY_KEYS } from "@/utils/queryKeys";

// PDF trong iframe từ blob. Blob URL tạo/thu hồi theo vòng đời của chính iframe
function PdfFrame({ blob, title }: { blob: Blob; title: string }) {
  const attach = useCallback(
    (frame: HTMLIFrameElement | null) => {
      if (!frame) return;
      const url = URL.createObjectURL(blob);
      frame.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [blob]
  );
  return <iframe ref={attach} title={title} className="h-full w-full border-0" />;
}

/** Xem + tải file PDF gộp giấy tờ xe. Chỉ mount khi mở: 1 lần gọi API dùng cho cả xem và tải */
export function VehicleDocumentBundleDialog({
  vehicleId,
  serialNumber,
  onClose,
}: {
  vehicleId: string;
  serialNumber: string;
  onClose: () => void;
}) {
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: QUERY_KEYS.vehicles.documentBundle(vehicleId),
    queryFn: ({ signal }) => getVehicleDocumentBundle(vehicleId, signal),
    // BE ghép lại mỗi lần gọi → không giữ cache sau khi đóng
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
    meta: { silentError: true },
  });

  const fileName = data?.fileName ?? `Hồ sơ xe ${serialNumber}.pdf`;
  const notices = data ? getDocumentBundleNotices(data.status) : [];
  const errorCode = error ? getApiError(error).code : undefined;
  const errorMessage =
    errorCode === "VEHICLE_NOT_FOUND"
      ? "Không tìm thấy xe"
      : getApiErrorMessage(error, "Không tổng hợp được giấy tờ xe");
  // Trình duyệt không xem được PDF trong trang (thường là Chrome trên Android) → chỉ còn tải về
  const canEmbedPdf = navigator.pdfViewerEnabled !== false;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex h-[90dvh] flex-col gap-0 p-0 sm:max-w-4xl">
        <DialogHeader className="shrink-0 border-b border-border py-3 pl-4 pr-12">
          <DialogTitle className="truncate text-[length:var(--fs-base)] font-medium text-text-primary">
            {data ? fileName : "Tổng hợp giấy tờ xe"}
          </DialogTitle>
        </DialogHeader>

        {notices.length > 0 && (
          <div className="flex shrink-0 gap-2 border-b border-border bg-[#FFF8E1] px-4 py-2 text-[length:var(--fs-sm)] text-text-primary">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E67E22]" />
            <ul>
              {notices.map((notice) => (
                <li key={notice}>{notice}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="min-h-0 flex-1">
          {isFetching ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-text-secondary">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-[length:var(--fs-sm)]">Đang tổng hợp giấy tờ, có thể mất vài giây…</p>
            </div>
          ) : error ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-text-secondary">
              <AlertTriangle className="h-12 w-12 text-[#E67E22]" />
              <p className="text-[length:var(--fs-sm)]">{errorMessage}</p>
              {errorCode !== "VEHICLE_NOT_FOUND" && (
                <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => void refetch()}>
                  <RefreshCw className="h-4 w-4" /> Thử lại
                </Button>
              )}
            </div>
          ) : data && canEmbedPdf ? (
            <PdfFrame blob={data.blob} title={fileName} />
          ) : data ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-text-secondary">
              <FileText className="h-12 w-12" />
              <p className="text-[length:var(--fs-sm)]">
                Trình duyệt này không xem trực tiếp được PDF. Tải file về để xem.
              </p>
            </div>
          ) : null}
        </div>

        {data && !isFetching && (
          <div className="flex shrink-0 justify-end border-t border-border px-4 py-3">
            <Button size="sm" className="cursor-pointer" onClick={() => saveBlob(data.blob, fileName)}>
              <Download className="h-4 w-4" /> Tải về
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
