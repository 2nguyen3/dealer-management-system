import { MasterPage, type MasterConfig } from '../master_data/MasterPage'
import { product } from '../master_data/masterContracts'
import { t } from '@/lib/i18n/core'

const config: MasterConfig = {
  path: '/products',
  title: t('Danh mục mặt hàng'),
  description: t(
    'Quản lý mặt hàng và đơn vị tính; xem tồn hiện tại, giá nhập gần nhất và giá bán (giá nhập gần nhất × tỷ lệ giá bán).',
  ),
  manage: 'product.manage',
  decode: product,
  statuses: ['ACTIVE', 'INACTIVE'],
  filters: [['unitId', t('Đơn vị tính'), { options: '/units' }]],
  sorts: [
    { field: 'name', label: t('Tên mặt hàng') },
    { field: 'stock', label: t('Tồn hiện tại'), firstDirection: 'desc' },
    { field: 'sellingPrice', label: t('Giá bán'), firstDirection: 'desc' },
    { field: 'id', label: t('Thứ tự tạo') },
  ],
  fields: [
    { key: 'name', label: t('Tên mặt hàng') },
    {
      key: 'unitId',
      label: t('Đơn vị tính'),
      type: 'catalog',
      lookup: { options: '/units' },
    },
    { key: 'status', label: t('Trạng thái'), type: 'status' },
  ],
  columns: [
    ['code', t('Mã hàng')],
    ['name', t('Tên mặt hàng')],
    ['unitName', t('Đơn vị')],
    ['stock', t('Tồn hiện tại'), 'quantity'],
    ['lastPurchasePrice', t('Giá nhập gần nhất'), 'money'],
    ['sellingPrice', t('Giá bán'), 'money'],
    ['status', t('Trạng thái'), 'status'],
  ],
}

export function ProductsPage() {
  return <MasterPage config={config} />
}
