import { useState, useEffect, useRef } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { ConfirmModal } from '@/components/shared/ConfirmModal'
import { RecordAmounts, RecordCreatedBy, RecordDetailBody, RecordDetailHeader, RecordDetailRow, RecordMasterDetail } from '@/components/shared/RecordMasterDetail'
import { FileCard } from '@/components/shared/FileCard'
import { CurrencyInput } from '@/components/shared/CurrencyInput'
import { MobileTwoColDialog } from '@/components/shared/MobileTwoColDialog'
import { DocumentExtractButton } from '@/components/shared/DocumentExtractButton'
import { getAcceptanceRecords, createAcceptanceRecord, updateAcceptanceRecord, deleteAcceptanceRecord } from '@/api/contracts.api'
import { uploadDocument } from '@/api/documents.api'
import { getCompanySettings } from '@/api/company.api'
import { getServiceErrorMessage } from '@/constants/serviceErrors'
import { AcceptanceSyncDialog } from '@/pages/contracts/components/RecordFileSyncDialogs'
import { applyApiErrors, getApiErrorMessage, isConcurrentUpdateError } from '@/utils/apiError'
import { QUERY_KEYS } from '@/utils/queryKeys'
import { formatMoney, formatDate } from '@/utils/format'
import { usePermission } from '@/hooks/usePermission'
import { HIDDEN_FIELDS, HIDDEN_VALUE_MASK } from '@/constants/hiddenFields'
import { HiddenFieldsBanner } from '@/components/shared/HiddenFieldNote'
import type { AcceptanceRecord, AcceptanceAutofillFields } from '@/types/contract.types'

// ─── AcceptanceFileCard ───────────────────────────────────────────────────────
// Thay file → dialog đồng bộ (upload tạm + AI so sánh với biên bản, chọn thay đổi rồi PUT kèm documentId)
function AcceptanceFileCard({
  record,
  contractId,
  canEdit,
}: {
  record: AcceptanceRecord
  contractId: string
  canEdit: boolean
}) {
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const document = record.document
  if (!document) return <span className="text-xs text-text-disabled">Chưa có file đính kèm</span>
  return (
    <>
      <FileCard
        fileName={document.fileName}
        url={document.sasUrl}
        documentId={document.id}
        fileSize={document.fileSizeKb * 1024}
        createdAt={document.uploadedAt}
        onReplace={canEdit ? setPendingFile : undefined}
      />
      {pendingFile && (
        <AcceptanceSyncDialog
          contractId={contractId}
          record={record}
          file={pendingFile}
          onClose={() => setPendingFile(null)}
        />
      )}
    </>
  )
}

// ─── AcceptanceDialog ─────────────────────────────────────────────────────────
// Ngày trừ chuyển từ HĐ sang BBNT; không còn ngày lập / ngày thực tế
const acceptanceSchema = z.object({
  recordNumber: z.string({ error: 'Bắt buộc nhập số biên bản' }).trim().min(1, 'Bắt buộc nhập số biên bản'),
  // Tiền trước thuế / VAT / tổng: bắt buộc khi thêm — kiểm ở onSubmit. Sửa mà số tiền đang bị ẩn theo vai trò thì GET không
  // trả giá trị → ô trống, để trống = giữ nguyên (không gửi)
  subtotal: z.number({ error: 'Bắt buộc nhập tiền trước thuế' }).min(0).optional(),
  vatRatePercent: z.number({ error: 'Bắt buộc nhập % VAT' }).min(0).max(100),
  taxAmount: z.number({ error: 'Bắt buộc nhập tiền VAT' }).min(0).optional(),
  totalAmount: z.number({ error: 'Bắt buộc nhập tổng tiền' }).min(0).optional(),
  depositAmount: z.number().min(0, 'Phải >= 0').optional(),
  excludedDays: z.number().int('Phải là số nguyên').min(0, 'Phải >= 0').optional(),
  excludedReason: z.string().trim().max(500, 'Tối đa 500 ký tự').optional(),
})
  .refine(
    (d) => d.subtotal == null || d.taxAmount == null || d.totalAmount == null || Math.abs(d.subtotal + d.taxAmount - d.totalAmount) <= 1000,
    { message: 'Subtotal + VAT lệch quá 1.000₫ so với tổng tiền', path: ['totalAmount'] }
  )

type AcceptanceForm = z.infer<typeof acceptanceSchema>

function AcceptanceDialog({
  open,
  onOpenChange,
  contractId,
  editItem,
  onCreated,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  contractId: string
  editItem?: AcceptanceRecord
  /** Thêm xong → mở luôn bản ghi vừa tạo ở phần chi tiết */
  onCreated: (id?: string) => void
}) {
  const queryClient = useQueryClient()
  const isEdit = !!editItem
  const { isFieldHidden, hasPermission } = usePermission()
  const AF = HIDDEN_FIELDS.acceptanceRecords
  // Sửa mà số tiền (trước thuế / VAT / tổng) đang bị ẩn: ô trống được phép, không gửi → BE giữ nguyên
  const amountsHidden = isEdit && isFieldHidden(AF.totals)
  const [docFile, setDocFile] = useState<File | null>(null)
  const [uploadedDoc, setUploadedDoc] = useState<{ id: string; fileName: string; sasUrl: string } | null>(null)
  const [uploading, setUploading] = useState(false)
  // Tăng mỗi lần chọn file / đóng dialog → bỏ kết quả upload cũ về muộn (tránh gửi nhầm documentId)
  const uploadSeq = useRef(0)
  const [extracting, setExtracting] = useState(false)

  // GET /company-settings cần company.view — thiếu quyền thì không gọi (BE 403), VAT mặc định rơi về 8%
  const { data: companySettingsRes } = useQuery({
    queryKey: ['company-settings'],
    queryFn: getCompanySettings,
    staleTime: 5 * 60 * 1000,
    enabled: hasPermission('company.view'),
  })
  const defaultVatRate: number = companySettingsRes?.data?.[0]?.vatRate ?? 8

  function buildDefaultValues(): AcceptanceForm | Partial<AcceptanceForm> {
    if (!editItem) return { vatRatePercent: defaultVatRate, excludedReason: '' }
    return {
      recordNumber: editItem.recordNumber,
      depositAmount: editItem.depositAmount ?? undefined,
      excludedDays: editItem.excludedDays,
      excludedReason: editItem.excludedReason ?? '',
      // Field bị che trả null → ô để trống (undefined), không điền 0
      subtotal: editItem.subtotal ?? undefined,
      vatRatePercent: (editItem.subtotal ?? 0) > 0 && editItem.taxAmount != null
        ? Math.round((editItem.taxAmount / editItem.subtotal!) * 100 * 100) / 100
        : defaultVatRate,
      taxAmount: editItem.taxAmount ?? undefined,
      totalAmount: editItem.totalAmount ?? undefined,
    }
  }

  const { register, handleSubmit, control, watch, setValue, getValues, setError, reset, formState: { errors } } = useForm<AcceptanceForm>({
    resolver: zodResolver(acceptanceSchema),
    defaultValues: buildDefaultValues(),
  })

  // Dialog không unmount giữa các lần mở — reset lại form theo editItem mỗi lần open đổi sang true
  useEffect(() => {
    if (open) reset(buildDefaultValues())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editItem])

  const subtotal = watch('subtotal')
  const taxAmount = watch('taxAmount')

  // Tính lại tiền thuế khi trước thuế / % thuế ĐỔI do người dùng (vẫn sửa tay được ô Tiền thuế để làm tròn). Không dùng effect
  // theo giá trị: mở form sửa hoặc AI điền sẽ bị tính đè từ % đã làm tròn 2 số lẻ, mất số thuế đã lưu / đọc từ file
  function recalcTax() {
    const { subtotal, vatRatePercent } = getValues()
    if (subtotal === undefined || vatRatePercent === undefined || Number.isNaN(vatRatePercent)) return
    setValue('taxAmount', Math.round(subtotal * vatRatePercent) / 100, { shouldValidate: true })
  }

  // Subtotal hoặc tiền thuế đổi → tự tính lại tổng tiền (luôn auto, không cho sửa tay)
  useEffect(() => {
    if (subtotal === undefined || taxAmount === undefined) return
    setValue('totalAmount', subtotal + taxAmount, { shouldValidate: true })
  }, [subtotal, taxAmount, setValue])

  // Company settings load xong sau khi form đã mount (create mode) → cập nhật % mặc định
  useEffect(() => {
    if (!isEdit && companySettingsRes?.data?.[0]?.vatRate !== undefined) {
      setValue('vatRatePercent', companySettingsRes.data[0].vatRate)
      recalcTax()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companySettingsRes])

  function handleClose(v: boolean) {
    if (!v) {
      reset(); setDocFile(null); setUploadedDoc(null)
      uploadSeq.current++
      setExtracting(false)
      setUploading(false)
    }
    onOpenChange(v)
  }

  // Upload ngay lúc chọn file (is_temp=true) để có URL thật cho preview — thay vì blob URL cục bộ,
  // đặc biệt cần cho DOCX/XLSX vốn chỉ xem trước được qua Office Viewer (cần URL công khai truy cập được).
  async function handleFileChange(f: File | null) {
    const seq = ++uploadSeq.current
    setExtracting(false)
    setDocFile(f)
    setUploadedDoc(null)
    if (!f) {
      setUploading(false)
      return
    }
    setUploading(true)
    try {
      const doc = await uploadDocument({ file: f, doc_type: 'acceptance', is_temp: true })
      if (seq !== uploadSeq.current) return
      setUploadedDoc({ id: doc.id, fileName: doc.fileName, sasUrl: doc.sasUrl })
    } catch (err) {
      if (seq !== uploadSeq.current) return
      toast.error(getApiErrorMessage(err, 'Tải file lên thất bại, vui lòng thử lại'))
      setDocFile(null)
    } finally {
      if (seq === uploadSeq.current) setUploading(false)
    }
  }

  const mutation = useMutation({
    mutationFn: async (body: AcceptanceForm) => {
      // vatRatePercent chỉ dùng để tính taxAmount ở FE — BE không có field này
      const rest = Object.fromEntries(
        Object.entries(body).filter(([key]) => key !== 'vatRatePercent'),
      ) as Omit<AcceptanceForm, 'vatRatePercent'>
      const documentId = uploadedDoc?.id
      // Ô trống → 0. excludedReason: tạo không gửi khi trống; sửa gửi "" để xóa
      const payload = {
        ...rest,
        // Sửa mà tiền cọc trống từ lúc mở (bị ẩn / chưa có) → không gửi, đừng ghi đè bằng 0
        depositAmount: rest.depositAmount ?? (isEdit && editItem!.depositAmount == null ? undefined : 0),
        excludedDays: rest.excludedDays ?? 0,
        excludedReason: isEdit ? (rest.excludedReason ?? '') : rest.excludedReason || undefined,
        documentId,
      }
      return isEdit
        ? updateAcceptanceRecord(contractId, editItem!.id, payload)
        : createAcceptanceRecord(contractId, {
            ...payload,
            // onSubmit đã chặn thiếu số tiền khi thêm
            subtotal: payload.subtotal!,
            taxAmount: payload.taxAmount!,
            totalAmount: payload.totalAmount!,
          })
    },
    onSuccess: (res) => {
      // contracts.all là prefix của detail/acceptance-records/summary
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all })
      toast.success(isEdit ? 'Đã cập nhật biên bản' : 'Đã thêm biên bản')
      if (!isEdit) onCreated(res?.data?.id)
      handleClose(false)
    },
    onError: (err) => {
      applyApiErrors(
        err,
        setError,
        ['recordNumber', 'subtotal', 'taxAmount', 'totalAmount', 'depositAmount', 'excludedDays', 'excludedReason'],
        getServiceErrorMessage(err),
      )
      if (isConcurrentUpdateError(err)) handleClose(false)
    },
  })

  return (
    <MobileTwoColDialog
      open={open}
      onOpenChange={handleClose}
      title={isEdit ? 'Chỉnh sửa biên bản' : 'Thêm biên bản nghiệm thu'}
      file={uploadedDoc ? null : docFile}
      onFileChange={handleFileChange}
      isEdit={isEdit || !!uploadedDoc}
      existingFileName={uploadedDoc?.fileName ?? editItem?.document?.fileName}
      existingFileUrl={uploadedDoc?.sasUrl ?? editItem?.document?.sasUrl}
      uploadLabel="Kéo thả hoặc nhấp để chọn file biên bản"
    >
      <form
        id="acceptance-form"
        onSubmit={handleSubmit((d) => {
          // Để trống cả trước thuế lẫn VAT chỉ hợp lệ khi sửa mà số tiền đang bị ẩn (giữ nguyên số tiền cũ)
          const keepAmounts = amountsHidden && d.subtotal == null && d.taxAmount == null
          if (!keepAmounts) {
            if (d.subtotal == null) return setError('subtotal', { message: 'Bắt buộc nhập tiền trước thuế' })
            if (d.taxAmount == null) return setError('taxAmount', { message: 'Bắt buộc nhập tiền VAT' })
          }
          // Giữ tiền cũ: ô Tổng (bị khóa) có thể còn số tính dở → không gửi riêng nó
          mutation.mutate(keepAmounts ? { ...d, subtotal: undefined, taxAmount: undefined, totalAmount: undefined } : d)
        })}
        // Desktop bỏ padding trái để thẳng hàng với tiêu đề dialog; mobile giữ px-5
        className="flex flex-col gap-4 px-5 sm:pl-0 py-4 flex-1"
      >
        <DocumentExtractButton<AcceptanceAutofillFields>
          title="Thông tin biên bản"
          documentId={uploadedDoc?.id ?? editItem?.document?.id}
          docType="acceptance"
          disabled={uploading}
          onBusyChange={setExtracting}
          seqRef={uploadSeq}
          onExtract={(fields) => {
            if (fields.recordNumber !== undefined) setValue('recordNumber', fields.recordNumber)
            if (fields.subtotal !== undefined) setValue('subtotal', fields.subtotal)
            if (fields.taxAmount !== undefined) setValue('taxAmount', fields.taxAmount)
            if (fields.totalAmount !== undefined) setValue('totalAmount', fields.totalAmount)
            if (fields.depositAmount !== undefined) setValue('depositAmount', fields.depositAmount)
            if (fields.excludedDays !== undefined) setValue('excludedDays', fields.excludedDays)
            if (fields.excludedReason !== undefined) setValue('excludedReason', fields.excludedReason)
            if (fields.subtotal && fields.taxAmount !== undefined) {
              setValue('vatRatePercent', Math.round((fields.taxAmount / fields.subtotal) * 10000) / 100)
            }
            // File không có tiền thuế → tính từ %
            if (fields.subtotal !== undefined && fields.taxAmount === undefined) recalcTax()
          }}
        />

        {isEdit && <HiddenFieldsBanner fields={Object.values(AF)} />}

        <div className="space-y-1">
          <Label>Số biên bản <span className="text-error">*</span></Label>
          <Input {...register('recordNumber')} placeholder="BBNT-2026-001" />
          {errors.recordNumber && <p className="text-xs text-error">{errors.recordNumber.message}</p>}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label>Tổng trước thuế {!amountsHidden && <span className="text-error">*</span>}</Label>
            <Controller
              control={control}
              name="subtotal"
              render={({ field }) => (
                <CurrencyInput value={field.value} onChange={field.onChange} />
              )}
            />
            {errors.subtotal && <p className="text-xs text-error">{errors.subtotal.message}</p>}
          </div>
          <div className="space-y-1">
            <Label>Thuế suất (%) <span className="text-error">*</span></Label>
            <Input
              type="number"
              min={0}
              max={100}
              step="any"
              {...register('vatRatePercent', { valueAsNumber: true, onChange: recalcTax })}
            />
            {errors.vatRatePercent && <p className="text-xs text-error">{errors.vatRatePercent.message}</p>}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label>Tiền thuế {!amountsHidden && <span className="text-error">*</span>}</Label>
            <Controller
              control={control}
              name="taxAmount"
              render={({ field }) => (
                <CurrencyInput value={field.value} onChange={field.onChange} />
              )}
            />
            {errors.taxAmount && <p className="text-xs text-error">{errors.taxAmount.message}</p>}
          </div>
          <div className="space-y-1">
            <Label>Tổng tiền</Label>
            <Controller
              control={control}
              name="totalAmount"
              render={({ field }) => (
                <CurrencyInput value={field.value} onChange={field.onChange} disabled />
              )}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label>Số tiền đã cọc</Label>
            <Controller
              control={control}
              name="depositAmount"
              render={({ field }) => (
                <CurrencyInput value={field.value} onChange={field.onChange} placeholder="0" />
              )}
            />
            {errors.depositAmount && <p className="text-xs text-error">{errors.depositAmount.message}</p>}
          </div>
          <div className="space-y-1">
            <Label>Số ngày trừ</Label>
            <Input
              type="number"
              min={0}
              step={1}
              placeholder="0"
              {...register('excludedDays', {
                setValueAs: (v) => (v === '' || v == null ? undefined : Number(v)),
              })}
            />
            {errors.excludedDays && <p className="text-xs text-error">{errors.excludedDays.message}</p>}
          </div>
        </div>

        <div className="space-y-1">
          <Label>Lý do trừ ngày</Label>
          <Textarea rows={2} maxLength={500} className="resize-none" {...register('excludedReason')} />
          {errors.excludedReason && <p className="text-xs text-error">{errors.excludedReason.message}</p>}
        </div>
      </form>

      <div className="px-5 py-4 border-t border-border flex justify-end gap-2 shrink-0">
        <Button type="button" variant="outline" onClick={() => handleClose(false)} className="cursor-pointer">
          Hủy
        </Button>
        <Button
          type="submit"
          form="acceptance-form"
          disabled={mutation.isPending || uploading || extracting}
          className="cursor-pointer"
        >
          {mutation.isPending ? 'Đang lưu...' : uploading ? 'Đang tải file...' : 'Lưu'}
        </Button>
      </div>
    </MobileTwoColDialog>
  )
}

// ─── AcceptanceTab ────────────────────────────────────────────────────────────
interface AcceptanceTabProps {
  contractId: string
  canEdit: boolean
}

export function AcceptanceTab({ contractId, canEdit }: AcceptanceTabProps) {
  const queryClient = useQueryClient()
  // Số tiền bị ẩn theo vai trò: BE trả null → hiện ******, không hiện 0 ₫
  const { isFieldHidden } = usePermission()
  const AF = HIDDEN_FIELDS.acceptanceRecords
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<AcceptanceRecord | undefined>()
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string>()

  const { data, isLoading } = useQuery({
    queryKey: [...QUERY_KEYS.contracts.detail(contractId), 'acceptance-records'],
    queryFn: () => getAcceptanceRecords(contractId),
  })
  const records: AcceptanceRecord[] = data?.data ?? []

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAcceptanceRecord(contractId, id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all })
      toast.success('Đã xóa biên bản')
      setDeletingId(null)
    },
    onError: (err) => toast.error(getServiceErrorMessage(err)),
  })

  const openAdd = () => { setEditingItem(undefined); setDialogOpen(true) }
  const openEdit = (item: AcceptanceRecord) => { setEditingItem(item); setDialogOpen(true) }

  return (
    <>
      <RecordMasterDetail
        items={records}
        isLoading={isLoading}
        emptyText="Chưa có biên bản nghiệm thu nào"
        selectedId={selectedId}
        onSelect={setSelectedId}
        action={
          canEdit && (
            <Button variant="outline" size="sm" onClick={openAdd} className="cursor-pointer">
              <Plus size={14} />
              Thêm biên bản
            </Button>
          )
        }
        columns={[
          { header: 'Số biên bản', width: 'minmax(0,1.5fr)', cell: (item) => item.recordNumber },
          { header: 'Ngày tạo', cell: (item) => formatDate(item.createdAt) },
          { header: 'Ngày trừ', cell: (item) => (item.excludedDays > 0 ? `Trừ ${item.excludedDays} ngày` : 'Không trừ') },
          {
            header: 'Tổng tiền',
            align: 'right',
            cell: (item) => (isFieldHidden(AF.totals) ? HIDDEN_VALUE_MASK : formatMoney(item.totalAmount)),
          },
        ]}
        renderDetail={(item) => (
          <>
            <RecordDetailHeader
              title={`Biên bản số ${item.recordNumber}`}
              edit={canEdit ? { label: 'Chỉnh sửa biên bản', onClick: () => openEdit(item) } : undefined}
              remove={canEdit ? { label: 'Xóa biên bản', onClick: () => setDeletingId(item.id) } : undefined}
            />

            <RecordDetailBody
              fileLabel="File biên bản"
              file={<AcceptanceFileCard record={item} contractId={contractId} canEdit={canEdit} />}
            >
              <dl className="divide-y divide-border">
                <RecordDetailRow
                  label="Đã cọc"
                  value={isFieldHidden(AF.depositAmount) ? HIDDEN_VALUE_MASK : formatMoney(item.depositAmount)}
                />
                <RecordDetailRow label="Số ngày trừ" value={`${item.excludedDays} ngày`} />
                <RecordDetailRow label="Lý do trừ ngày" value={item.excludedReason} />
              </dl>
              <RecordAmounts
                total={isFieldHidden(AF.totals) ? HIDDEN_VALUE_MASK : formatMoney(item.totalAmount)}
                subtotal={isFieldHidden(AF.totals) ? HIDDEN_VALUE_MASK : formatMoney(item.subtotal)}
                tax={isFieldHidden(AF.totals) ? HIDDEN_VALUE_MASK : formatMoney(item.taxAmount)}
              />
              <RecordCreatedBy name={item.createdBy?.fullName} at={item.createdAt} />
            </RecordDetailBody>
          </>
        )}
      />

      <AcceptanceDialog
        open={dialogOpen}
        onOpenChange={(v) => { setDialogOpen(v); if (!v) setEditingItem(undefined) }}
        contractId={contractId}
        editItem={editingItem}
        onCreated={setSelectedId}
      />

      <ConfirmModal
        open={deletingId !== null}
        onOpenChange={(v) => { if (!v) setDeletingId(null) }}
        title="Xóa biên bản"
        description="Bạn có chắc muốn xóa biên bản nghiệm thu này?"
        variant="danger"
        confirmLabel="Xóa"
        loading={deleteMutation.isPending}
        onConfirm={() => deletingId !== null && deleteMutation.mutate(deletingId)}
      />
    </>
  )
}
