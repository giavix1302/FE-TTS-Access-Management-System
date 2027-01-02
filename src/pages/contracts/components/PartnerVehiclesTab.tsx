import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { AppTooltip } from "@/components/shared/AppTooltip";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import { FileCard } from "@/components/shared/FileCard";
import { FileUpload } from "@/components/shared/FileUpload";
import {
  MobileSheetDialog,
  MobileSheetContent,
  MobileSheetHeader,
  MobileSheetTitle,
  MobileSheetBody,
  MobileSheetFooter,
} from "@/components/shared/MobileSheet";
import {
  RecordCreatedBy,
  RecordDetailBody,
  RecordDetailHeader,
  RecordDetailRow,
  RecordMasterDetail,
} from "@/components/shared/RecordMasterDetail";
import {
  createPartnerVehicle,
  deletePartnerVehicle,
  getContractPartnerVehicles,
  updatePartnerVehicle,
} from "@/api/partner-vehicles.api";
import { uploadDocument } from "@/api/documents.api";
import { getContractLockedReason } from "@/constants/contractStatus";
import { getServiceErrorMessage } from "@/constants/serviceErrors";
import { PartnerVehicleFields } from "@/pages/contracts/components/PartnerVehicleFields";
import { applyApiErrors, getApiErrorMessage, isConcurrentUpdateError } from "@/utils/apiError";
import { validateUploadFile } from "@/utils/fileValidation";
import {
  EMPTY_PARTNER_VEHICLE,
  partnerVehicleSchema,
  toPartnerVehicleBody,
  type PartnerVehicleForm,
} from "@/utils/partnerVehicle";
import { QUERY_KEYS } from "@/utils/queryKeys";
import type { ContractStatus, PartnerVehicle } from "@/types/contract.types";

// ─── Dialog thêm / sửa ────────────────────────────────────────────────────────
// Chỉ mount khi mở. File lý lịch chọn lúc thêm; xe đã có thì thay file ở card chi tiết
function PartnerVehicleDialog({
  contractId,
  editItem,
  onClose,
  onCreated,
}: {
  contractId: string;
  editItem?: PartnerVehicle;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [documentId, setDocumentId] = useState<string>();
  const [uploading, setUploading] = useState(false);
  const uploadSeq = useRef(0);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<PartnerVehicleForm>({
    resolver: zodResolver(partnerVehicleSchema),
    defaultValues: editItem
      ? { model: editItem.model, serialNumber: editItem.serialNumber, workHeight: editItem.workHeight ?? undefined }
      : EMPTY_PARTNER_VEHICLE,
  });

  function handleClose() {
    uploadSeq.current++;
    onClose();
  }

  async function handleFileChange(next: File | null) {
    const seq = ++uploadSeq.current;
    setFile(next);
    setDocumentId(undefined);
    setUploading(!!next);
    if (!next) return;
    try {
      const doc = await uploadDocument({ file: next, doc_type: "partner_vehicle_profile", is_temp: true });
      if (seq === uploadSeq.current) setDocumentId(doc.id);
    } catch (err) {
      if (seq !== uploadSeq.current) return;
      toast.error(getApiErrorMessage(err, "Tải file lên thất bại, vui lòng thử lại"));
      setFile(null);
    } finally {
      if (seq === uploadSeq.current) setUploading(false);
    }
  }

  const mutation = useMutation({
    mutationFn: (form: PartnerVehicleForm) => {
      const body = { ...toPartnerVehicleBody(form), ...(documentId ? { profileDocumentId: documentId } : {}) };
      return editItem ? updatePartnerVehicle(contractId, editItem.id, body) : createPartnerVehicle(contractId, body);
    },
    onSuccess: (res) => {
      // Sửa mã hiệu / số chế tạo đổi cả tên xe hiện ở HĐ khách
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all });
      toast.success(editItem ? "Đã cập nhật xe đối tác" : "Đã thêm xe đối tác");
      if (!editItem) onCreated(res.data.id);
      handleClose();
    },
    onError: (err) => {
      applyApiErrors(err, setError, ["serialNumber", "model", "workHeight"], getServiceErrorMessage(err));
      if (isConcurrentUpdateError(err)) handleClose();
    },
  });

  const onSubmit = handleSubmit((form) => {
    // BE hiểu không gửi = giữ nguyên nên không xóa chiều cao đã nhập về trống được
    if (editItem?.workHeight != null && form.workHeight == null) {
      setError("workHeight", { message: "Chiều cao đã nhập không xóa trống được" });
      return;
    }
    mutation.mutate(form);
  });

  return (
    <MobileSheetDialog open onOpenChange={(v) => !v && handleClose()}>
      <MobileSheetContent mobileVariant="sheet" className="sm:max-w-md">
        <MobileSheetHeader>
          <MobileSheetTitle>{editItem ? "Chỉnh sửa xe đối tác" : "Thêm xe đối tác"}</MobileSheetTitle>
        </MobileSheetHeader>
        <form onSubmit={onSubmit} noValidate>
          <MobileSheetBody>
            <PartnerVehicleFields register={register} errors={errors} />
            {!editItem && (
              <div className="space-y-1">
                <Label>File lý lịch xe</Label>
                <FileUpload value={file} onChange={handleFileChange} label="Kéo thả hoặc nhấp để chọn file lý lịch xe" />
              </div>
            )}
          </MobileSheetBody>
          <MobileSheetFooter>
            <Button type="button" variant="outline" onClick={handleClose} className="cursor-pointer">
              Hủy
            </Button>
            <Button type="submit" disabled={mutation.isPending || uploading} className="cursor-pointer">
              {mutation.isPending ? "Đang lưu..." : uploading ? "Đang tải file..." : "Lưu"}
            </Button>
          </MobileSheetFooter>
        </form>
      </MobileSheetContent>
    </MobileSheetDialog>
  );
}

// ─── File lý lịch ─────────────────────────────────────────────────────────────
// Không có AI / đồng bộ: tải file mới rồi PUT profileDocumentId
function ProfileFile({
  contractId,
  vehicle,
  canEdit,
  lockedReason,
}: {
  contractId: string;
  vehicle: PartnerVehicle;
  canEdit: boolean;
  lockedReason?: string;
}) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const mutation = useMutation({
    mutationFn: async (file: File) => {
      const doc = await uploadDocument({ file, doc_type: "partner_vehicle_profile", is_temp: true });
      return updatePartnerVehicle(contractId, vehicle.id, { profileDocumentId: doc.id });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.detail(contractId) });
      toast.success("Đã lưu file lý lịch xe");
    },
    onError: (err) => toast.error(getServiceErrorMessage(err)),
  });

  const doc = vehicle.profileDocument;
  if (doc) {
    return (
      <FileCard
        fileName={doc.fileName}
        url={doc.sasUrl}
        documentId={doc.id}
        fileSize={doc.fileSizeKb * 1024}
        createdAt={doc.uploadedAt}
        onReplace={canEdit ? (file) => mutation.mutate(file) : undefined}
        isReplacing={mutation.isPending}
        replaceDisabledReason={lockedReason}
      />
    );
  }
  return (
    <div className="flex items-center gap-3">
      <span className="text-xs text-text-disabled">Chưa có file đính kèm</span>
      {canEdit && (
        <>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.docx,.xlsx,image/jpeg,image/png"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              const error = validateUploadFile(file);
              if (error) toast.error(error);
              else mutation.mutate(file);
            }}
          />
          <AppTooltip content={lockedReason}>
            <Button
              variant="outline"
              size="sm"
              disabled={!!lockedReason || mutation.isPending}
              onClick={() => inputRef.current?.click()}
              className="cursor-pointer"
            >
              {mutation.isPending ? "Đang tải file..." : "Tải file lên"}
            </Button>
          </AppTooltip>
        </>
      )}
    </div>
  );
}

// ─── Tab ──────────────────────────────────────────────────────────────────────
function VehicleStateChip({ vehicle }: { vehicle: PartnerVehicle }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
        vehicle.assignable ? "bg-success-light text-success" : "bg-primary-light text-primary"
      }`}
    >
      {vehicle.assignable ? "Đang rảnh" : "Đang trong hợp đồng"}
    </span>
  );
}

/** Xe của đối tác, khai báo trong HĐ nguyên tắc để gán vào HĐ của khách. Danh sách thuộc về đối tác, không theo từng HĐ */
export function PartnerVehiclesTab({
  contractId,
  contractStatus,
  canEdit,
  scopeReason,
}: {
  contractId: string;
  contractStatus: ContractStatus;
  canEdit: boolean;
  /** HĐ ngoài phạm vi contracts.update */
  scopeReason?: string;
}) {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string>();
  const [editing, setEditing] = useState<PartnerVehicle | "new" | null>(null);
  const [deleting, setDeleting] = useState<PartnerVehicle | null>(null);
  // Chỉ thêm bị chặn khi HĐ đã đóng; sửa / xóa lúc nào cũng được
  const addBlockedReason = getContractLockedReason(contractStatus, scopeReason);

  const { data, isLoading, isError } = useQuery({
    queryKey: [...QUERY_KEYS.contracts.detail(contractId), "partner-vehicles"],
    queryFn: () => getContractPartnerVehicles(contractId),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deletePartnerVehicle(contractId, id),
    onSuccess: () => toast.success("Đã xóa xe đối tác"),
    onError: (err) => toast.error(getServiceErrorMessage(err)),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all });
      setDeleting(null);
    },
  });

  return (
    <>
      <RecordMasterDetail
        items={data?.data ?? []}
        isLoading={isLoading}
        emptyText={
          isError ? "Không tải được danh sách xe đối tác" : "Chưa có xe nào. Thêm xe để gán vào hợp đồng của khách."
        }
        selectedId={selectedId}
        onSelect={setSelectedId}
        action={
          canEdit && (
            <AppTooltip content={addBlockedReason}>
              <Button
                variant="outline"
                size="sm"
                disabled={!!addBlockedReason}
                onClick={() => setEditing("new")}
                className="cursor-pointer"
              >
                <Plus size={14} />
                Thêm xe đối tác
              </Button>
            </AppTooltip>
          )
        }
        columns={[
          { header: "Mã hiệu xe", width: "minmax(0,1.2fr)", cell: (v) => v.model },
          { header: "Số chế tạo", width: "minmax(0,1.2fr)", cell: (v) => <span className="font-mono">{v.serialNumber}</span> },
          { header: "Chiều cao", cell: (v) => (v.workHeight != null ? `${v.workHeight} m` : "—") },
          { header: "Tình trạng", width: "minmax(0,1.3fr)", cell: (v) => <VehicleStateChip vehicle={v} /> },
        ]}
        renderDetail={(v) => {
          const current = v.currentContract;
          return (
            <>
              <RecordDetailHeader
                title={v.model}
                edit={
                  canEdit
                    ? { label: "Chỉnh sửa xe đối tác", onClick: () => setEditing(v), disabledReason: scopeReason }
                    : undefined
                }
                remove={
                  canEdit
                    ? {
                        label: "Xóa xe đối tác",
                        onClick: () => setDeleting(v),
                        disabledReason:
                          scopeReason ??
                          (v.assignable
                            ? undefined
                            : "Xe đang trong hợp đồng, nhập ngày trả hoặc gỡ xe khỏi hợp đồng trước"),
                      }
                    : undefined
                }
              >
                <VehicleStateChip vehicle={v} />
              </RecordDetailHeader>
              <RecordDetailBody
                fileLabel="File lý lịch xe"
                file={<ProfileFile contractId={contractId} vehicle={v} canEdit={canEdit} lockedReason={scopeReason} />}
              >
                <dl className="divide-y divide-border">
                  <RecordDetailRow label="Số chế tạo" value={v.serialNumber} />
                  <RecordDetailRow
                    label="Chiều cao làm việc"
                    value={v.workHeight != null ? `${v.workHeight} m` : undefined}
                  />
                  {!v.assignable && (
                    <RecordDetailRow
                      label="Hợp đồng khách"
                      value={
                        current ? (
                          <>
                            <Link to={`/contracts/${current.id}`} className="text-primary hover:underline">
                              {current.contractNumber || "Chưa có số HĐ"}
                            </Link>
                            {[current.customerName, current.siteAddress].filter(Boolean).map((text) => (
                              <span key={text} className="block font-normal text-text-secondary">
                                {text}
                              </span>
                            ))}
                          </>
                        ) : (
                          "Hợp đồng khác"
                        )
                      }
                    />
                  )}
                </dl>
                <RecordCreatedBy at={v.createdAt} pinned />
              </RecordDetailBody>
            </>
          );
        }}
      />

      {editing && (
        <PartnerVehicleDialog
          contractId={contractId}
          editItem={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onCreated={setSelectedId}
        />
      )}

      <ConfirmModal
        open={!!deleting}
        onOpenChange={(v) => !v && setDeleting(null)}
        title="Xóa xe đối tác"
        description={
          deleting
            ? `Xác nhận xóa xe ${deleting.model} · ${deleting.serialNumber}? Hợp đồng cũ đã dùng xe này vẫn hiện đủ thông tin.`
            : undefined
        }
        variant="danger"
        confirmLabel="Xóa"
        loading={deleteMutation.isPending}
        onConfirm={() => deleting && deleteMutation.mutate(deleting.id)}
      />
    </>
  );
}
