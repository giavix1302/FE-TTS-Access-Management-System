import { ConfirmModal } from "@/components/shared/ConfirmModal";

/** Hỏi trước khi "Tự điền bằng AI" ghi đè các dòng dịch vụ đã nhập (Tạo HĐ + Thêm phụ lục) */
export function ReplaceLinesConfirm({
  open,
  currentCount,
  newCount,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  currentCount: number;
  newCount: number;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <ConfirmModal
      open={open}
      onOpenChange={(v) => {
        if (!v) onCancel();
      }}
      title="Thay các dòng dịch vụ hiện tại?"
      description={`AI đọc được ${newCount} dòng dịch vụ từ file. Nếu thay, ${currentCount} dòng đang có trong form (kể cả xe đã chọn) sẽ bị xóa.`}
      confirmLabel="Thay bằng dữ liệu AI"
      cancelLabel="Giữ dòng hiện tại"
      onConfirm={onConfirm}
    />
  );
}
