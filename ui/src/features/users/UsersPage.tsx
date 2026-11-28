import { MasterPage, type MasterConfig } from '../master_data/MasterPage'
import { user } from '../master_data/masterContracts'
import { t } from '@/lib/i18n/core'

const config: MasterConfig = {
  path: '/users',
  title: t('Quản lý tài khoản'),
  description: t('Tạo tài khoản, gán nhóm quyền, khóa và đặt lại mật khẩu.'),
  manage: 'users.manage',
  decode: user,
  noDelete: true,
  passwordReset: true,
  statuses: ['ACTIVE', 'LOCKED'],
  filters: [['groupId', t('Nhóm người dùng'), { picker: 'user-groups' }]],
  sorts: [
    { field: 'fullName', label: t('Họ tên') },
    { field: 'email', label: 'Email' },
    { field: 'createdAt', label: t('Ngày tạo'), firstDirection: 'desc' },
    { field: 'id', label: t('Thứ tự tạo') },
  ],
  fields: [
    { key: 'fullName', label: t('Họ tên') },
    { key: 'email', label: 'Email', type: 'email' },
    {
      key: 'groupId',
      label: t('Nhóm người dùng'),
      type: 'catalog',
      lookup: { picker: 'user-groups' },
    },
    {
      key: 'password',
      label: t('Mật khẩu'),
      type: 'password',
      createOnly: true,
    },
    {
      key: 'status',
      label: t('Trạng thái'),
      type: 'status',
      choices: ['ACTIVE', 'LOCKED'],
    },
  ],
  columns: [
    ['fullName', t('Họ tên')],
    ['email', 'Email'],
    ['groupName', t('Nhóm')],
    ['status', t('Trạng thái'), 'status'],
  ],
}
export function UsersPage() {
  return <MasterPage config={config} />
}
