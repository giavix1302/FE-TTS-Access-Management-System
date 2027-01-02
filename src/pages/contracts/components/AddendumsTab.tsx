import { isPartnerFramework } from '@/constants/contractType'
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
import { ReplaceLinesConfirm } from '@/pages/contracts/components/ReplaceLinesConfirm'
import { DatePicker } from '@/components/shared/DatePicker'
import { RecordAmounts, RecordCreatedBy, RecordDetailBody, RecordDetailHeader, RecordDetailRow, RecordMasterDetail } from '@/components/shared/RecordMasterDetail'
import { FileCard } from '@/components/shared/FileCard'
import { MobileTwoColDialog } from '@/components/shared/MobileTwoColDialog'
import { DocumentExtractButton } from '@/components/shared/DocumentExtractButton'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { getAddendums, createAddendum, updateAddendum, deleteAddendum } from '@/api/contracts.api'
import { uploadDocument } from '@/api/documents.api'
import { START_DATE_MAX, START_DATE_MIN } from '@/constants/inputLimits'
import { getServiceErrorMessage } from '@/constants/serviceErrors'
import { getContractLockedReason } from '@/constants/contractStatus'
import { useContractScope } from '@/hooks/useDataScope'
import { usePermission } from '@/hooks/usePermission'
import { HIDDEN_FIELDS, HIDDEN_VALUE_MASK } from '@/constants/hiddenFields'
import { AddendumSyncDialog } from '@/pages/contracts/components/RecordFileSyncDialogs'
import { ServiceLinesSection } from '@/pages/contracts/components/ServiceLinesTab'
import { DraftLineItems } from '@/pages/contracts/components/DraftLineItems'
import {
  applyLineItemApiErrors,
  buildLineItemsPayload,
  draftsFromExtract,
  validateLineDrafts,
  validateLineLimits,
  type LineErrors,
  type LineItemDraft,
} from '@/utils/draftLineItems'
import { applyApiErrors, getApiErrorMessage, isConcurrentUpdateError } from '@/utils/apiError'
import { QUERY_KEYS } from '@/utils/queryKeys'
import { cn } from '@/lib/utils'
import { formatDate, formatMoney, toDateOnly } from '@/utils/format'
import type {
  ContractDetail,
  Addendum,
  AddendumAutofillFields,
  ExtractedFileTotals,
} from '@/types/contract.types'

// ─── AddendumFileCard ─────────────────────────────────────────────────────────
// Thay file → dialog đồng bộ (upload tạm + AI so sánh với phụ lục, chọn thay đổi rồi PUT kèm documentId)
function AddendumFileCard({
  addendum,
  contractId,
  canEdit,
  lockedReason,
}: {
  addendum: Addendum
  contractId: string
  /** contracts.update — hiện nút Thay thế */
  canEdit: boolean
  /** HĐ đã đóng → nút Thay thế mờ + tooltip */
  lockedReason?: string
}) {
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const document = addendum.document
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
        replaceDisabledReason={lockedReason}
      />
      {pendingFile && (
        <AddendumSyncDialog
          contractId={contractId}
          record={addendum}
          file={pendingFile}
          onClose={() => setPendingFile(null)}
        />
      )}
    </>
  )
}

// ─── AddendumDialog ───────────────────────────────────────────────────────────
// Tiền phụ lục BE tự tính từ các dòng của phụ lục → form không có tiền / ngày kết thúc mới.
// Không còn loại phụ lục (BE bỏ 04/11).
// - Thêm: POST /addendums kèm lineItems[] (+ vehicles[] từng dòng) — lưu 1 lượt, lỗi 1 dòng thì không tạo gì
// - Sửa: PUT chỉ nhận số / ngày bắt đầu / nội dung / file. Dòng của phụ lục thêm-sửa-xóa riêng qua
//   /line-items kèm addendumId (LineItemDialog), xe qua /vehicles (tab Hợp đồng)
// startDate: THÊM bắt buộc (BE 400 nếu thiếu); SỬA tùy chọn nhưng không xóa về trống được (kiểm ở onSubmit theo isEdit).
// Không được trước ngày bắt đầu HĐ (ADDENDUM_START_BEFORE_CONTRACT) → DatePicker đặt minDate
const addendumSchema = z.object({
  addendumNumber: z.string({ error: 'Bắt buộc nhập số phụ lục' }).trim().min(1, 'Bắt buộc nhập số phụ lục'),
  startDate: z.string().optional(),
  content: z.string().max(2000).optional(),
})

type AddendumForm = z.infer<typeof addendumSchema>

type ExtractedLines = Required<Pick<AddendumAutofillFields, 'lineItems'>> & Pick<AddendumAutofillFields, 'fileTotals'>

// Field BE ở cấp phụ lục (camelCase, trùng tên ô form); lineItems[i].… do applyLineItemApiErrors xử lý
const ADDENDUM_ERROR_FIELDS = ['addendumNumber', 'startDate', 'content']

function AddendumDialog({
  open,
  onOpenChange,
  contractId,
  partnerFramework,
  contractStartDate,
  editItem,
  onCreated,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  contractId: string
  partnerFramework: boolean
  /** Ngày bắt đầu HĐ — mốc sớm nhất của ngày bắt đầu phụ lục */
  contractStartDate?: string
  editItem?: Addendum
  /** Thêm xong → mở luôn bản ghi vừa tạo ở phần chi tiết */
  onCreated: (id?: string) => void
}) {
  const minStartDate = contractStartDate ? toDateOnly(contractStartDate) : undefined
  const queryClient = useQueryClient()
  const isEdit = !!editItem
  const [docFile, setDocFile] = useState<File | null>(null)
  const [uploadedDoc, setUploadedDoc] = useState<{ id: string; fileName: string; sasUrl: string } | null>(null)
  const [uploading, setUploading] = useState(false)
  // Tăng mỗi lần chọn file / đóng dialog → bỏ kết quả upload cũ về muộn (tránh gửi nhầm documentId)
  const uploadSeq = useRef(0)
  const [extracting, setExtracting] = useState(false)
  // Dòng dịch vụ + xe chỉ nhập lúc thêm phụ lục
  const [lineItems, setLineItems] = useState<LineItemDraft[]>([])
  const [lineErrors, setLineErrors] = useState<LineErrors>({})
  const [fileTotals, setFileTotals] = useState<ExtractedFileTotals | null>(null)
  // Dòng AI đọc được, chờ người dùng xác nhận ghi đè các dòng đang có
  const [pendingLines, setPendingLines] = useState<ExtractedLines | null>(null)

  function buildDefaultValues(): Partial<AddendumForm> {
    if (!editItem) return {}
    return {
      addendumNumber: editItem.addendumNumber,
      startDate: editItem.startDate ? toDateOnly(editItem.startDate) : undefined,
      content: editItem.content ?? '',
    }
  }

  const { register, handleSubmit, control, reset, setValue, setError, formState: { errors } } = useForm<AddendumForm>({
    resolver: zodResolver(addendumSchema),
    defaultValues: buildDefaultValues(),
  })

  function resetLines() {
    setLineItems([])
    setLineErrors({})
    setFileTotals(null)
    setPendingLines(null)
  }

  // Dialog không unmount giữa các lần mở — reset lại form theo editItem mỗi lần open đổi sang true
  useEffect(() => {
    if (open) {
      reset(buildDefaultValues())
      resetLines()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editItem])

  function handleClose(v: boolean) {
    if (!v) {
      reset(); setDocFile(null); setUploadedDoc(null); resetLines()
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
    setFileTotals(null)
    setPendingLines(null)
    if (!f) {
      setUploading(false)
      return
    }
    setUploading(true)
    try {
      const doc = await uploadDocument({ file: f, doc_type: 'addendum', is_temp: true })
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
    mutationFn: async (body: AddendumForm) => {
      const documentId = uploadedDoc?.id
      // Sửa: ô trống = không gửi (giữ nguyên), không gửi chuỗi rỗng
      if (isEdit) return updateAddendum(contractId, editItem!.id, { ...body, startDate: body.startDate || undefined, documentId })
      return createAddendum(contractId, {
        ...body,
        startDate: body.startDate!, // đã chặn trống ở onSubmit
        documentId,
        ...(lineItems.length > 0 ? { lineItems: buildLineItemsPayload(lineItems, partnerFramework) } : {}),
      })
    },
    onSuccess: (res) => {
      // contracts.all là prefix của detail/addendums/summary → invalidate 1 lần là đủ.
      // Detail HĐ chứa cả xe (vehicles[]) → xe vừa gán cho dòng phụ lục tự được tải lại
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all })
      // Xe vừa được giữ cho phụ lục → danh sách xe (currentContract) cũng đổi
      if (!isEdit && lineItems.some((li) => li.vehicles.length > 0)) {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.vehicles.all })
      }
      toast.success(isEdit ? 'Đã cập nhật phụ lục' : 'Đã thêm phụ lục')
      if (!isEdit) onCreated(res?.data?.id)
      handleClose(false)
    },
    // Map theo code + field, không theo HTTP status — dialog giữ nguyên để sửa rồi bấm Lưu lại
    onError: (err) => {
      if (isEdit) {
        applyApiErrors(err, setError, ADDENDUM_ERROR_FIELDS, getServiceErrorMessage(err))
        if (isConcurrentUpdateError(err)) handleClose(false)
        return
      }
      const { lineErrors: nextLineErrors, mapped } = applyLineItemApiErrors(
        err,
        lineItems,
        (name, error) => setError(name as keyof AddendumForm, error),
        ADDENDUM_ERROR_FIELDS,
        queryClient,
      )
      setLineErrors(nextLineErrors)
      // Form dài, ô đỏ có thể nằm ngoài màn hình
      if (mapped) toast.error('Vui lòng kiểm tra các ô báo đỏ')
    },
  })

  function applyExtractedLines({ lineItems: extracted, fileTotals: totals }: ExtractedLines) {
    setLineItems(draftsFromExtract(extracted))
    setLineErrors({})
    // fileTotals chỉ để đối chiếu (BE tự tính lại); toàn null → coi như không có
    setFileTotals(totals && Object.values(totals).some((v) => v != null) ? totals : null)
    setPendingLines(null)
  }

  function handleExtract(fields: AddendumAutofillFields) {
    if (fields.addendumNumber !== undefined) setValue('addendumNumber', fields.addendumNumber)
    if (fields.startDate !== undefined) setValue('startDate', fields.startDate)
    if (fields.content !== undefined) setValue('content', fields.content)
    // Sửa phụ lục: PUT không nhận dòng → chỉ điền 3 ô trên
    if (isEdit) return
    const extracted = fields.lineItems ?? []
    // Giữ dòng cũ (hoặc file không có bảng giá) thì tổng trong file không khớp dòng sẽ gửi → không hiện
    setFileTotals(null)
    // Phụ lục không có bảng giá → lineItems [] : giữ nguyên các dòng người dùng đã nhập
    if (extracted.length === 0) return
    const next = { lineItems: extracted, fileTotals: fields.fileTotals }
    if (lineItems.length === 0) applyExtractedLines(next)
    else setPendingLines(next)
  }

  return (
    <MobileTwoColDialog
      open={open}
      onOpenChange={handleClose}
      title={isEdit ? 'Chỉnh sửa phụ lục' : 'Thêm phụ lục'}
      file={uploadedDoc ? null : docFile}
      onFileChange={handleFileChange}
      isEdit={isEdit || !!uploadedDoc}
      existingFileName={uploadedDoc?.fileName ?? editItem?.document?.fileName}
      existingFileUrl={uploadedDoc?.sasUrl ?? editItem?.document?.sasUrl}
      uploadLabel="Kéo thả hoặc nhấp để chọn file phụ lục"
    >
      <ReplaceLinesConfirm
        open={!!pendingLines}
        currentCount={lineItems.length}
        newCount={pendingLines?.lineItems.length ?? 0}
        onCancel={() => setPendingLines(null)}
        onConfirm={() => pendingLines && applyExtractedLines(pendingLines)}
      />
      <form
        id="addendum-form"
        onSubmit={handleSubmit((d) => {
          // Phụ lục đã có ngày bắt đầu thì không xóa về trống được (PUT không gửi = giữ nguyên)
          if (!d.startDate && (!isEdit || editItem?.startDate)) {
            setError('startDate', { message: 'Bắt buộc chọn ngày bắt đầu' })
            return
          }
          if (d.startDate && minStartDate && (toDateOnly(d.startDate) ?? '') < minStartDate) {
            setError('startDate', { message: `Không được trước ngày bắt đầu hợp đồng (${formatDate(minStartDate)})` })
            return
          }
          if (!isEdit) {
            const lineError = validateLineDrafts(lineItems)
            if (lineError) {
              toast.error(lineError)
              return
            }
            const limitErrors = validateLineLimits(lineItems)
            if (limitErrors) {
              setLineErrors(limitErrors)
              toast.error('Vui lòng kiểm tra các ô báo đỏ')
              return
            }
          }
          mutation.mutate(d)
        })}
        // Desktop bỏ padding trái để nội dung thẳng hàng với tiêu đề dialog (giống Tạo hợp đồng); mobile giữ px-5
        className="flex flex-col gap-4 px-5 sm:pl-0 py-4 flex-1"
      >
        <DocumentExtractButton<AddendumAutofillFields>
          title="Thông tin phụ lục"
          documentId={uploadedDoc?.id ?? editItem?.document?.id}
          docType="addendum"
          disabled={uploading}
          onBusyChange={setExtracting}
          seqRef={uploadSeq}
          onExtract={handleExtract}
        />

        <div className="space-y-1">
          <Label>Số phụ lục <span className="text-error">*</span></Label>
          <Input {...register('addendumNumber')} placeholder="0101-01PLHĐ/TTS-..." />
          {errors.addendumNumber && <p className="text-xs text-error">{errors.addendumNumber.message}</p>}
        </div>

        <div className="space-y-1">
          <Label>Ngày bắt đầu {(!isEdit || !!editItem?.startDate) && <span className="text-error">*</span>}</Label>
          <Controller
            control={control}
            name="startDate"
            render={({ field }) => (
              <DatePicker value={field.value} onChange={field.onChange} placeholder="Chọn ngày" minDate={minStartDate ?? START_DATE_MIN} maxDate={START_DATE_MAX} />
            )}
          />
          {errors.startDate && <p className="text-xs text-error">{errors.startDate.message}</p>}
        </div>

        <div className="space-y-1">
          <Label>Nội dung</Label>
          <Textarea rows={3} maxLength={2000} {...register('content')} />
          {errors.content && <p className="text-xs text-error">{errors.content.message}</p>}
        </div>

        {isEdit ? (
          <p className="rounded-md bg-bg-page px-3 py-2 text-xs text-text-secondary">
            Tiền phụ lục được tự tính từ các dòng dịch vụ của phụ lục, theo thuế suất lúc tạo phụ lục.
            Thêm, sửa, xóa dịch vụ và gán xe ở mục Dịch vụ & xe trong chi tiết phụ lục.
          </p>
        ) : (
          <>
            <DraftLineItems
              partnerFramework={partnerFramework}
              lineItems={lineItems}
              setLineItems={setLineItems}
              lineErrors={lineErrors}
              setLineErrors={setLineErrors}
              fileTotals={fileTotals}
              enabled={open}
              emptyHint="Chưa có dịch vụ nào — có thể bỏ trống và thêm sau khi lưu phụ lục"
            />
            <p className="rounded-md bg-bg-page px-3 py-2 text-xs text-text-secondary">
              Tiền phụ lục do hệ thống tự tính từ các dòng dịch vụ, theo thuế suất hiện tại của công ty. Phụ lục, dịch vụ và xe được lưu cùng lúc:
              một dòng lỗi thì không tạo gì.
            </p>
          </>
        )}
      </form>

      {/* Footer */}
      <div className="px-5 py-4 border-t border-border flex justify-end gap-2 shrink-0">
        <Button type="button" variant="outline" onClick={() => handleClose(false)} className="cursor-pointer">
          Hủy
        </Button>
        <Button
          type="submit"
          form="addendum-form"
          disabled={mutation.isPending || uploading || extracting}
          className="cursor-pointer"
        >
          {mutation.isPending ? 'Đang lưu...' : uploading ? 'Đang tải file...' : 'Lưu'}
        </Button>
      </div>
    </MobileTwoColDialog>
  )
}

// ─── AddendumsTab ─────────────────────────────────────────────────────────────
interface AddendumsTabProps {
  contractId: string
  /** Detail HĐ: status, ngày bắt đầu (chặn ngày bắt đầu phụ lục sớm hơn) và lineItems/vehicles cho khối Dịch vụ & xe */
  contract: ContractDetail
  canEdit: boolean
  /** VEHICLE_HAS_INCIDENTS → dẫn sang tab Sự cố */
  onGoToIncidents?: () => void
}

export function AddendumsTab({ contractId, contract, canEdit, onGoToIncidents }: AddendumsTabProps) {
  const queryClient = useQueryClient()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<Addendum | undefined>()
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string>()
  // Giữ ở đây (không theo từng phụ lục) để chuyển phụ lục vẫn ở đúng mục đang xem
  const [detailView, setDetailView] = useState<'info' | 'lines'>('info')
  const { isFieldHidden } = usePermission()
  const hideTotals = isFieldHidden(HIDDEN_FIELDS.addendums.totals)
  // Quy ước: thiếu quyền → ẩn nút; có quyền mà HĐ đã đóng → nút mờ + tooltip lý do
  const { updateScopeReason } = useContractScope(contract)
  const lockedReason = getContractLockedReason(contract.status, updateScopeReason)

  const { data, isLoading } = useQuery({
    queryKey: [...QUERY_KEYS.contracts.detail(contractId), 'addendums'],
    queryFn: () => getAddendums(contractId),
  })
  const addendums: Addendum[] = data?.data ?? []

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAddendum(contractId, id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all })
      toast.success('Đã xóa phụ lục')
      setDeletingId(null)
    },
    onError: (err) => {
      // 409 ADDENDUM_HAS_LINE_ITEMS: dữ liệu lệch (vừa có dòng mới) → đồng bộ lại
      toast.error(getServiceErrorMessage(err))
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.detail(contractId) })
      setDeletingId(null)
    },
  })

  const openAdd = () => { setEditingItem(undefined); setDialogOpen(true) }
  const openEdit = (item: Addendum) => { setEditingItem(item); setDialogOpen(true) }

  return (
    <>
      <RecordMasterDetail
        items={addendums}
        isLoading={isLoading}
        emptyText="Chưa có phụ lục nào"
        selectedId={selectedId}
        onSelect={setSelectedId}
        action={
          canEdit && (
            <AppTooltip content={lockedReason}>
              <Button variant="outline" size="sm" disabled={!!lockedReason} onClick={openAdd} className="cursor-pointer">
                <Plus size={14} />
                Thêm phụ lục
              </Button>
            </AppTooltip>
          )
        }
        columns={[
          { header: 'Số phụ lục', width: 'minmax(0,1.5fr)', cell: (item) => item.addendumNumber || 'Chưa có số phụ lục' },
          { header: 'Ngày bắt đầu', cell: (item) => (item.startDate ? formatDate(toDateOnly(item.startDate)) : '—') },
          {
            header: 'Dịch vụ / xe',
            width: 'minmax(0,1.2fr)',
            cell: (item) => {
              const lineIds = contract.lineItems.filter((li) => li.addendumId === item.id).map((li) => li.id)
              // Xe thay thế nhận lại chỗ của xe cũ nên không đếm thêm
              const vehicles = contract.vehicles.filter((cv) => lineIds.includes(cv.lineItemId) && !cv.replacesContractVehicleId)
              return `${lineIds.length} dịch vụ, ${vehicles.length} xe`
            },
          },
          {
            header: 'Tổng tiền',
            align: 'right',
            cell: (item) => (hideTotals ? HIDDEN_VALUE_MASK : formatMoney(item.totalAmount)),
          },
        ]}
        renderDetail={(item) => {
          // BE chặn xóa phụ lục còn dòng (409 ADDENDUM_HAS_LINE_ITEMS) → disable trước.
          // Đếm theo detail HĐ để khớp với khối Dịch vụ & xe bên dưới
          const lineCount = contract.lineItems.filter((li) => li.addendumId === item.id).length
          const hasLines = lineCount > 0
          return (
            <>
              <RecordDetailHeader
                title={item.addendumNumber || 'Chưa có số phụ lục'}
                edit={canEdit ? { label: 'Chỉnh sửa phụ lục', onClick: () => openEdit(item), disabledReason: lockedReason } : undefined}
                remove={
                  canEdit
                    ? {
                        label: 'Xóa phụ lục',
                        onClick: () => setDeletingId(item.id),
                        disabledReason:
                          lockedReason ?? (hasLines ? 'Phụ lục còn dòng dịch vụ, xóa các dòng trước' : undefined),
                      }
                    : undefined
                }
              />

              {/* Thông tin và dịch vụ tách 2 mục để mỗi mục vừa chiều cao card */}
              <div role="group" aria-label="Mục chi tiết" className="flex shrink-0 gap-5 border-b border-border px-5">
                {([['info', 'Thông tin'], ['lines', `Dịch vụ & xe (${lineCount})`]] as const).map(([view, label]) => (
                  <button
                    key={view}
                    type="button"
                    aria-pressed={detailView === view}
                    onClick={() => setDetailView(view)}
                    className={cn(
                      '-mb-px cursor-pointer border-b-2 border-transparent py-2.5 text-[length:var(--fs-sm)] font-medium text-text-secondary hover:text-primary',
                      detailView === view && 'border-primary text-primary',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {detailView === 'info' ? (
                <RecordDetailBody
                  fileLabel="File đính kèm"
                  file={
                    <AddendumFileCard
                      addendum={item}
                      contractId={contractId}
                      canEdit={canEdit}
                      lockedReason={lockedReason}
                    />
                  }
                >
                  <dl className="divide-y divide-border">
                    <RecordDetailRow label="Ngày bắt đầu" value={item.startDate && formatDate(toDateOnly(item.startDate))} />
                    <RecordDetailRow label="Nội dung" value={item.content} />
                  </dl>
                  <RecordAmounts
                    total={hideTotals ? HIDDEN_VALUE_MASK : formatMoney(item.totalAmount)}
                    subtotal={hideTotals ? HIDDEN_VALUE_MASK : formatMoney(item.subtotal)}
                    tax={hideTotals ? HIDDEN_VALUE_MASK : formatMoney(item.taxAmount)}
                  />
                  <RecordCreatedBy name={item.createdBy?.fullName} at={item.createdAt} />
                </RecordDetailBody>
              ) : (
                // Dùng lại đúng khối của tab Hợp đồng (có gán xe / sửa ngày xuất / xe thay thế)
                <ServiceLinesSection
                  contract={contract}
                  contractId={contractId}
                  canEdit={canEdit}
                  fill
                  addendum={item}
                  onGoToIncidents={onGoToIncidents}
                />
              )}
            </>
          )
        }}
      />

      <AddendumDialog
        open={dialogOpen}
        onOpenChange={(v) => { setDialogOpen(v); if (!v) setEditingItem(undefined) }}
        contractId={contractId}
        partnerFramework={isPartnerFramework(contract)}
        contractStartDate={contract.startDate}
        editItem={editingItem}
        onCreated={setSelectedId}
      />

      <ConfirmModal
        open={deletingId !== null}
        onOpenChange={(v) => { if (!v) setDeletingId(null) }}
        title="Xóa phụ lục"
        description="Bạn có chắc muốn xóa phụ lục này?"
        variant="danger"
        confirmLabel="Xóa"
        loading={deleteMutation.isPending}
        onConfirm={() => deletingId !== null && deleteMutation.mutate(deletingId)}
      />
    </>
  )
}
