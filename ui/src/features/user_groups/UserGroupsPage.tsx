import { MasterPage, type MasterConfig } from '../master_data/MasterPage'
import { master } from '../master_data/masterContracts'
import { t } from '@/lib/i18n/core'

const config: MasterConfig = {
  path: '/user-groups',
  title: t('Nhóm người dùng'),
  description: t('Các nhóm tài khoản dùng để phân quyền chức năng.'),
  manage: 'groups.manage',
  deletePermission: 'permissions.manage',
  decode: master,
  sorts: [
    { field: 'code', label: t('Mã nhóm') },
    { field: 'name', label: t('Tên nhóm') },
    { field: 'id', label: t('Thứ tự tạo') },
  ],
  fields: [
    { key: 'code', label: t('Mã nhóm') },
    { key: 'name', label: t('Tên nhóm') },
  ],
  columns: [
    ['code', t('Mã nhóm')],
    ['name', t('Tên nhóm')],
    ['userCount', t('Số người dùng'), 'count'],
  ],
}
export function UserGroupsPage() {
  return <MasterPage config={config} />
}
