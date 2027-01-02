import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import {
  RecordAmounts,
  RecordCreatedBy,
  RecordDetailBody,
  RecordDetailHeader,
  RecordDetailRow,
  RecordMasterDetail,
} from "@/components/shared/RecordMasterDetail";
import { deletePaymentRequest, getPaymentRequests } from "@/api/contracts.api";
import { HIDDEN_FIELDS, HIDDEN_VALUE_MASK } from "@/constants/hiddenFields";
import { getServiceErrorMessage } from "@/constants/serviceErrors";
import { usePermission } from "@/hooks/usePermission";
import { FinanceRecordDialog } from "@/pages/contracts/components/FinanceRecordDialog";
import { FinanceFileCard, PaymentRequestSyncDialog } from "@/pages/contracts/components/RecordFileSyncDialogs";
import { formatDate, formatMoney } from "@/utils/format";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { PaymentRequest } from "@/types/contract.types";

/** Đề nghị thanh toán — có ở mọi loại HĐ, HĐ đã đóng vẫn sửa được (như hóa đơn) */
export function PaymentRequestsTab({ contractId, canEdit }: { contractId: string; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const { isFieldHidden } = usePermission();
  const hidden = isFieldHidden(HIDDEN_FIELDS.paymentRequests.totals);
  const money = (value?: number | null) => (hidden ? HIDDEN_VALUE_MASK : formatMoney(value));

  const [selectedId, setSelectedId] = useState<string>();
  // null = đóng, "new" = thêm
  const [editing, setEditing] = useState<PaymentRequest | "new" | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: [...QUERY_KEYS.contracts.detail(contractId), "payment-requests"],
    queryFn: () => getPaymentRequests(contractId),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deletePaymentRequest(contractId, id),
    onSuccess: () => toast.success("Đã xóa đề nghị thanh toán"),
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
        emptyText={isError ? "Không tải được danh sách đề nghị thanh toán" : "Chưa có đề nghị thanh toán nào"}
        selectedId={selectedId}
        onSelect={setSelectedId}
        action={
          canEdit && (
            <Button variant="outline" size="sm" onClick={() => setEditing("new")} className="cursor-pointer">
              <Plus size={14} />
              Thêm đề nghị thanh toán
            </Button>
          )
        }
        columns={[
          {
            header: "Số đề nghị",
            width: "minmax(0,1.3fr)",
            cell: (item) => item.requestNumber || <span className="font-normal text-text-secondary">Chưa có số</span>,
          },
          { header: "Ngày đề nghị", cell: (item) => formatDate(item.requestDate) },
          {
            header: "Nội dung",
            width: "minmax(0,1.5fr)",
            cell: (item) => (
              <AppTooltip content={item.content} onlyWhenTruncated>
                <span className="block truncate">{item.content || "—"}</span>
              </AppTooltip>
            ),
          },
          { header: "Tổng tiền", width: "minmax(0,1.1fr)", align: "right", cell: (item) => money(item.totalAmount) },
        ]}
        renderDetail={(item) => (
          <>
            <RecordDetailHeader
              title={item.requestNumber ? `Đề nghị ${item.requestNumber}` : "Đề nghị thanh toán"}
              edit={canEdit ? { label: "Chỉnh sửa đề nghị thanh toán", onClick: () => setEditing(item) } : undefined}
              remove={canEdit ? { label: "Xóa đề nghị thanh toán", onClick: () => setDeletingId(item.id) } : undefined}
            />
            <RecordDetailBody
              fileLabel="File đề nghị thanh toán"
              file={
                <FinanceFileCard
                  document={item.document}
                  canEdit={canEdit}
                  renderSync={(file, onClose) => (
                    <PaymentRequestSyncDialog contractId={contractId} record={item} file={file} onClose={onClose} />
                  )}
                />
              }
            >
              <dl className="divide-y divide-border">
                <RecordDetailRow label="Ngày đề nghị" value={formatDate(item.requestDate)} />
                <RecordDetailRow label="Nội dung" value={item.content} />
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
          kind="payment_request"
          contractId={contractId}
          editItem={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onCreated={setSelectedId}
        />
      )}

      <ConfirmModal
        open={deletingId !== null}
        onOpenChange={(v) => !v && setDeletingId(null)}
        title="Xóa đề nghị thanh toán"
        description="Bạn có chắc muốn xóa đề nghị thanh toán này?"
        variant="danger"
        confirmLabel="Xóa"
        loading={deleteMutation.isPending}
        onConfirm={() => deletingId && deleteMutation.mutate(deletingId)}
      />
    </>
  );
}
