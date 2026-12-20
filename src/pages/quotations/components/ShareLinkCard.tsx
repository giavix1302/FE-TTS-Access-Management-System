import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Link2, Loader2, RefreshCw, Unlink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import { AppTooltip } from "@/components/shared/AppTooltip";
import {
  buildQuotationShareUrl,
  createQuotationShareLink,
  revokeQuotationShareLink,
} from "@/api/quotations.api";
import { getServiceErrorMessage } from "@/constants/serviceErrors";
import { getApiError, isConcurrentUpdateError } from "@/utils/apiError";
import { copyText } from "@/utils/clipboard";
import { formatDateTime } from "@/utils/format";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { ApiResponse } from "@/types/common.types";
import type { QuotationDetail, QuotationShareLink } from "@/types/quotation.types";

const EXPIRY_OPTIONS = [1, 3, 7, 14, 30];

interface ShareLinkCardProps {
  quotation: QuotationDetail;
  /** quotations.update — tạo / tạo mới / thu hồi. Không có: chỉ xem + copy link đang hoạt động */
  canUpdate: boolean;
  /** Có quyền nhưng báo giá ngoài phạm vi quotations.update (canUpdate của chi tiết = false) → nút mờ + lý do */
  disabledReason?: string;
}

export function ShareLinkCard({ quotation, canUpdate, disabledReason }: ShareLinkCardProps) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [days, setDays] = useState("7");
  const [confirm, setConfirm] = useState<"renew" | "revoke" | null>(null);

  const shareLink = quotation.shareLink;
  const shareUrl = shareLink ? buildQuotationShareUrl(shareLink.token) : "";
  const detailKey = QUERY_KEYS.quotations.detail(quotation.id);

  // Cập nhật ngay cache chi tiết rồi tải lại cho chắc
  const patchShareLink = (next: QuotationShareLink | undefined) => {
    queryClient.setQueryData<ApiResponse<QuotationDetail>>(detailKey, (old) =>
      old ? { ...old, data: { ...old.data, shareLink: next } } : old,
    );
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quotations.all });
  };

  const handleError = (err: unknown) => {
    toast.error(getServiceErrorMessage(err));
    setConfirm(null);
    const { code } = getApiError(err);
    if (isConcurrentUpdateError(err) || code === "QUOTATION_FILE_NOT_GENERATED" || code === "QUOTATION_NOT_FOUND") {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quotations.all });
    }
  };

  const createMutation = useMutation({
    mutationFn: () => createQuotationShareLink(quotation.id, Number(days)),
    onSuccess: async (link) => {
      patchShareLink(link);
      setConfirm(null);
      const copied = await copyText(buildQuotationShareUrl(link.token));
      toast.success(copied ? "Đã tạo link và sao chép" : "Đã tạo link công khai");
    },
    onError: handleError,
  });

  const revokeMutation = useMutation({
    mutationFn: () => revokeQuotationShareLink(quotation.id),
    onSuccess: () => {
      patchShareLink(undefined);
      setConfirm(null);
      toast.success("Đã thu hồi link công khai");
    },
    onError: handleError,
  });

  async function handleCopy() {
    if (await copyText(shareUrl)) {
      toast.success("Đã sao chép link");
      return;
    }
    // HTTP qua IP LAN (vite --host): không có clipboard API → chọn sẵn để người dùng tự Ctrl+C
    inputRef.current?.focus();
    inputRef.current?.select();
    toast.info("Nhấn Ctrl+C để sao chép");
  }

  const expirySelect = (
    <Select value={days} onValueChange={setDays}>
      <SelectTrigger className="w-full cursor-pointer border-border sm:w-36">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {EXPIRY_OPTIONS.map((d) => (
          <SelectItem key={d} value={String(d)}>
            {d} ngày
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-bg-card">
      <div className="flex items-center gap-2 border-b border-border px-5 py-3">
        <Link2 className="h-4 w-4 text-primary" />
        <h3 className="text-[length:var(--fs-base)] font-semibold text-text-primary">Link công khai</h3>
      </div>

      <div className="space-y-3 p-5">
        {shareLink ? (
          <>
            <div className="flex gap-2">
              <Input
                ref={inputRef}
                readOnly
                value={shareUrl}
                onFocus={(e) => e.target.select()}
                className="min-w-0 flex-1 font-mono text-[length:var(--fs-sm)]"
              />
              <Button
                type="button"
                variant="outline"
                onClick={handleCopy}
                className="shrink-0 cursor-pointer gap-1.5 hover:bg-primary-light hover:text-primary"
              >
                <Copy className="h-4 w-4" />
                Copy
              </Button>
            </div>
            <p className="text-[length:var(--fs-sm)] text-text-secondary">
              Hết hạn: <span className="font-medium text-text-primary">{formatDateTime(shareLink.expiresAt)}</span>
            </p>
            {canUpdate && (
              <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center">
                {expirySelect}
                <AppTooltip content={disabledReason}>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!!disabledReason}
                    onClick={() => setConfirm("renew")}
                    className="cursor-pointer gap-1.5 hover:bg-primary-light hover:text-primary"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Tạo link mới
                  </Button>
                </AppTooltip>
                <AppTooltip content={disabledReason}>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!!disabledReason}
                    onClick={() => setConfirm("revoke")}
                    className="cursor-pointer gap-1.5 text-error hover:bg-error hover:text-white sm:ml-auto"
                  >
                    <Unlink className="h-4 w-4" />
                    Thu hồi
                  </Button>
                </AppTooltip>
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <span className="text-[length:var(--fs-sm)] text-text-secondary">Thời hạn</span>
            {expirySelect}
            <AppTooltip content={disabledReason}>
              <Button
                type="button"
                disabled={createMutation.isPending || !!disabledReason}
                onClick={() => createMutation.mutate()}
                className="cursor-pointer gap-1.5"
              >
                {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
                Tạo link
              </Button>
            </AppTooltip>
          </div>
        )}

        <p className="text-xs text-text-secondary">
          Ai có link đều tải được file tới khi hết hạn. Khi sinh lại file, link tự trỏ sang file mới.
        </p>
      </div>

      <ConfirmModal
        open={confirm === "renew"}
        onOpenChange={(v) => !v && setConfirm(null)}
        title="Tạo link mới?"
        description={`Link cũ sẽ ngừng hoạt động ngay. Link mới có hiệu lực ${days} ngày.`}
        confirmLabel="Tạo link mới"
        loading={createMutation.isPending}
        onConfirm={() => createMutation.mutate()}
      />
      <ConfirmModal
        open={confirm === "revoke"}
        onOpenChange={(v) => !v && setConfirm(null)}
        title="Thu hồi link công khai?"
        description="Khách đang giữ link sẽ không mở được nữa."
        confirmLabel="Thu hồi"
        variant="danger"
        loading={revokeMutation.isPending}
        onConfirm={() => revokeMutation.mutate()}
      />
    </div>
  );
}
