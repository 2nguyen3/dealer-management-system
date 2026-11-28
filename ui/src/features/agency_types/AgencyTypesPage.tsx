import { MasterPage, type MasterConfig } from '../master_data/MasterPage'
import { master } from '../master_data/masterContracts'
import { t } from '@/lib/i18n/core'

const config: MasterConfig = {
  path: '/agency-types',
  title: t('Loại đại lý'),
  description: t('Phân loại đại lý và giới hạn nợ tối đa của từng loại.'),
  manage: 'agency_type.manage',
  decode: master,
  statuses: ['ACTIVE', 'INACTIVE'],
  sorts: [
    { field: 'name', label: t('Tên loại') },
    { field: 'maxDebt', label: t('Giới hạn nợ'), firstDirection: 'desc' },
    { field: 'id', label: t('Thứ tự tạo') },
  ],
  fields: [
    { key: 'code', label: t('Mã loại') },
    { key: 'name', label: t('Tên loại đại lý') },
    { key: 'maxDebt', label: t('Giới hạn nợ (VND)'), type: 'money' },
    { key: 'status', label: t('Trạng thái'), type: 'status' },
  ],
  columns: [
    ['code', t('Mã')],
    ['name', t('Tên loại')],
    ['maxDebt', t('Giới hạn nợ'), 'money'],
    ['agencyCount', t('Tổng đại lý'), 'count'],
    ['activeAgencyCount', t('Đại lý hoạt động'), 'count'],
    ['status', t('Trạng thái'), 'status'],
  ],
}
export function AgencyTypesPage() {
  return <MasterPage config={config} />
}
