import { MasterPage, type MasterConfig } from '../master_data/MasterPage'
import { master } from '../master_data/masterContracts'
import { t } from '@/lib/i18n/core'

const config: MasterConfig = {
  path: '/units',
  title: t('Đơn vị tính'),
  description: t('Đơn vị dùng cho mặt hàng và cho phép nhập số lẻ hay không.'),
  manage: 'unit.manage',
  decode: master,
  statuses: ['ACTIVE', 'INACTIVE'],
  sorts: [
    { field: 'code', label: t('Mã đơn vị') },
    { field: 'name', label: t('Tên đơn vị') },
    { field: 'id', label: t('Thứ tự tạo') },
  ],
  fields: [
    { key: 'code', label: t('Mã đơn vị') },
    { key: 'name', label: t('Tên đơn vị') },
    { key: 'allowsFraction', label: t('Cho phép số lẻ'), type: 'boolean' },
    { key: 'status', label: t('Trạng thái'), type: 'status' },
  ],
  columns: [
    ['code', t('Mã')],
    ['name', t('Tên đơn vị')],
    ['allowsFraction', t('Cho phép số lẻ'), 'boolean'],
    ['productCount', t('Số mặt hàng'), 'count'],
    ['status', t('Trạng thái'), 'status'],
  ],
}
export function UnitsPage() {
  return <MasterPage config={config} />
}
