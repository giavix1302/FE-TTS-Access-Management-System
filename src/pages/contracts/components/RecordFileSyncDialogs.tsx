import { useQueryClient } from "@tanstack/react-query";
import { RecordSyncDialog } from "@/components/shared/RecordSyncDialog";
import { makeSyncFormatter } from "@/utils/syncFormat";
import {
  syncExtractAcceptanceRecord,
  syncExtractAddendum,
  syncExtractInvoice,
  updateAcceptanceRecord,
  updateAddendum,
  updateInvoice,
} from "@/api/contracts.api";
import { uploadDocument, type UploadDocumentPayload } from "@/api/documents.api";
import { usePermission } from "@/hooks/usePermission";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { AcceptanceRecord, Addendum, Invoice } from "@/types/contract.types";

// Thay file phụ lục / BBNT / hóa đơn = upload tạm → AI so với bản ghi (`…/sync/extract`) → áp dụng bằng PUT kèm
// documentId (BE giữ file cũ). Không dùng PATCH /documents/{id}/replace nữa (endpoint đó xóa hẳn file cũ).

const uploadTemp = (docType: UploadDocumentPayload["doc_type"]) => async (file: File) => {
  const doc = await uploadDocument({ file, doc_type: docType, is_temp: true });
  return { documentId: doc.id, fileName: doc.fileName, sasUrl: doc.sasUrl };
};

const MONEY_LABELS = { subtotal: "Tiền trước thuế", taxAmount: "Tiền VAT", totalAmount: "Tổng tiền" };

interface Props<T> {
  contractId: number;
  record: T;
  file: File;
  onClose: () => void;
}

/** Phụ lục: field + dòng dịch vụ của phụ lục + tổng. Dòng thêm mới phải kèm addendumId (thiếu thì vào HĐ gốc) */
export function AddendumSyncDialog({ contractId, record, file, onClose }: Props<Addendum>) {
  const queryClient = useQueryClient();
  const { hasPermission } = usePermission();
  return (
    <RecordSyncDialog
      title="Thay thế file phụ lục"
      file={file}
      onClose={onClose}
      prepare={uploadTemp("addendum")}
      compare={(documentId) => syncExtractAddendum(contractId, record.id, documentId)}
      update={(body) => updateAddendum(contractId, record.id, body)}
      lines={{ contractId, addendumId: record.id }}
      // Detail HĐ chứa dòng phụ lục + xe; list phụ lục nằm dưới detail
      onApplied={() => queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all })}
      canCompare={hasPermission("extract.use")}
      fieldLabels={{ addendumNumber: "Số phụ lục", startDate: "Ngày bắt đầu", content: "Nội dung" }}
      formatValue={makeSyncFormatter({ startDate: "date" })}
      fileLabel="file phụ lục"
      hasCurrentFile={!!record.document}
      linesTitle="Dòng dịch vụ của phụ lục"
    />
  );
}

/** BBNT: 3 khoản tiền là nhóm `amounts` — áp dụng cùng nhau */
export function AcceptanceSyncDialog({ contractId, record, file, onClose }: Props<AcceptanceRecord>) {
  const queryClient = useQueryClient();
  const { hasPermission } = usePermission();
  return (
    <RecordSyncDialog
      title="Thay thế file biên bản nghiệm thu"
      file={file}
      onClose={onClose}
      prepare={uploadTemp("acceptance")}
      compare={(documentId) => syncExtractAcceptanceRecord(contractId, record.id, documentId)}
      update={(body) => updateAcceptanceRecord(contractId, record.id, body)}
      // Cùng phạm vi với form sửa BBNT
      onApplied={() => queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all })}
      canCompare={hasPermission("extract.use")}
      fieldLabels={{
        recordNumber: "Số biên bản",
        ...MONEY_LABELS,
        depositAmount: "Tiền cọc",
        excludedDays: "Số ngày trừ",
        excludedReason: "Lý do trừ ngày",
      }}
      formatValue={makeSyncFormatter({
        subtotal: "money",
        taxAmount: "money",
        totalAmount: "money",
        depositAmount: "money",
        excludedDays: "number",
      })}
      fileLabel="file biên bản"
      hasCurrentFile={!!record.document}
    />
  );
}

/** Hóa đơn: 3 khoản tiền là nhóm `amounts` — áp dụng cùng nhau */
export function InvoiceSyncDialog({ contractId, record, file, onClose }: Props<Invoice>) {
  const queryClient = useQueryClient();
  const { hasPermission } = usePermission();
  return (
    <RecordSyncDialog
      title="Thay thế file hóa đơn"
      file={file}
      onClose={onClose}
      prepare={uploadTemp("invoice")}
      compare={(documentId) => syncExtractInvoice(contractId, record.id, documentId)}
      update={(body) => updateInvoice(contractId, record.id, body)}
      // Cùng phạm vi với form sửa hóa đơn
      onApplied={() => queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all })}
      canCompare={hasPermission("extract.use")}
      fieldLabels={{
        invoiceSymbol: "Ký hiệu",
        invoiceNumber: "Số hóa đơn",
        invoiceDate: "Ngày hóa đơn",
        ...MONEY_LABELS,
        note: "Ghi chú",
      }}
      formatValue={makeSyncFormatter({
        invoiceDate: "date",
        subtotal: "money",
        taxAmount: "money",
        totalAmount: "money",
      })}
      fileLabel="file hóa đơn"
      hasCurrentFile={!!record.document}
    />
  );
}
