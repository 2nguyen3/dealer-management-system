import { FileStack, LayoutDashboard, Package, Store } from 'lucide-react'
import { useId, useState } from 'react'
import { allowsNavigation, routePermissions } from '../../app/navigation'
import { PageHeader } from '../../components/blocks/PageHeader'
import { Tabs, TabsList, TabsTrigger } from '../../components/shadcn/tabs'
import { Alert } from '../../components/ui/Alert'
import { t } from '../../lib/i18n/core'
import type { FunctionCode } from '../../lib/types'
import { AgenciesPage } from '../agencies/AgenciesPage'
import { useAuth } from '../authentication/useAuth'
import {
  canReadKind,
  documentKinds,
  type DocumentKind,
} from '../document_history/documentContracts'
import { DocumentList } from '../document_history/DocumentList'
import { dashboardAdmission } from './contracts'
import { DashboardOverview } from './DashboardOverview'
import { ProductAnalyticsPanel } from './ProductAnalyticsPanel'

type DashboardTab = 'overview' | 'agencies' | 'products' | 'documents'

/** Tab availability follows each source operation, not the snapshot's admission. */
export function DashboardPage() {
  const { user, allowedFunctions } = useAuth()
  const grants = new Set<string>(allowedFunctions)
  const has = (permission: FunctionCode | FunctionCode[]) =>
    Array.isArray(permission)
      ? permission.some((grant) => grants.has(grant))
      : grants.has(permission)
  const tabs = [
    {
      key: 'overview' as const,
      label: t('Tổng quan'),
      icon: LayoutDashboard,
      allowed: dashboardAdmission.some((grant) => grants.has(grant)),
    },
    {
      key: 'agencies' as const,
      label: t('Đại lý'),
      icon: Store,
      allowed: allowsNavigation(has, routePermissions['/agencies']),
    },
    {
      key: 'products' as const,
      label: t('Mặt hàng'),
      icon: Package,
      allowed: allowsNavigation(has, routePermissions['/products']),
    },
    {
      key: 'documents' as const,
      label: t('Chứng từ'),
      icon: FileStack,
      allowed: (Object.keys(documentKinds) as DocumentKind[]).some((kind) =>
        canReadKind(kind, has),
      ),
    },
  ].filter((tab) => user && tab.allowed)
  const [selected, setSelected] = useState<DashboardTab>('overview')
  const active = tabs.find((tab) => tab.key === selected)?.key ?? tabs[0]?.key
  const panelId = useId()
  const scope = `${user?.id}:${[...allowedFunctions].sort().join(',')}`
  const panelProps = {
    id: panelId,
    role: 'tabpanel',
    'aria-labelledby': `${panelId}-${active}`,
    tabIndex: 0,
    className:
      'min-w-0 space-y-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
  }
  const navigation = (
    <TabsList
      aria-label={t('Bảng điều khiển')}
      className="h-auto max-w-full flex-wrap justify-start rounded-full border bg-card p-1 shadow-xs"
    >
      {tabs.map((tab) => (
        <TabsTrigger
          key={tab.key}
          value={tab.key}
          id={`${panelId}-${tab.key}`}
          aria-controls={panelId}
          className="gap-2 rounded-full px-4 py-2 text-[13px]"
        >
          <tab.icon className="size-4" aria-hidden="true" />
          {tab.label}
        </TabsTrigger>
      ))}
    </TabsList>
  )

  return (
    <div className="space-y-4 text-[13px]">
      {active ? (
        <Tabs
          value={active}
          onValueChange={(value) => setSelected(value as DashboardTab)}
          className="gap-4"
        >
          {active === 'overview' ? (
            <DashboardOverview
              key={scope}
              navigation={navigation}
              panelProps={panelProps}
            />
          ) : (
            <>
              <PageHeader
                title={t('Bảng điều khiển')}
                eyebrow={t('Tổng quan điều hành')}
              />
              {navigation}
              <div key={`${scope}:${active}`} {...panelProps}>
                {active === 'agencies' && <AgenciesPage analytics />}
                {active === 'products' && <ProductAnalyticsPanel />}
                {active === 'documents' && (
                  <DocumentList insights actions={() => null} />
                )}
              </div>
            </>
          )}
        </Tabs>
      ) : (
        <Alert type="info">
          {t(
            'Bạn không có quyền truy cập bảng điều khiển. Liên hệ quản trị viên nếu cần được cấp quyền.',
          )}
        </Alert>
      )}
    </div>
  )
}
