import { type ChangeEvent, useLayoutEffect, useRef, useState } from "react"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

// Tiền BE lưu tối đa 2 số lẻ (đơn giá dòng, tiền VAT tự tính…)
const MAX_DECIMALS = 2

function formatThousands(digits: string): string {
  if (!digits) return ""
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".")
}

/**
 * 1234567.5 → "1.234.567,5" — phần nguyên dấu chấm hàng nghìn, phần lẻ sau dấu phẩy (vi-VN).
 * Trước đây số lẻ hiện thành "1.234.567.5" và sửa ô thì dấu "." lẻ bị bỏ → giá trị nhân 10 / 100.
 */
function formatAmount(value: number): string {
  const factor = 10 ** MAX_DECIMALS
  const rounded = Math.round(value * factor) / factor
  const [int, dec] = String(Math.abs(rounded)).split(".")
  return (rounded < 0 ? "-" : "") + formatThousands(int) + (dec ? `,${dec}` : "")
}

const countDigits = (s: string) => s.replace(/\D/g, "").length

/** Tách chuỗi hiển thị thành phần nguyên / phần lẻ (undefined = không có dấu phẩy) */
function splitAtComma(text: string): [string, string | undefined] {
  const i = text.indexOf(",")
  return i === -1 ? [text, undefined] : [text.slice(0, i), text.slice(i + 1)]
}

interface CurrencyInputProps {
  value: number | undefined
  onChange: (value: number | undefined) => void
  disabled?: boolean
  className?: string
  placeholder?: string
  id?: string
}

/**
 * Input tiền VNĐ — format dấu chấm phân cách hàng nghìn ngay khi gõ (vd: 38000000 → 38.000.000).
 * Số lẻ gõ sau dấu phẩy, tối đa 2 chữ số (vd: 98.765,36).
 */
export function CurrencyInput({
  value,
  onChange,
  disabled,
  className,
  placeholder,
  id,
}: CurrencyInputProps) {
  // Chuỗi người dùng vừa gõ, gắn với giá trị tương ứng. Cần giữ vì "1.000," hoặc "1.000,50" không suy ra được từ
  // số (1000 / 1000.5). Giá trị đổi từ ngoài (setValue tự tính thuế / tổng) → không khớp → format lại từ value,
  // nên hiển thị không lệch pha với giá trị thật.
  const [typed, setTyped] = useState<{ value: number; text: string } | null>(null)
  const display =
    value === undefined ? "" : typed && typed.value === value ? typed.text : formatAmount(value)

  const inputRef = useRef<HTMLInputElement>(null)
  // Số chữ số nằm trước con trỏ sau lần gõ gần nhất (+ con trỏ có nằm sau dấu phẩy không). Format lại (thêm/bớt
  // dấu chấm) làm React đặt con trỏ về cuối ô → sửa số ở giữa bị nhảy ra cuối. Giữ vị trí theo số chữ số
  // (không theo ký tự) rồi đặt lại sau khi render.
  const pendingCaret = useRef<{ digits: number; afterComma: boolean } | null>(null)

  // Không có deps: kể cả khi display không đổi (gõ chữ cái, xóa số 0 đầu) React vẫn ghi lại value
  // vào DOM và đẩy con trỏ về cuối.
  useLayoutEffect(() => {
    const el = inputRef.current
    const target = pendingCaret.current
    if (target === null || !el) return
    pendingCaret.current = null
    if (document.activeElement !== el) return
    let pos = 0
    let seen = 0
    while (pos < el.value.length && seen < target.digits) {
      if (/\d/.test(el.value[pos])) seen++
      pos++
    }
    // Vừa gõ dấu phẩy (chưa có số lẻ) → con trỏ phải đứng sau dấu phẩy, không phải trước
    const comma = el.value.indexOf(",")
    if (target.afterComma && comma !== -1 && pos <= comma) pos = comma + 1
    el.setSelectionRange(pos, pos)
  })

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const el = e.target
    const raw = el.value
    const caret = el.selectionStart ?? raw.length
    const [intRaw, decRaw] = splitAtComma(raw)
    let intDigits = intRaw.replace(/\D/g, "")
    let decDigits = decRaw?.replace(/\D/g, "").slice(0, MAX_DECIMALS)
    let digitsBefore = countDigits(raw.slice(0, caret))
    let afterComma = decRaw !== undefined && caret > intRaw.length

    const [shownInt, shownDec] = splitAtComma(display)
    const shownIntDigits = shownInt.replace(/\D/g, "")
    const shownDecDigits = shownDec?.replace(/\D/g, "")
    const inputType = (e.nativeEvent as InputEvent).inputType

    if (shownDec !== undefined && decRaw === undefined && countDigits(raw) === countDigits(display)) {
      // Xóa trúng dấu phẩy → bỏ phần lẻ (không gộp số lẻ vào phần nguyên: 1.000,50 thành 100.050)
      intDigits = shownIntDigits
      decDigits = undefined
      digitsBefore = shownIntDigits.length
      afterComma = false
    } else if (
      intDigits === shownIntDigits &&
      decDigits === shownDecDigits &&
      intRaw.length < shownInt.length
    ) {
      // Xóa trúng dấu chấm (chữ số không đổi) → xóa luôn chữ số cạnh nó, như ô tiền thông thường
      if (inputType === "deleteContentBackward" && digitsBefore > 0) {
        intDigits = intDigits.slice(0, digitsBefore - 1) + intDigits.slice(digitsBefore)
        digitsBefore--
      } else if (inputType === "deleteContentForward" && digitsBefore < intDigits.length) {
        intDigits = intDigits.slice(0, digitsBefore) + intDigits.slice(digitsBefore + 1)
      }
    }

    if (intDigits === "" && decDigits === undefined) {
      setTyped(null)
      pendingCaret.current = { digits: 0, afterComma: false }
      onChange(undefined)
      return
    }

    // Bỏ số 0 thừa ở đầu ("007" → "7", "000" → "0"); chỉ có phần lẻ (",5") → thêm "0" phía trước
    const intPart = intDigits === "" ? "0" : intDigits.replace(/^0+(?=\d)/, "")
    const shift = intDigits.length - intPart.length
    pendingCaret.current = { digits: Math.max(0, digitsBefore - shift), afterComma }

    const next = Number(decDigits ? `${intPart}.${decDigits}` : intPart)
    setTyped({ value: next, text: formatThousands(intPart) + (decDigits !== undefined ? `,${decDigits}` : "") })
    onChange(next)
  }

  return (
    <Input
      ref={inputRef}
      id={id}
      type="text"
      // "decimal" để bàn phím điện thoại có dấu phẩy cho số lẻ
      inputMode="decimal"
      value={display}
      onChange={handleChange}
      disabled={disabled}
      placeholder={placeholder}
      className={cn(className)}
    />
  )
}
