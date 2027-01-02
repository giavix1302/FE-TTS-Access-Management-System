import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { MobileTwoColDialog } from "@/components/shared/MobileTwoColDialog";
import { ExtractSectionHeader, ExtractWarnings } from "@/components/shared/DocumentExtractButton";
import { VehicleFillSection } from "@/components/shared/VehicleFillSection";
import { buildVehicleFillBody, defaultVehicleFillSelection, type VehicleFillBody } from "@/utils/vehicleFill";
import { getApiError, getApiErrorMessage } from "@/utils/apiError";
import { formatCurrency } from "@/utils/format";
import { formatSyncNumber, type SyncValueFormatter } from "@/utils/syncFormat";
import { diffWords, type DiffPart } from "@/utils/textDiff";
import {
  applyRecordSync,
  computeSyncTotals,
  defaultSyncSelection,
  fieldKey,
  groupMembers,
  isFieldSelectable,
  isLineSelectable,
  lineKey,
  toggleSyncField,
} from "@/utils/recordSync";
import { cn } from "@/lib/utils";
import type {
  RecordSyncResult,
  SyncField,
  SyncLine,
  SyncLineField,
  SyncLineSnapshot,
} from "@/types/sync.types";

type ValueFormatter = SyncValueFormatter;

const show = (format: ValueFormatter, field: string, value?: string | number) =>
  value === undefined || value === "" ? "—" : format(field, value);

// ─── Khối hiển thị ────────────────────────────────────────────────────────────

type ChipTone = "warning" | "success" | "error" | "muted";

function Chip({ tone, children }: { tone: ChipTone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium",
        tone === "warning" && "bg-warning-light text-warning",
        tone === "success" && "bg-success-light text-success",
        tone === "error" && "bg-error-light text-error",
        tone === "muted" && "bg-bg-page text-text-secondary",
      )}
    >
      {children}
    </span>
  );
}

const FIELD_CHIP: Record<SyncField["status"], { tone: ChipTone; label: string }> = {
  changed: { tone: "warning", label: "Khác" },
  unchanged: { tone: "muted", label: "Giống" },
  not_found: { tone: "muted", label: "Không thấy trong file" },
};

/** Hàng có checkbox. `<label>` bọc ngoài: bấm cả hàng là tick, bấm thẳng checkbox không bị đảo 2 lần */
function SelectableRow({
  selectable,
  checked,
  onToggle,
  dimmed,
  children,
}: {
  selectable: boolean;
  checked: boolean;
  onToggle: () => void;
  dimmed?: boolean;
  children: ReactNode;
}) {
  return (
    <label
      className={cn(
        "flex gap-3 rounded-md border px-3 py-2.5 transition-colors",
        checked ? "border-primary bg-primary-light/40" : "border-border",
        selectable ? "cursor-pointer hover:border-primary" : "cursor-default",
        dimmed && "bg-bg-page",
      )}
    >
      <Checkbox checked={checked} disabled={!selectable} onCheckedChange={onToggle} className="mt-0.5 cursor-pointer" />
      <div className="min-w-0 flex-1 space-y-1">{children}</div>
    </label>
  );
}

function BlockedNote({ reason }: { reason?: string }) {
  if (!reason) return null;
  return <p className="text-xs text-error">{reason}</p>;
}

function ReviewNote({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-1 text-xs text-warning">
      <AlertTriangle size={12} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

function ValueGrid({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <div className="grid grid-cols-[4.75rem_1fr] gap-x-2 gap-y-0.5 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <span className="text-xs leading-5 text-text-secondary">{label}</span>
          <span className="min-w-0 break-words text-text-primary">{value}</span>
        </div>
      ))}
    </div>
  );
}

function DiffText({ parts }: { parts: DiffPart[] }) {
  return (
    <>
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && " "}
          {p.type === "same" ? (
            p.text
          ) : (
            <mark
              className={cn(
                "rounded px-0.5",
                p.type === "removed" ? "bg-error-light text-error line-through" : "bg-success-light font-semibold text-success",
              )}
            >
              {p.text}
            </mark>
          )}
        </span>
      ))}
    </>
  );
}

/**
 * Giá trị Hệ thống / Trong file của field đã đổi. Field chữ (hiển thị nguyên văn, không phải ngày / tiền / nhãn) thì
 * tô từng từ khác nhau: đỏ gạch = có trong hệ thống mà file không có, xanh = file thêm vào.
 */
function ChangedValues({ item, format }: { item: SyncField; format: ValueFormatter }) {
  const { current, fromFile } = item;
  const isPlainText =
    typeof current === "string" &&
    typeof fromFile === "string" &&
    format(item.field, current) === current &&
    format(item.field, fromFile) === fromFile;
  const diff = isPlainText ? diffWords(current, fromFile) : null;

  if (!diff) {
    return (
      <ValueGrid
        rows={[
          ["Hệ thống", show(format, item.field, current)],
          ["Trong file", <b key="v">{show(format, item.field, fromFile)}</b>],
        ]}
      />
    );
  }
  const onlySpacing = [...diff.before, ...diff.after].every((p) => p.type === "same");
  return (
    <>
      <ValueGrid
        rows={[
          ["Hệ thống", <DiffText key="c" parts={diff.before} />],
          ["Trong file", <DiffText key="f" parts={diff.after} />],
        ]}
      />
      {onlySpacing && <p className="text-xs text-text-secondary">Chỉ khác khoảng trắng hoặc xuống dòng.</p>}
    </>
  );
}

function FieldRow({
  item,
  label,
  format,
  checked,
  canApply,
  onToggle,
}: {
  item: SyncField;
  label: string;
  format: ValueFormatter;
  checked: boolean;
  canApply: boolean;
  onToggle: () => void;
}) {
  const changed = item.status === "changed";
  const chip = FIELD_CHIP[item.status];
  return (
    <SelectableRow selectable={canApply && isFieldSelectable(item)} checked={checked} onToggle={onToggle} dimmed={!changed}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-text-secondary">{label}</p>
        <Chip tone={chip.tone}>{chip.label}</Chip>
      </div>
      {changed ? (
        <ChangedValues item={item} format={format} />
      ) : (
        <p className="text-sm text-text-primary break-words">{show(format, item.field, item.current)}</p>
      )}
      {item.status === "not_found" && (
        <p className="text-xs text-text-secondary">AI không đọc được giá trị này trong file, giữ nguyên giá trị cũ.</p>
      )}
      {changed && item.needsReview && (
        <ReviewNote>Cần kiểm tra lại: giá trị khác nhiều so với hệ thống, có thể đã chọn nhầm file.</ReviewNote>
      )}
      {changed && <BlockedNote reason={item.blockedReason} />}
    </SelectableRow>
  );
}

/** Nhóm field phải áp dụng cùng nhau (vd 3 khoản tiền) — 1 checkbox cho cả nhóm */
function GroupRow({
  members,
  labels,
  format,
  checked,
  canApply,
  onToggle,
}: {
  members: SyncField[];
  labels: Record<string, string>;
  format: ValueFormatter;
  checked: boolean;
  canApply: boolean;
  onToggle: () => void;
}) {
  const changed = members.some((m) => m.status === "changed");
  const selectable = canApply && members.some(isFieldSelectable);
  const blockedReason = members.find((m) => m.status === "changed" && m.blockedReason)?.blockedReason;
  return (
    <SelectableRow selectable={selectable} checked={checked} onToggle={onToggle} dimmed={!changed}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-text-secondary">Áp dụng cùng nhau</p>
        <Chip tone={changed ? "warning" : "muted"}>{changed ? "Khác" : "Giống"}</Chip>
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-text-secondary">
            <th className="py-0.5 pr-2 text-left font-normal" />
            <th className="py-0.5 pr-2 text-right font-normal">Hệ thống</th>
            <th className="py-0.5 text-right font-normal">Trong file</th>
          </tr>
        </thead>
        <tbody>
          {members.map((m) => (
            <tr key={m.field}>
              <td className="py-0.5 pr-2 text-xs text-text-secondary">{labels[m.field] ?? m.field}</td>
              <td className="py-0.5 pr-2 text-right">{show(format, m.field, m.current)}</td>
              <td className={cn("py-0.5 text-right", m.status === "changed" && "font-semibold")}>
                {m.status === "not_found" ? "—" : show(format, m.field, m.fromFile)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <BlockedNote reason={blockedReason} />
    </SelectableRow>
  );
}

/** `8.000.000 ₫/tháng × 3 × 1 = 24.000.000 ₫` — tô đậm phần khác hệ thống */
function LineFormula({ s, highlight = [] }: { s: SyncLineSnapshot; highlight?: SyncLineField[] }) {
  const hl = (f: SyncLineField, text: string) => (highlight.includes(f) ? <b className="text-warning">{text}</b> : text);
  return (
    <span>
      {hl("unitPrice", s.unitPrice != null ? formatCurrency(s.unitPrice) : "—")}/{hl("unit", s.unit)} ×{" "}
      {hl("quantity", formatSyncNumber(s.quantity))}
      {(s.duration != null || highlight.includes("duration")) && <> × {hl("duration", formatSyncNumber(s.duration))}</>}
      {s.lineTotal != null && <> = {formatCurrency(s.lineTotal)}</>}
    </span>
  );
}

const LINE_CHIP: Record<SyncLine["status"], { tone: ChipTone; label: string }> = {
  changed: { tone: "warning", label: "Khác" },
  added: { tone: "success", label: "Thêm mới" },
  removed: { tone: "error", label: "Không có trong file" },
  unchanged: { tone: "muted", label: "Giống" },
};

function LineRow({
  line,
  checked,
  canApply,
  onToggle,
}: {
  line: SyncLine;
  checked: boolean;
  canApply: boolean;
  onToggle: () => void;
}) {
  const name = (line.current ?? line.fromFile)?.serviceName ?? "—";
  const chip = LINE_CHIP[line.status];
  return (
    <SelectableRow
      selectable={canApply && isLineSelectable(line)}
      checked={checked}
      onToggle={onToggle}
      dimmed={line.status === "unchanged"}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-sm font-medium text-text-primary">{name}</p>
        <Chip tone={chip.tone}>{chip.label}</Chip>
      </div>

      {line.status === "changed" && line.current && line.fromFile && (
        <ValueGrid
          rows={[
            ["Hệ thống", <LineFormula key="c" s={line.current} />],
            ["Trong file", <LineFormula key="f" s={line.fromFile} highlight={line.changedFields} />],
          ]}
        />
      )}
      {line.status === "unchanged" && line.current && (
        <p className="text-sm text-text-secondary">
          <LineFormula s={line.current} />
        </p>
      )}
      {line.status === "added" && line.fromFile && (
        <>
          <p className="text-sm text-text-primary">
            <LineFormula s={line.fromFile} />
          </p>
          {line.fromFile.note && <p className="text-xs text-text-secondary break-words">Ghi chú: {line.fromFile.note}</p>}
        </>
      )}
      {line.status === "removed" && line.current && (
        <>
          <p className="text-sm text-text-primary">
            <LineFormula s={line.current} />
          </p>
          {line.applicable && <p className="text-xs text-text-secondary">Tick để xóa dòng này.</p>}
        </>
      )}

      {line.needsReview && (
        <ReviewNote>
          {line.status === "removed"
            ? "Cần kiểm tra lại: dòng này có thể vẫn có trong file nhưng AI không khớp được dịch vụ."
            : "Cần kiểm tra lại: AI ghép dòng theo thứ tự, có thể ghép nhầm."}
        </ReviewNote>
      )}
      {line.status !== "unchanged" && <BlockedNote reason={line.blockedReason} />}
    </SelectableRow>
  );
}

function TotalsTable({ result, selected }: { result: RecordSyncResult; selected: Set<string> }) {
  const totals = result.totals;
  const after = computeSyncTotals(result, selected);
  if (!totals || !after) return null;
  const { current, fromFile, vatRate } = totals;
  const money = (v?: number | null) => (v == null ? "—" : formatCurrency(v));
  // Tiền bị ẩn theo vai trò thì BE bỏ key → hàng không còn số nào thì bỏ hàng, không còn hàng nào thì bỏ bảng
  const rows = (
    [
      ["Tạm tính", current.subtotal, after.subtotal, fromFile?.subtotal],
      [`VAT${vatRate != null ? ` (${vatRate}%)` : ""}`, current.taxAmount, after.taxAmount, fromFile?.taxAmount],
      ["Tổng cộng", current.totalAmount, after.totalAmount, fromFile?.totalAmount],
    ] as [string, number | undefined | null, number | undefined | null, number | undefined | null][]
  ).filter(([, cur, aft, file]) => cur != null || aft != null || file != null);
  if (!rows.length) return null;
  const fileVatDiffers = fromFile?.vatRate != null && vatRate != null && fromFile.vatRate !== vatRate;
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full text-xs">
          <thead className="bg-bg-page text-text-secondary">
            <tr>
              <th className="px-2 py-1.5 text-left font-medium" />
              <th className="px-2 py-1.5 text-right font-medium">Hiện tại</th>
              <th className="px-2 py-1.5 text-right font-medium text-primary">Sau áp dụng</th>
              <th className="px-2 py-1.5 text-right font-medium">Trong file</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, cur, aft, file], i) => (
              <tr key={label} className={cn("border-t border-border", i === rows.length - 1 && "font-semibold")}>
                <td className="whitespace-nowrap px-2 py-1.5 text-text-secondary">{label}</td>
                <td className="whitespace-nowrap px-2 py-1.5 text-right">{money(cur)}</td>
                <td className="whitespace-nowrap px-2 py-1.5 text-right text-primary">{money(aft)}</td>
                <td className="whitespace-nowrap px-2 py-1.5 text-right">{money(file)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-text-secondary">
        "Sau áp dụng" tính theo các mục đang tick, VAT theo thuế suất đang áp dụng cho bản ghi này. Hệ thống tự tính lại khi lưu.
        {fileVatDiffers && <> File ghi VAT {fromFile?.vatRate}%.</>}
      </p>
    </div>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <p className="text-xs font-medium uppercase tracking-wide text-text-secondary">{children}</p>;
}

// ─── RecordSyncDialog ─────────────────────────────────────────────────────────

export interface PreparedSyncFile {
  /** File tạm vừa upload → gửi vào route so sánh và PUT bản ghi. Không có = so với file đang gắn (lý lịch xe) */
  documentId?: string;
  fileName: string;
  sasUrl: string;
}

export interface RecordSyncDialogProps {
  title: string;
  /** File người dùng vừa chọn ở nút Thay thế / Tải lên */
  file: File;
  onClose: () => void;
  /** Chạy ngay khi mở: upload tạm (trả `documentId`), hoặc thay file luôn (lý lịch xe, kèm `fileCommitted`) */
  prepare: (file: File) => Promise<PreparedSyncFile>;
  /** Gọi route `…/sync/extract` */
  compare: (documentId?: string, signal?: AbortSignal) => Promise<RecordSyncResult>;
  /** PUT bản ghi — body gồm field đã tick (+ `documentId` khi file chưa gắn) */
  update: (body: Record<string, string | number>) => Promise<unknown>;
  /** HĐ / phụ lục: áp dụng cả dòng dịch vụ */
  lines?: { contractId: string; addendumId?: string };
  /** Sau khi áp dụng (kể cả có dòng lỗi) — invalidate query */
  onApplied: () => void;
  /** Có quyền `extract.use` (+ quyền sửa bản ghi). Không có → chỉ "Lưu file" */
  canCompare: boolean;
  fieldLabels: Record<string, string>;
  formatValue?: ValueFormatter;
  /** Dùng trong câu giới thiệu: "file hợp đồng đã ký", "file bảo hiểm"… */
  fileLabel: string;
  hasCurrentFile: boolean;
  /** File đã được thay ở bước `prepare` (lý lịch xe) → không có "Lưu file"; Đóng = giữ file mới, thông tin giữ nguyên */
  fileCommitted?: boolean;
  /** Khối thêm sau cảnh báo (HĐ: thông báo khách hàng) */
  renderExtra?: (result: RecordSyncResult) => ReactNode;
  linesTitle?: string;
  /** Giới hạn định dạng khi chọn lại file trong dialog (lý lịch xe chỉ PDF). Mặc định 5 loại */
  acceptedTypes?: Record<string, string>;
  /**
   * Kiểm định: `PUT /vehicles/{id}` với thông số xe đã tick trong khối "Bổ sung thông tin xe" (`result.vehicleFill`).
   * Không truyền → không hiện khối đó
   */
  applyVehicleFill?: (body: VehicleFillBody) => Promise<unknown>;
}

/**
 * Thay file + đồng bộ dữ liệu từ file (AI) — dùng chung HĐ, phụ lục, BBNT, hóa đơn, bảo hiểm, kiểm định, lý lịch xe.
 * Mở dialog → `prepare` file → có quyền thì tự so sánh luôn → bảng khác biệt có checkbox → Áp dụng = `applyRecordSync`
 * (PUT bản ghi → xóa / sửa / thêm dòng). Hủy thì không gọi gì (file tạm không được gắn).
 * Chỉ mount khi có file (`{file && <… />}`) nên mỗi lần mở là state mới.
 */
export function RecordSyncDialog({
  title,
  file,
  onClose,
  prepare,
  compare,
  update,
  lines,
  onApplied,
  canCompare,
  fieldLabels,
  formatValue = (_field, value) => String(value),
  fileLabel,
  hasCurrentFile,
  fileCommitted = false,
  renderExtra,
  linesTitle = "Dòng dịch vụ",
  acceptedTypes,
  applyVehicleFill,
}: RecordSyncDialogProps) {
  const [docFile, setDocFile] = useState<File | null>(null);
  const [prepared, setPrepared] = useState<PreparedSyncFile | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [result, setResult] = useState<RecordSyncResult | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Thông số xe tick trong khối "Bổ sung thông tin xe" (chỉ kiểm định) — tách khỏi `selected` vì ghi vào xe, không vào bản ghi
  const [fillSelected, setFillSelected] = useState<Set<string>>(new Set());
  // Tăng khi chọn file / đóng dialog → bỏ kết quả upload hoặc so sánh cũ về muộn (tránh gửi nhầm documentId)
  const seqRef = useRef(0);

  // Đóng / đổi file thì hủy lần so sánh đang chạy để BE dừng đọc
  const abortRef = useRef<AbortController | null>(null);

  function handleClose() {
    seqRef.current++;
    abortRef.current?.abort();
    onClose();
  }

  // Nhận id trực tiếp (không đọc state) vì lần tự chạy gọi ngay sau setPrepared. Nút đã disable khi đang chạy
  async function handleCompare(documentId?: string) {
    const seq = seqRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    setComparing(true);
    try {
      const res = await compare(documentId, controller.signal);
      if (seq !== seqRef.current) return;
      setResult(res);
      setSelected(defaultSyncSelection(res));
      setFillSelected(defaultVehicleFillSelection(res.vehicleFill));
    } catch (err) {
      if (seq !== seqRef.current) return;
      if (getApiError(err).code === "EXTRACT_DISABLED") setUnavailable(true);
      toast.error(getApiErrorMessage(err, "Không so sánh được file, vui lòng thử lại"));
    } finally {
      if (seq === seqRef.current) setComparing(false);
    }
  }

  async function handleFileChange(f: File | null) {
    // Đang áp dụng → không cho đổi file (mobile vẫn hiện ô "Thay thế file" ở tab Tài liệu)
    if (!f || apply.isPending) return;
    const seq = ++seqRef.current;
    abortRef.current?.abort();
    setDocFile(f);
    setPrepared(null);
    setResult(null);
    setSelected(new Set());
    setFillSelected(new Set());
    setComparing(false);
    setPreparing(true);
    try {
      const doc = await prepare(f);
      if (seq !== seqRef.current) return;
      setPrepared(doc);
      // Chuẩn bị xong tự so sánh luôn. Lỗi (429, AI tắt…) thì nút "So sánh bằng AI" để thử lại
      if (canCompare) void handleCompare(doc.documentId);
    } catch (err) {
      if (seq !== seqRef.current) return;
      toast.error(getApiErrorMessage(err, "Tải file lên thất bại, vui lòng thử lại"));
      // Không còn file để lưu → đóng (bấm Thay thế để chọn lại)
      handleClose();
    } finally {
      if (seq === seqRef.current) setPreparing(false);
    }
  }

  // Hoãn qua timer để không setState đồng bộ trong effect (StrictMode chạy effect 2 lần: cleanup hủy timer đầu)
  useEffect(() => {
    const id = setTimeout(() => void handleFileChange(file), 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  // Số mục sẽ ghi: field / dòng của bản ghi + thông số xe (kiểm định)
  const pickedCount =
    selected.size +
    (applyVehicleFill ? Object.keys(buildVehicleFillBody(result?.vehicleFill, fillSelected)).length : 0);

  const apply = useMutation({
    mutationFn: () =>
      applyRecordSync({
        result,
        selected,
        documentId: fileCommitted ? undefined : prepared?.documentId,
        update,
        lines,
        vehicleFill: applyVehicleFill ? { selected: fillSelected, update: applyVehicleFill } : undefined,
      }),
    onSuccess: (outcome) => {
      if (!outcome.ok) {
        toast.error(getApiErrorMessage(outcome.error, "Cập nhật thất bại"));
        // 409: MutationCache không bắt (không throw) → tự tải lại rồi đóng, không gửi lại payload cũ
        if (outcome.concurrent) {
          onApplied();
          handleClose();
        }
        return;
      }
      onApplied();
      if (outcome.failures.length > 0) {
        toast.warning(`Không áp dụng được ${outcome.failures.length} mục`, {
          duration: 12000,
          description: (
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {outcome.failures.map((f, i) => (
                <li key={i}>
                  {f.label}: {f.message}
                </li>
              ))}
            </ul>
          ),
        });
      } else {
        toast.success(pickedCount === 0 ? "Đã thay file" : "Đã cập nhật theo file");
      }
      handleClose();
    },
  });

  const fields = useMemo(() => result?.fields ?? [], [result]);
  const resultLines = result?.lineItems ?? [];
  const canApply = result ? result.canApply : true;
  const changedCount = useMemo(
    () =>
      fields.filter((f) => f.status === "changed").length +
      (result?.lineItems ?? []).filter((l) => l.status !== "unchanged").length,
    [fields, result],
  );

  const busy = apply.isPending || preparing || comparing;
  const submitLabel = apply.isPending
    ? "Đang áp dụng..."
    : preparing
      ? "Đang tải file..."
      : pickedCount > 0 || fileCommitted
        ? `Áp dụng${pickedCount > 0 ? ` (${pickedCount})` : ""}`
        : "Lưu file";
  // Phải chuẩn bị file xong mới có documentId để so sánh / gắn. File đã lưu sẵn → không tick gì thì không có gì để gửi
  const submitDisabled = busy || !canApply || !prepared || (fileCommitted && pickedCount === 0);
  const compareDisabled = busy || unavailable || !prepared;

  // Field cùng nhóm gộp thành 1 hàng, hiện ở vị trí thành viên đầu tiên
  const renderedGroups = new Set<string>();

  return (
    <MobileTwoColDialog
      open
      onOpenChange={(v) => {
        // Đang áp dụng (PUT + xóa / sửa / thêm dòng) thì không đóng được: đóng giữa chừng không hủy được các lệnh
        // ghi còn lại, người dùng lại tưởng đã hủy
        if (!v && !apply.isPending) handleClose();
      }}
      title={title}
      file={prepared ? null : docFile}
      onFileChange={handleFileChange}
      isEdit
      existingFileName={prepared?.fileName}
      existingFileUrl={prepared?.sasUrl}
      uploadLabel="Kéo thả hoặc nhấp để chọn file mới"
      acceptedTypes={acceptedTypes}
    >
      {/* Desktop: thân cuộn riêng, footer đứng yên. Mobile: cả tab cuộn, footer dính đáy */}
      <div className="scrollbar-none flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4 sm:pl-0">
        <ExtractSectionHeader
          title="Đối chiếu với file"
          action={
            canCompare && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={compareDisabled}
                onClick={() => handleCompare(prepared?.documentId)}
                className="h-7 shrink-0 gap-1.5 text-xs cursor-pointer"
              >
                {comparing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                {comparing ? "AI đang đọc..." : result ? "So sánh lại" : "So sánh bằng AI"}
              </Button>
            )
          }
        />

        {fileCommitted && prepared && (
          <p className="flex items-start gap-1.5 rounded-md bg-success-light px-3 py-2 text-xs text-success">
            <CheckCircle2 size={13} className="mt-0.5 shrink-0" />
            Đã lưu file mới làm {fileLabel}. Chọn thông tin muốn cập nhật theo file, hoặc bấm Đóng để giữ nguyên thông tin.
          </p>
        )}

        {canCompare && (preparing || comparing) ? (
          <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-border px-4 py-8 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
            <p className="text-sm font-medium text-text-primary">
              {preparing ? (fileCommitted ? "Đang lưu file…" : "Đang tải file lên…") : "AI đang đọc file và so sánh với dữ liệu"}
            </p>
            <p className="text-xs text-text-secondary">
              {preparing ? "Xong sẽ tự so sánh nội dung file với dữ liệu đang lưu." : "Có thể mất vài giây đến vài chục giây."}
            </p>
          </div>
        ) : (
          !result && (
            <p className="rounded-md bg-bg-page px-3 py-2 text-xs text-text-secondary">
              {canCompare ? (
                // Chỉ tới đây khi lần so sánh tự động lỗi
                <>
                  Chưa so sánh được file với dữ liệu đang lưu. Bấm <b>So sánh bằng AI</b> để thử lại
                  {fileCommitted ? "." : <>, hoặc <b>Lưu file</b> để chỉ dùng file này làm <b>{fileLabel}</b>, thông tin giữ nguyên.</>}
                </>
              ) : (
                <>
                  Bấm <b>Lưu file</b> sẽ dùng file này làm <b>{fileLabel}</b>
                  {hasCurrentFile ? " thay cho file hiện tại" : ""}. Thông tin đang lưu giữ nguyên.
                </>
              )}
            </p>
          )
        )}

        {result && !comparing && (
          <>
            {!result.canApply && (
              <div className="rounded-md border border-error/30 bg-error-light px-3 py-2 text-xs text-error">
                {result.blockedReason ?? "Hợp đồng đã hoàn thành hoặc đã hủy nên chỉ xem được khác biệt, không áp dụng được."}
              </div>
            )}
            {result.canApply && changedCount === 0 && (
              <p className="flex items-start gap-1.5 rounded-md bg-success-light px-3 py-2 text-xs text-success">
                <CheckCircle2 size={13} className="mt-0.5 shrink-0" />
                Không thấy khác biệt giữa file và dữ liệu đang lưu.
              </p>
            )}
            <ExtractWarnings warnings={result.extraction?.warnings ?? []} />
            {renderExtra?.(result)}

            <div className="space-y-2">
              <SectionTitle>Thông tin</SectionTitle>
              {fields.map((f) => {
                if (f.group) {
                  if (renderedGroups.has(f.group)) return null;
                  renderedGroups.add(f.group);
                  const members = groupMembers(fields, f);
                  const keys = members.filter(isFieldSelectable).map((m) => fieldKey(m.field));
                  return (
                    <GroupRow
                      key={`g-${f.group}`}
                      members={members}
                      labels={fieldLabels}
                      format={formatValue}
                      canApply={result.canApply}
                      checked={keys.length > 0 && keys.every((k) => selected.has(k))}
                      onToggle={() => setSelected((prev) => toggleSyncField(result, prev, f))}
                    />
                  );
                }
                return (
                  <FieldRow
                    key={f.field}
                    item={f}
                    label={fieldLabels[f.field] ?? f.field}
                    format={formatValue}
                    canApply={result.canApply}
                    checked={selected.has(fieldKey(f.field))}
                    onToggle={() => setSelected((prev) => toggleSyncField(result, prev, f))}
                  />
                );
              })}
            </div>

            {applyVehicleFill && (
              <VehicleFillSection
                fill={result.vehicleFill}
                selected={fillSelected}
                onChange={setFillSelected}
                disabled={apply.isPending}
                applyLabel="Áp dụng"
              />
            )}

            {result.lineItems && (
              <div className="space-y-2">
                <SectionTitle>{linesTitle}</SectionTitle>
                {resultLines.length === 0 ? (
                  <p className="text-sm text-text-secondary">Không có dòng dịch vụ ở cả hệ thống lẫn file.</p>
                ) : (
                  resultLines.map((line, i) => (
                    <LineRow
                      key={line.lineItemId != null ? `id-${line.lineItemId}` : `new-${i}`}
                      line={line}
                      canApply={result.canApply}
                      checked={selected.has(lineKey(i))}
                      onToggle={() =>
                        setSelected((prev) => {
                          const next = new Set(prev);
                          const k = lineKey(i);
                          if (next.has(k)) next.delete(k);
                          else next.add(k);
                          return next;
                        })
                      }
                    />
                  ))
                )}
              </div>
            )}

            {result.totals && (
              <div className="space-y-2">
                <SectionTitle>Tổng giá trị</SectionTitle>
                <TotalsTable result={result} selected={selected} />
              </div>
            )}
          </>
        )}
      </div>

      <div className="sticky bottom-0 flex shrink-0 items-center justify-end gap-2 border-t border-border bg-background px-5 py-4">
        <Button
          type="button"
          variant="outline"
          onClick={handleClose}
          disabled={apply.isPending}
          className="cursor-pointer"
        >
          {fileCommitted ? "Đóng" : "Hủy"}
        </Button>
        <Button type="button" disabled={submitDisabled} onClick={() => apply.mutate()} className="cursor-pointer">
          {submitLabel}
        </Button>
      </div>
    </MobileTwoColDialog>
  );
}
