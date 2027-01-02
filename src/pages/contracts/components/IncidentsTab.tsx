import { useEffect, useState } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { CheckCircle2, Clock, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import {
  MobileSheetDialog,
  MobileSheetContent,
  MobileSheetHeader,
  MobileSheetTitle,
  MobileSheetBody,
  MobileSheetFooter,
} from '@/components/shared/MobileSheet'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { RecordCreatedBy, RecordDetailBody, RecordDetailHeader, RecordDetailRow, RecordMasterDetail } from '@/components/shared/RecordMasterDetail'
import { DatePicker } from '@/components/shared/DatePicker'
import { getIncidents, createIncident, updateIncident } from '@/api/contracts.api'
import { QUERY_KEYS } from '@/utils/queryKeys'
import { vehicleLabel } from '@/utils/partnerVehicle'
import { formatCurrency, formatDate, toDateOnly } from '@/utils/format'
import { DOWNTIME_DAYS_MAX } from '@/constants/inputLimits'
import { getServiceErrorMessage } from '@/constants/serviceErrors'
import { getContractLockedReason } from '@/constants/contractStatus'
import { usePermission } from '@/hooks/usePermission'
import { HIDDEN_FIELDS, HIDDEN_VALUE_MASK } from '@/constants/hiddenFields'
import { HiddenFieldNote } from '@/components/shared/HiddenFieldNote'
import { applyApiErrors, getApiError, getApiErrorMessage, isConcurrentUpdateError } from '@/utils/apiError'
import type { ContractStatus, ContractVehicle, CreatableIncidentType, Incident, IncidentType, ChargedTo } from '@/types/contract.types'

// ─── Constants ────────────────────────────────────────────────────────────────
const INCIDENT_TYPE_OPTIONS: { value: CreatableIncidentType; label: string }[] = [
  { value: 'replacement', label: 'Thay xe' },
  { value: 'repair_onsite', label: 'Sửa tại công trường' },
]

const INCIDENT_TYPE_CHIP: Record<IncidentType, string> = {
  breakdown: 'bg-error-light text-error',
  replacement: 'bg-accent-light text-accent',
  repair_onsite: 'bg-info-light text-info',
}

// Giữ nhãn breakdown cho dữ liệu cũ cho đến khi BE xác nhận đã đổi xong
const INCIDENT_TYPE_LABELS: Record<IncidentType, string> = {
  breakdown: 'Hư hỏng',
  replacement: 'Thay xe',
  repair_onsite: 'Sửa tại công trường',
}

// BE chỉ nhận sự cố trên lần giao đã xuất bãi và chưa trả
const canReportIncident = (cv: ContractVehicle) => !!cv.deployDate && !cv.returnDate

const CHARGED_TO_OPTIONS: { value: ChargedTo; label: string }[] = [
  { value: 'company', label: 'Công ty chịu' },
  { value: 'customer', label: 'Khách hàng chịu' },
]

// ─── IncidentDialog ───────────────────────────────────────────────────────────
// Ô số để trống = null. Không dùng kèm valueAsNumber: RHF ưu tiên nó, bỏ qua setValueAs → ô trống thành NaN, Zod chặn
const emptyToNull = (v: unknown) => (v === '' || v == null ? null : Number(v))

const incidentCreateSchema = z.object({
  contractVehicleId: z.string({ error: 'Bắt buộc chọn xe' }).min(1, 'Bắt buộc chọn xe'),
  incidentDate: z.string({ error: 'Bắt buộc chọn ngày sự cố' }).min(1, 'Bắt buộc chọn ngày sự cố'),
  incidentType: z.enum(['replacement', 'repair_onsite'], { error: 'Bắt buộc chọn loại sự cố' }),
  description: z.string({ error: 'Bắt buộc nhập mô tả' }).trim().min(1, 'Bắt buộc nhập mô tả').max(1000),
  downtimeDays: z.number().max(DOWNTIME_DAYS_MAX, `Tối đa ${DOWNTIME_DAYS_MAX} ngày`).nullable().optional(),
  costAmount: z.number().nullable().optional(),
  chargedTo: z.enum(['customer', 'company']).nullable().optional(),
  resolvedAt: z.string().nullable().optional(),
})

const incidentEditSchema = z.object({
  description: z.string({ error: 'Bắt buộc nhập mô tả' }).trim().min(1, 'Bắt buộc nhập mô tả').max(1000),
  downtimeDays: z.number().max(DOWNTIME_DAYS_MAX, `Tối đa ${DOWNTIME_DAYS_MAX} ngày`).nullable().optional(),
  costAmount: z.number().nullable().optional(),
  chargedTo: z.enum(['customer', 'company']).nullable().optional(),
  resolvedAt: z.string().nullable(),
})

type IncidentCreateForm = z.infer<typeof incidentCreateSchema>
type IncidentEditForm = z.infer<typeof incidentEditSchema>

function IncidentDialog({
  open,
  onOpenChange,
  contractId,
  contractVehicles,
  editItem,
  onCreated,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  contractId: string
  contractVehicles: ContractVehicle[]
  editItem?: Incident
  /** Thêm xong → mở luôn bản ghi vừa tạo ở phần chi tiết */
  onCreated: (id?: string) => void
}) {
  const queryClient = useQueryClient()
  const isEdit = !!editItem

  // Create form
  const createForm = useForm<IncidentCreateForm>({
    resolver: zodResolver(incidentCreateSchema),
    defaultValues: { chargedTo: null, resolvedAt: null },
  })

  // Edit form
  const editForm = useForm<IncidentEditForm>({
    resolver: zodResolver(incidentEditSchema),
  })

  // Dialog không unmount giữa các lần mở → nạp lại giá trị đang sửa, nhất là resolvedAt:
  // PUT luôn ghi đè resolvedAt, thiếu là mất đánh dấu đã xử lý
  const resetEditForm = editForm.reset
  const resetCreateForm = createForm.reset
  useEffect(() => {
    if (!open) return
    // Ghi nhận mới: dialog không unmount nên giá trị lần trước (xe, mô tả, loại, chi phí) còn nguyên → xóa sạch mỗi lần mở
    if (!editItem) {
      resetCreateForm({ chargedTo: null, resolvedAt: null })
      return
    }
    resetEditForm({
      description: editItem.description,
      downtimeDays: editItem.downtimeDays,
      costAmount: editItem.costAmount,
      chargedTo: editItem.chargedTo,
      resolvedAt: editItem.resolvedAt ?? null,
    })
  }, [open, editItem, resetEditForm, resetCreateForm])

  const mutation = useMutation({
    mutationFn: (body: IncidentCreateForm | IncidentEditForm) => {
      if (isEdit) {
        const editBody = body as IncidentEditForm
        // PUT sửa từng phần: chargedTo null = giữ nguyên → chọn "Không xác định" phải gửi "" để xóa.
        // resolvedAt là ngoại lệ: null = bỏ đánh dấu đã xử lý
        return updateIncident(contractId, editItem!.id, {
          ...editBody,
          chargedTo: editBody.chargedTo ?? '',
          resolvedAt: editBody.resolvedAt ?? null,
        })
      }
      return createIncident(contractId, body as IncidentCreateForm)
    },
    onSuccess: (res, body) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all })
      queryClient.invalidateQueries({ queryKey: [...QUERY_KEYS.contracts.detail(contractId), 'incidents'] })
      const isReplacement = !isEdit && (body as IncidentCreateForm).incidentType === 'replacement'
      toast.success(isEdit ? 'Đã cập nhật sự cố' : 'Đã ghi nhận sự cố', {
        ...(isReplacement ? { description: 'Vào mục Dịch vụ & xe, bấm Gán xe thay thế ở xe này để gán xe mới.' } : {}),
      })
      if (!isEdit) onCreated(res?.data?.id)
      onOpenChange(false)
    },
    onError: (error) => {
      // HĐ bị đóng giữa chừng (tạo + sửa sự cố đều chặn): toast message BE, đóng form, tải lại HĐ để ẩn nút
      if (getApiError(error).code === 'CONTRACT_NOT_ACTIVE') {
        toast.error(getApiErrorMessage(error))
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.all })
        onOpenChange(false)
        return
      }
      const fallback = getServiceErrorMessage(error)
      if (isEdit) applyApiErrors(error, editForm.setError, ['description', 'downtimeDays', 'costAmount'], fallback)
      else {
        applyApiErrors(
          error,
          createForm.setError,
          ['contractVehicleId', 'incidentDate', 'incidentType', 'description', 'downtimeDays', 'costAmount'],
          fallback,
        )
      }
      const { code } = getApiError(error)
      // Danh sách xe / sự cố trên màn hình đã cũ → đồng bộ lại để chọn xe khác
      if (code === 'VEHICLE_ALREADY_RETURNED' || code === 'VEHICLE_NOT_DEPLOYED' || code === 'REPLACEMENT_INCIDENT_EXISTS') {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.contracts.detail(contractId) })
      }
      if (isConcurrentUpdateError(error)) onOpenChange(false)
    },
  })

  const handleCreate = createForm.handleSubmit((d) => mutation.mutate(d))
  const handleEdit = editForm.handleSubmit((d) => {
    // BE không xóa được số đã nhập (null = giữ nguyên) → báo tại ô thay vì lưu "thành công" mà số cũ vẫn còn
    const cleared = (['downtimeDays', 'costAmount'] as const).filter(
      (f) => editItem?.[f] != null && d[f] == null,
    )
    cleared.forEach((f, i) =>
      editForm.setError(f, { message: 'Không xóa trống được, nhập 0 hoặc giá trị khác' }, { shouldFocus: i === 0 }),
    )
    if (cleared.length === 0) mutation.mutate(d)
  })

  return (
    <MobileSheetDialog open={open} onOpenChange={onOpenChange}>
      <MobileSheetContent mobileVariant="sheet" className="sm:max-w-lg">
        <MobileSheetHeader>
          <MobileSheetTitle>{isEdit ? 'Chỉnh sửa sự cố' : 'Ghi nhận sự cố'}</MobileSheetTitle>
        </MobileSheetHeader>

        {isEdit ? (
          <form onSubmit={handleEdit}>
            <MobileSheetBody>
              <div className="grid grid-cols-2 gap-4 bg-gray-50 rounded-md p-3 text-sm">
                <div>
                  <p className="text-xs text-text-secondary">Xe</p>
                  <p className="font-medium text-text-primary">
                    {vehicleLabel(editItem.contractVehicle.vehicle)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-text-secondary">Ngày sự cố</p>
                  <p className="font-medium text-text-primary">{formatDate(toDateOnly(editItem.incidentDate))}</p>
                </div>
                <div>
                  <p className="text-xs text-text-secondary">Loại sự cố</p>
                  <p className="font-medium text-text-primary">{INCIDENT_TYPE_LABELS[editItem.incidentType]}</p>
                </div>
              </div>
              <Separator />
              <div className="space-y-1">
                <Label>Mô tả <span className="text-error">*</span></Label>
                <Textarea rows={3} maxLength={1000} {...editForm.register('description')} />
                {editForm.formState.errors.description && (
                  <p className="text-xs text-error">{editForm.formState.errors.description.message}</p>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label>Số ngày dừng hoạt động</Label>
                  <Input type="number" step="0.1" min={0} {...editForm.register('downtimeDays', { setValueAs: emptyToNull })} />
                  {editForm.formState.errors.downtimeDays && (
                    <p className="text-xs text-error">{editForm.formState.errors.downtimeDays.message}</p>
                  )}
                </div>
                <div className="space-y-1">
                  <Label>Chi phí (₫)</Label>
                  <Input type="number" min={0} {...editForm.register('costAmount', { setValueAs: emptyToNull })} />
                  {editForm.formState.errors.costAmount && (
                    <p className="text-xs text-error">{editForm.formState.errors.costAmount.message}</p>
                  )}
                  {/* Chi phí bị ẩn theo vai trò: ô trống → gửi null = giữ nguyên */}
                  <HiddenFieldNote field={HIDDEN_FIELDS.incidents.costAmount} />
                </div>
              </div>
              <div className="space-y-1">
                <Label>Bên chịu chi phí</Label>
                <Controller
                  control={editForm.control}
                  name="chargedTo"
                  render={({ field }) => (
                    <Select value={field.value ?? ''} onValueChange={(v) => field.onChange(v === 'none' ? null : v)}>
                      <SelectTrigger className="cursor-pointer"><SelectValue placeholder="Không xác định" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Không xác định</SelectItem>
                        {CHARGED_TO_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
              {editItem.incidentType === 'replacement' && editItem.replacementContractVehicle && (
                <div className="space-y-1">
                  <Label>Xe thay thế (BE tự xác định)</Label>
                  <p className="rounded-md bg-gray-50 p-3 text-sm font-medium text-text-primary">
                    {vehicleLabel(editItem.replacementContractVehicle.vehicle)}
                  </p>
                </div>
              )}
              <div className="space-y-1">
                <Label>Thời điểm xử lý xong</Label>
                <Controller
                  control={editForm.control}
                  name="resolvedAt"
                  render={({ field }) => (
                    <DatePicker value={field.value ?? undefined} onChange={field.onChange} placeholder="Chưa xử lý" />
                  )}
                />
              </div>
            </MobileSheetBody>
            <MobileSheetFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="cursor-pointer">Hủy</Button>
              <Button type="submit" disabled={mutation.isPending} className="cursor-pointer">
                {mutation.isPending ? 'Đang lưu...' : 'Lưu'}
              </Button>
            </MobileSheetFooter>
          </form>
        ) : (
          <form onSubmit={handleCreate}>
            <MobileSheetBody>
              <div className="space-y-1">
                <Label>Xe <span className="text-error">*</span></Label>
                <Controller
                  control={createForm.control}
                  name="contractVehicleId"
                  render={({ field }) => (
                    <Select value={field.value ?? ''} onValueChange={field.onChange}>
                      <SelectTrigger className="cursor-pointer"><SelectValue placeholder="Chọn xe" /></SelectTrigger>
                      <SelectContent>
                        {contractVehicles.filter(canReportIncident).map((cv) => (
                          <SelectItem key={cv.id} value={cv.id}>{vehicleLabel(cv.vehicle)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                {createForm.formState.errors.contractVehicleId && (
                  <p className="text-xs text-error">{createForm.formState.errors.contractVehicleId.message}</p>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label>Ngày sự cố <span className="text-error">*</span></Label>
                  <Controller
                    control={createForm.control}
                    name="incidentDate"
                    render={({ field }) => <DatePicker value={field.value} onChange={field.onChange} />}
                  />
                  {createForm.formState.errors.incidentDate && (
                    <p className="text-xs text-error">{createForm.formState.errors.incidentDate.message}</p>
                  )}
                </div>
                <div className="space-y-1">
                  <Label>Loại sự cố <span className="text-error">*</span></Label>
                  <Controller
                    control={createForm.control}
                    name="incidentType"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger className="cursor-pointer"><SelectValue placeholder="Chọn loại" /></SelectTrigger>
                        <SelectContent>
                          {INCIDENT_TYPE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {createForm.formState.errors.incidentType && (
                    <p className="text-xs text-error">{createForm.formState.errors.incidentType.message}</p>
                  )}
                </div>
              </div>
              <div className="space-y-1">
                <Label>Mô tả <span className="text-error">*</span></Label>
                <Textarea rows={3} maxLength={1000} {...createForm.register('description')} />
                {createForm.formState.errors.description && (
                  <p className="text-xs text-error">{createForm.formState.errors.description.message}</p>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label>Số ngày dừng hoạt động</Label>
                  <Input type="number" step="0.1" min={0} {...createForm.register('downtimeDays', { setValueAs: emptyToNull })} />
                  {createForm.formState.errors.downtimeDays && (
                    <p className="text-xs text-error">{createForm.formState.errors.downtimeDays.message}</p>
                  )}
                </div>
                <div className="space-y-1">
                  <Label>Chi phí (₫)</Label>
                  <Input type="number" min={0} {...createForm.register('costAmount', { setValueAs: emptyToNull })} />
                  {createForm.formState.errors.costAmount && (
                    <p className="text-xs text-error">{createForm.formState.errors.costAmount.message}</p>
                  )}
                </div>
              </div>
              <div className="space-y-1">
                <Label>Bên chịu chi phí</Label>
                <Controller
                  control={createForm.control}
                  name="chargedTo"
                  render={({ field }) => (
                    <Select value={field.value ?? ''} onValueChange={(v) => field.onChange(v === 'none' ? null : v)}>
                      <SelectTrigger className="cursor-pointer"><SelectValue placeholder="Không xác định" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Không xác định</SelectItem>
                        {CHARGED_TO_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
              <div className="space-y-1">
                <Label>Thời điểm xử lý xong</Label>
                <Controller
                  control={createForm.control}
                  name="resolvedAt"
                  render={({ field }) => (
                    <DatePicker value={field.value ?? undefined} onChange={field.onChange} placeholder="Chưa xử lý" />
                  )}
                />
              </div>
            </MobileSheetBody>
            <MobileSheetFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="cursor-pointer">Hủy</Button>
              <Button type="submit" disabled={mutation.isPending} className="cursor-pointer">
                {mutation.isPending ? 'Đang lưu...' : 'Lưu'}
              </Button>
            </MobileSheetFooter>
          </form>
        )}
      </MobileSheetContent>
    </MobileSheetDialog>
  )
}

// ─── IncidentsTab ─────────────────────────────────────────────────────────────
const BADGE = 'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium'

function IncidentTypeBadge({ type }: { type: IncidentType }) {
  return <span className={`${BADGE} ${INCIDENT_TYPE_CHIP[type]}`}>{INCIDENT_TYPE_LABELS[type]}</span>
}

function IncidentStatusBadge({ resolvedAt }: { resolvedAt?: string }) {
  return resolvedAt ? (
    <span className={`${BADGE} bg-success-light text-success`}>
      <CheckCircle2 size={12} />
      Đã xử lý {formatDate(toDateOnly(resolvedAt))}
    </span>
  ) : (
    <span className={`${BADGE} bg-warning-light text-warning`}>
      <Clock size={12} />
      Chưa xử lý
    </span>
  )
}

interface IncidentsTabProps {
  contractId: string
  contractStatus: ContractStatus
  contractVehicles: ContractVehicle[]
  canEdit: boolean
  /** HĐ đã đóng nằm ngoài phạm vi contracts.update (useContractScope) */
  scopeReason?: string
}

export function IncidentsTab({ contractId, contractStatus, contractVehicles, canEdit, scopeReason }: IncidentsTabProps) {
  // Chi phí bị ẩn theo vai trò (contract_incidents.cost_amount): BE trả null → hiện ******, không hiện "—" như chưa nhập
  const { isFieldHidden } = usePermission()
  const hideCost = isFieldHidden(HIDDEN_FIELDS.incidents.costAmount)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<Incident | undefined>()
  const [selectedId, setSelectedId] = useState<string>()

  const { data, isLoading } = useQuery({
    queryKey: [...QUERY_KEYS.contracts.detail(contractId), 'incidents'],
    queryFn: () => getIncidents(contractId),
  })
  const incidents: Incident[] = data?.data ?? []
  const reportableVehicles = contractVehicles.filter(canReportIncident)
  // Quy ước: thiếu quyền → ẩn nút; có quyền mà HĐ đã đóng (BE chặn sự cố, CONTRACT_NOT_ACTIVE) → nút mờ + lý do
  const lockedReason = getContractLockedReason(contractStatus, scopeReason)
  const addBlockedReason =
    lockedReason ?? (reportableVehicles.length === 0 ? 'Chỉ ghi sự cố cho xe đã giao và chưa trả' : undefined)

  const openAdd = () => { setEditingItem(undefined); setDialogOpen(true) }
  const openEdit = (item: Incident) => { setEditingItem(item); setDialogOpen(true) }

  return (
    <>
      <RecordMasterDetail
        items={incidents}
        isLoading={isLoading}
        emptyText="Chưa có sự cố nào"
        selectedId={selectedId}
        onSelect={setSelectedId}
        action={
          canEdit && (
            <AppTooltip content={addBlockedReason}>
              <Button
                variant="outline"
                size="sm"
                onClick={openAdd}
                disabled={!!addBlockedReason}
                className="cursor-pointer"
              >
                <Plus size={14} />
                Ghi nhận sự cố
              </Button>
            </AppTooltip>
          )
        }
        columns={[
          { header: 'Xe', width: 'minmax(0,1.5fr)', cell: (item) => vehicleLabel(item.contractVehicle.vehicle) },
          { header: 'Loại', width: 'minmax(0,1.1fr)', cell: (item) => <IncidentTypeBadge type={item.incidentType} /> },
          { header: 'Ngày sự cố', cell: (item) => formatDate(toDateOnly(item.incidentDate)) },
          {
            header: 'Trạng thái',
            width: 'minmax(0,1.4fr)',
            cell: (item) => <IncidentStatusBadge resolvedAt={item.resolvedAt} />,
          },
        ]}
        renderDetail={(item) => (
          <>
            <RecordDetailHeader
              title={vehicleLabel(item.contractVehicle.vehicle)}
              edit={canEdit ? { label: 'Chỉnh sửa sự cố', onClick: () => openEdit(item), disabledReason: lockedReason } : undefined}
            >
              <IncidentTypeBadge type={item.incidentType} />
              <IncidentStatusBadge resolvedAt={item.resolvedAt} />
            </RecordDetailHeader>
            <RecordDetailBody>
              <dl className="divide-y divide-border">
                <RecordDetailRow label="Ngày sự cố" value={formatDate(toDateOnly(item.incidentDate))} />
                <RecordDetailRow label="Mô tả" value={item.description} />
                <RecordDetailRow
                  label="Số ngày dừng"
                  value={item.downtimeDays != null ? `${item.downtimeDays} ngày` : undefined}
                />
                <RecordDetailRow
                  label="Chi phí"
                  value={hideCost ? HIDDEN_VALUE_MASK : item.costAmount != null ? formatCurrency(item.costAmount) : undefined}
                />
                <RecordDetailRow
                  label="Bên chịu chi phí"
                  value={CHARGED_TO_OPTIONS.find((o) => o.value === item.chargedTo)?.label}
                />
                {item.replacementContractVehicle && (
                  <RecordDetailRow label="Xe thay thế" value={vehicleLabel(item.replacementContractVehicle.vehicle)} />
                )}
              </dl>
              <RecordCreatedBy name={item.createdBy?.fullName} at={item.createdAt} pinned />
            </RecordDetailBody>
          </>
        )}
      />

      <IncidentDialog
        open={dialogOpen}
        onOpenChange={(v) => { setDialogOpen(v); if (!v) setEditingItem(undefined) }}
        contractId={contractId}
        contractVehicles={contractVehicles}
        editItem={editingItem}
        onCreated={setSelectedId}
      />
    </>
  )
}
