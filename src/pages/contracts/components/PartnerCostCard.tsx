import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { PreviewModal } from "@/components/shared/FileCard";
import { getPartnerInvoices } from "@/api/contracts.api";
import { HIDDEN_FIELDS, HIDDEN_VALUE_MASK } from "@/constants/hiddenFields";
import { usePermission } from "@/hooks/usePermission";
import { cn } from "@/lib/utils";
import { getApiErrorMessage } from "@/utils/apiError";
import { getFreshDocumentUrl } from "@/utils/documentFile";
import { formatDate, formatMoney } from "@/utils/format";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { ContractDocument, ContractSummary } from "@/types/contract.types";

/**
 * Chi phí thuê xe đối tác của HĐ với khách (thuê hoặc nguyên tắc): chênh lệch (trước thuế) + hóa đơn đối tác đang gắn. Chỉ xem, muốn sửa thì mở HĐ
 * nguyên tắc. Nơi dùng chỉ render khi `summary.partnerInvoiceCount > 0`.
 */
export function PartnerCostCard({ contractId, summary }: { contractId: string; summary: ContractSummary }) {
  const { isFieldHidden } = usePermission();
  const invoicedHidden = isFieldHidden(HIDDEN_FIELDS.contracts.summary);
  const partnerHidden = isFieldHidden(HIDDEN_FIELDS.partnerInvoices.totals);
  const [preview, setPreview] = useState<{ url: string; fileName: string }>();

  const { data, isLoading, isError } = useQuery({
    queryKey: [...QUERY_KEYS.contracts.detail(contractId), "partner-invoices"],
    queryFn: () => getPartnerInvoices(contractId),
  });

  const { invoicedSubtotal, partnerInvoicedSubtotal } = summary;
  // Một trong hai bị ẩn → không hiện chênh lệch (nhìn một số là suy ra số kia)
  const difference =
    !invoicedHidden && !partnerHidden && invoicedSubtotal != null && partnerInvoicedSubtotal != null
      ? invoicedSubtotal - partnerInvoicedSubtotal
      : undefined;

  async function openFile(doc: ContractDocument) {
    try {
      setPreview({ url: await getFreshDocumentUrl(doc), fileName: doc.fileName });
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Không mở được file"));
    }
  }

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-bg-card">
      <div className="border-b border-border px-5 py-3">
        <span className="font-medium text-text-primary">Chi phí thuê xe đối tác</span>
      </div>

      <dl className="space-y-1.5 bg-primary-light/60 px-5 py-3 text-sm tabular-nums">
        <div className="flex justify-between gap-4">
          <dt className="text-text-secondary">Đã xuất hóa đơn cho khách</dt>
          <dd className="text-text-primary">{invoicedHidden ? HIDDEN_VALUE_MASK : formatMoney(invoicedSubtotal)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-text-secondary">Đối tác xuất cho mình</dt>
          <dd className="text-text-primary">
            {partnerHidden ? HIDDEN_VALUE_MASK : formatMoney(partnerInvoicedSubtotal)}
          </dd>
        </div>
        {difference !== undefined && (
          <div className="flex items-center justify-between gap-4 border-t border-primary/20 pt-1.5">
            <dt className="font-semibold text-text-primary">Chênh lệch</dt>
            <dd
              className={cn(
                "text-[length:var(--fs-title)] font-bold",
                difference < 0 ? "text-error" : "text-primary",
              )}
            >
              {formatMoney(difference)}
            </dd>
          </div>
        )}
        <p className="text-xs text-text-secondary">Số tiền trước thuế, tính theo hóa đơn đã nhập.</p>
      </dl>

      {isLoading ? (
        <div className="p-5">
          <Skeleton className="h-12 rounded-lg" />
        </div>
      ) : isError ? (
        <p className="px-5 py-4 text-sm text-text-secondary">Không tải được danh sách hóa đơn đối tác</p>
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {(data?.data ?? []).map((item) => {
            const doc = item.document;
            return (
              <li key={item.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <AppTooltip content="Mở hợp đồng nguyên tắc với đối tác">
                    <Link
                      to={`/contracts/${item.contractId}`}
                      state={{ tab: "partner-invoices" }}
                      className="break-words font-medium text-text-primary hover:text-primary hover:underline"
                    >
                      {item.partnerName}
                    </Link>
                  </AppTooltip>
                  <p className="mt-0.5 text-[length:var(--fs-sm)] text-text-secondary">
                    {[item.invoiceSymbol, item.invoiceNumber, formatDate(item.invoiceDate)].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <span className="shrink-0 font-medium tabular-nums text-text-primary">
                  {partnerHidden ? HIDDEN_VALUE_MASK : formatMoney(item.subtotal)}
                </span>
                {doc && (
                  <AppTooltip content="Xem file hóa đơn">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label="Xem file hóa đơn"
                      onClick={() => openFile(doc)}
                      className="h-8 w-8 shrink-0 cursor-pointer p-0"
                    >
                      <FileText size={14} />
                    </Button>
                  </AppTooltip>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {preview && (
        <PreviewModal open onClose={() => setPreview(undefined)} url={preview.url} fileName={preview.fileName} />
      )}
    </div>
  );
}
