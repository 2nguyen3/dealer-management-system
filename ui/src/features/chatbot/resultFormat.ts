import { formatDate, formatQuantity, formatVND } from '@/lib/formatters'
import { t } from '@/lib/i18n/core'
import { kindLabel, statusLabel } from '@/lib/labels'
import { columnLabels } from '../reports/display'
import type { ChatbotCell, ChatbotColumnType } from './contract'

/** Labels of table columns that the reports page does not show. */
const extraLabels: Record<string, string> = {
  wardName: t('Phường/xã'),
  typeName: t('Loại đại lý'),
  debt: t('Dư nợ hiện tại'),
  maxDebt: t('Nợ tối đa'),
  stock: t('Tồn kho hiện tại'),
  lastPurchasePrice: t('Giá nhập gần nhất'),
  sellingPrice: t('Giá bán'),
  documentCode: t('Số chứng từ'),
  kind: t('Loại chứng từ'),
  status: t('Trạng thái'),
  documentAmount: t('Tổng tiền'),
}

export function resultColumnLabel(key: string): string {
  if (Object.hasOwn(columnLabels, key)) return columnLabels[key] ?? key
  if (Object.hasOwn(extraLabels, key)) return extraLabels[key] ?? key
  return key
}

/** Keep the original result table's exact, string-based display formatting. */
export function formatResultCell(
  type: ChatbotColumnType,
  value: ChatbotCell,
): string {
  if (value === null || value === '') return '—'
  const raw = String(value)
  switch (type) {
    case 'money':
      return formatVND(raw)
    case 'quantity':
    case 'integer':
      return formatQuantity(raw)
    case 'rate':
      return `${formatQuantity(raw)} %`
    case 'date':
      return formatDate(raw)
    case 'status': {
      const label = statusLabel(raw)
      return typeof label === 'string' ? label : raw
    }
    case 'kind': {
      const label = kindLabel(raw)
      return typeof label === 'string' ? label : raw
    }
    default:
      return raw
  }
}
