import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Info } from "lucide-react";
import { RecordSyncDialog } from "@/components/shared/RecordSyncDialog";
import { makeSyncFormatter } from "@/utils/syncFormat";
import { syncExtractContract, updateContract } from "@/api/contracts.api";
import { uploadDocument } from "@/api/documents.api";
import { usePermission } from "@/hooks/usePermission";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { ContractDetail, ContractSyncCustomer, ContractSyncResult } from "@/types/contract.types";

const FIELD_LABELS: Record<string, string> = {
  contractNumber: "Số hợp đồng",
  startDate: "Ngày bắt đầu",
  siteAddress: "Địa chỉ công trường",
  depositAmount: "Tiền cọc",
};

const formatValue = makeSyncFormatter({ startDate: "date", depositAmount: "money" });

/** Khách hàng của HĐ không đổi được qua đồng bộ — chỉ thông báo */
function CustomerNotice({ customer }: { customer: ContractSyncCustomer }) {
  const fileName = customer.fromFile?.companyName ?? customer.fromFile?.fullName;
  if (customer.status === "same") {
    return (
      <p className="flex items-start gap-1.5 text-xs text-success">
        <CheckCircle2 size={13} className="mt-0.5 shrink-0" />
        Bên thuê trong file khớp với khách hàng của hợp đồng.
      </p>
    );
  }
  if (customer.status === "not_found") {
    return (
      <p className="flex items-start gap-1.5 text-xs text-text-secondary">
        <Info size={13} className="mt-0.5 shrink-0" />
        Không đọc được bên thuê trong file.
      </p>
    );
  }
  return (
    <div className="rounded-md border border-warning/30 bg-warning-light px-3 py-2 text-xs text-warning">
      <p className="font-medium">Bên thuê trong file khác khách hàng của hợp đồng</p>
      <p className="mt-1">
        Trong file: <b>{fileName ?? "—"}</b>
        {customer.fromFile?.taxCode && <> (MST {customer.fromFile.taxCode})</>}. Hợp đồng:{" "}
        <b>{customer.current?.name ?? "—"}</b>.
        {customer.matchedCustomerName && (
          <>
            {" "}
            File trùng với khách hàng khác: <b>{customer.matchedCustomerName}</b>.
          </>
        )}
      </p>
      <p className="mt-1">Khách hàng không đổi được qua đồng bộ, kiểm tra lại file trước khi áp dụng.</p>
    </div>
  );
}

/**
 * Thay / tải lên file HĐ + đồng bộ từ file (`POST /contracts/{id}/sync/extract`). Chỉ so dòng HĐ gốc, không có
 * dòng phụ lục. Áp dụng: PUT HĐ (+ documentId) → xóa / sửa / thêm dòng gốc (không gửi addendumId).
 */
export function ContractSyncDialog({
  contract,
  contractId,
  file,
  onClose,
}: {
  contract: ContractDetail;
  contractId: string;
  file: File;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { hasPermission } = usePermission();
  return (
    <RecordSyncDialog
      title={contract.document ? "Thay thế file hợp đồng" : "Tải lên file hợp đồng"}
      file={file}
      onClose={onClose}
      prepare={async (f) => {
        const doc = await uploadDocument({ file: f, doc_type: "contract", is_temp: true });
        return { documentId: doc.id, fileName: doc.fileName, sasUrl: doc.sasUrl };
      }}
      compare={(documentId, signal) => syncExtractContract(contractId, documentId, signal)}
      update={(body) => updateContract(contractId, body)}
      lines={{ contractId }}
      onApplied={() => queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all })}
      canCompare={hasPermission("extract.use")}
      fieldLabels={FIELD_LABELS}
      formatValue={formatValue}
      fileLabel="file hợp đồng đã ký"
      hasCurrentFile={!!contract.document}
      linesTitle="Dòng dịch vụ (hợp đồng gốc)"
      renderExtra={(result) => <CustomerNotice customer={(result as ContractSyncResult).customer} />}
    />
  );
}
