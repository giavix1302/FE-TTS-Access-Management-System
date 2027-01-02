import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import {
  RecordAmounts,
  RecordCreatedBy,
  RecordDetailBody,
  RecordDetailHeader,
  RecordDetailRow,
  RecordMasterDetail,
} from "@/components/shared/RecordMasterDetail";
import { deletePartnerInvoice, getPartnerInvoices } from "@/api/contracts.api";
import { HIDDEN_FIELDS, HIDDEN_VALUE_MASK } from "@/constants/hiddenFields";
import { getServiceErrorMessage } from "@/constants/serviceErrors";
import { usePermission } from "@/hooks/usePermission";
import { FinanceRecordDialog } from "@/pages/contracts/components/FinanceRecordDialog";
import { FinanceFileCard, PartnerInvoiceSyncDialog } from "@/pages/contracts/components/RecordFileSyncDialogs";
import { formatDate, formatMoney } from "@/utils/format";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { PartnerInvoice } from "@/types/contract.types";

// Chỉ có id = HĐ người xem không được xem → không mở link
const canOpen = (link: NonNullable<PartnerInvoice["customerContract"]>) => !!(link.contractNumber || link.customerName);

function linkedContractText(item: PartnerInvoice): string {
  const link = item.customerContract;
  if (!link) return "Chưa gắn";
  return canOpen(link) ? link.contractNumber || "Chưa có số HĐ" : "Hợp đồng khác";
}

/** Hóa đơn đối tác xuất cho mình khi mình thuê xe của họ — chỉ dùng trong HĐ nguyên tắc (HĐ thuê: PartnerCostCard) */
export function PartnerInvoicesTab({ contractId, canEdit }: { contractId: string; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const { isFieldHidden } = usePermission();
  const hidden = isFieldHidden(HIDDEN_FIELDS.partnerInvoices.totals);
  const money = (value?: number | null) => (hidden ? HIDDEN_VALUE_MASK : formatMoney(value));

  const [selectedId, setSelectedId] = useState<string>();
  const [editing, setEditing] = useState<PartnerInvoice | "new" | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: [...QUERY_KEYS.contracts.detail(contractId), "partner-invoices"],
    queryFn: () => getPartnerInvoices(contractId),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deletePartnerInvoice(contractId, id),
    onSuccess: () => toast.success("Đã xóa hóa đơn đối tác"),
    onError: (err) => toast.error(getServiceErrorMessage(err)),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all });
      setDeletingId(null);
    },
  });

  return (
    <>
      <RecordMasterDetail
        items={data?.data ?? []}
        isLoading={isLoading}
        emptyText={isError ? "Không tải được danh sách hóa đơn đối tác" : "Chưa có hóa đơn đối tác nào"}
        selectedId={selectedId}
        onSelect={setSelectedId}
        action={
          canEdit && (
            <Button variant="outline" size="sm" onClick={() => setEditing("new")} className="cursor-pointer">
              <Plus size={14} />
              Thêm hóa đơn đối tác
            </Button>
          )
        }
        columns={[
          {
            header: "Hóa đơn",
            width: "minmax(0,1.1fr)",
            cell: (item) => [item.invoiceSymbol, item.invoiceNumber].filter(Boolean).join(" · "),
          },
          { header: "Ngày hóa đơn", cell: (item) => formatDate(item.invoiceDate) },
          {
            header: "Hợp đồng khách",
            width: "minmax(0,1.5fr)",
            cell: (item) => (
              <span className={item.customerContract ? undefined : "text-text-secondary"}>{linkedContractText(item)}</span>
            ),
          },
          { header: "Tổng tiền", width: "minmax(0,1.1fr)", align: "right", cell: (item) => money(item.totalAmount) },
        ]}
        renderDetail={(item) => (
          <>
            <RecordDetailHeader
              title={item.invoiceNumber ? `Hóa đơn số ${item.invoiceNumber}` : `Hóa đơn ${item.invoiceSymbol}`}
              edit={canEdit ? { label: "Chỉnh sửa hóa đơn đối tác", onClick: () => setEditing(item) } : undefined}
              remove={canEdit ? { label: "Xóa hóa đơn đối tác", onClick: () => setDeletingId(item.id) } : undefined}
            />
            <RecordDetailBody
              fileLabel="File hóa đơn"
              file={
                <FinanceFileCard
                  document={item.document}
                  canEdit={canEdit}
                  renderSync={(file, onClose) => (
                    <PartnerInvoiceSyncDialog contractId={contractId} record={item} file={file} onClose={onClose} />
                  )}
                />
              }
            >
              <dl className="divide-y divide-border">
                <RecordDetailRow label="Ký hiệu" value={item.invoiceSymbol} />
                <RecordDetailRow label="Ngày hóa đơn" value={formatDate(item.invoiceDate)} />
                <RecordDetailRow
                  label="Hợp đồng khách"
                  value={
                    item.customerContract && canOpen(item.customerContract) ? (
                      <>
                        <Link to={`/contracts/${item.customerContract.id}`} className="text-primary hover:underline">
                          {linkedContractText(item)}
                        </Link>
                        {item.customerContract.customerName && (
                          <span className="block font-normal text-text-secondary">
                            {item.customerContract.customerName}
                          </span>
                        )}
                      </>
                    ) : (
                      linkedContractText(item)
                    )
                  }
                />
                <RecordDetailRow label="Ghi chú" value={item.note} />
              </dl>
              <RecordAmounts
                total={money(item.totalAmount)}
                subtotal={money(item.subtotal)}
                tax={money(item.taxAmount)}
              />
              <RecordCreatedBy name={item.createdBy?.fullName} at={item.createdAt} />
            </RecordDetailBody>
          </>
        )}
      />

      {editing && (
        <FinanceRecordDialog
          kind="partner_invoice"
          contractId={contractId}
          editItem={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onCreated={setSelectedId}
        />
      )}

      <ConfirmModal
        open={deletingId !== null}
        onOpenChange={(v) => !v && setDeletingId(null)}
        title="Xóa hóa đơn đối tác"
        description="Bạn có chắc muốn xóa hóa đơn này? Chênh lệch của hợp đồng khách đang gắn sẽ được tính lại."
        variant="danger"
        confirmLabel="Xóa"
        loading={deleteMutation.isPending}
        onConfirm={() => deletingId && deleteMutation.mutate(deletingId)}
      />
    </>
  );
}
