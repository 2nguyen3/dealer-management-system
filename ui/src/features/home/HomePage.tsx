import {
  ArrowUpRight,
  ChartColumn,
  FileText,
  LayoutDashboard,
  LayoutGrid,
  Star,
} from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { PageHeader } from '../../components/blocks/PageHeader'
import { Stagger, StaggerItem } from '../../components/motion/Motion'
import { Badge } from '../../components/shadcn/badge'
import { Button } from '../../components/shadcn/button'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemMedia,
  ItemTitle,
} from '../../components/shadcn/item'
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '../../components/shadcn/tabs'
import { EmptyState } from '../../components/ui/EmptyState'
import {
  allowsNavigation,
  navigationGroups,
  routePermissions,
} from '../../app/navigation'
import { navigationIcons } from '../../app/navigationIcons'
import { useAuth } from '../authentication/useAuth'
import { WORK_AREAS } from '../portal/catalogue'
import { FavoritesDeck } from '../portal/FavoritesDeck'
import {
  isPortalTab,
  type PortalTab,
  readPortalTab,
  writePortalTab,
} from '../portal/portalTab'
import { type FavoritesApi, useFavorites } from '../portal/useFavorites'
import { currentIntl } from '@/lib/formatters'
import { t } from '@/lib/i18n/core'
import { cn } from '@/lib/utils'

/** Cổng quản lý (Portal): favourites deck and the business-function catalogue. */
export function HomePage() {
  const { user, hasPermission } = useAuth()
  const favorites = useFavorites()
  const userId = user?.id ?? ''
  const [tab, setTab] = useState<PortalTab>(
    () =>
      readPortalTab(userId) ??
      (favorites.favorites.length > 0 ? 'favorites' : 'functions'),
  )
  const groups = WORK_AREAS.map((area) => ({
    ...area,
    items: (
      navigationGroups.find((group) => group.key === area.key)?.items ?? []
    ).filter(
      (item) =>
        !item.unavailable &&
        routePermissions[item.path] !== undefined &&
        allowsNavigation(hasPermission, routePermissions[item.path]),
    ),
  })).filter((area) => area.items.length > 0)
  const moduleCount = groups.reduce((sum, area) => sum + area.items.length, 0)
  const canDashboard = allowsNavigation(
    hasPermission,
    routePermissions['/dashboard'],
  )
  const canReports = allowsNavigation(
    hasPermission,
    routePermissions['/reports'],
  )
  const date = new Intl.DateTimeFormat(currentIntl(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date())

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('Cổng quản lý')}
        eyebrow="Agentra"
        actions={
          <>
            {canDashboard && (
              <Button asChild>
                <Link to="/dashboard">
                  <LayoutDashboard aria-hidden="true" />
                  {t('Xem tổng quan')}
                </Link>
              </Button>
            )}
            {canReports && (
              <Button asChild variant="outline">
                <Link to="/reports">
                  <ChartColumn aria-hidden="true" />
                  {t('Mở báo cáo')}
                </Link>
              </Button>
            )}
          </>
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
        <span>
          {user?.fullName} <span aria-hidden="true">·</span> {date}
        </span>
        <dl className="flex flex-wrap gap-4">
          <div className="flex gap-1.5">
            <dt>{t('Chức năng')}</dt>
            <dd className="font-semibold text-foreground">{moduleCount}</dd>
          </div>
          <div className="flex gap-1.5">
            <dt>{t('Khu vực')}</dt>
            <dd className="font-semibold text-foreground">{groups.length}</dd>
          </div>
          <div className="flex gap-1.5">
            <dt>{t('Yêu thích')}</dt>
            <dd className="font-semibold text-foreground">
              {favorites.favorites.length}
            </dd>
          </div>
        </dl>
      </div>

      <Tabs
        value={tab}
        onValueChange={(value) => {
          if (!isPortalTab(value)) return
          setTab(value)
          writePortalTab(userId, value)
        }}
      >
        <TabsList aria-label={t('Cổng quản lý')}>
          <TabsTrigger value="favorites" data-testid="portal-tab-favorites">
            <Star aria-hidden="true" />
            {t('Yêu thích')}
          </TabsTrigger>
          <TabsTrigger value="functions" data-testid="portal-tab-functions">
            <LayoutGrid aria-hidden="true" />
            {t('Chức năng nghiệp vụ')}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="favorites" className="pt-4">
          <FavoritesDeck favorites={favorites} />
        </TabsContent>
        <TabsContent value="functions" className="pt-4">
          <section className="space-y-6" aria-labelledby="home-directory-title">
            <h2 id="home-directory-title" className="text-lg font-semibold">
              {t('Nghiệp vụ')}
            </h2>
            {groups.map((area, areaIndex) => (
              <div className="space-y-3" key={area.key}>
                <div className="flex items-center gap-2">
                  <span
                    className="flex size-7 items-center justify-center rounded-lg bg-muted text-muted-foreground"
                    aria-hidden="true"
                  >
                    <area.icon className="size-3.5" />
                  </span>
                  <h3 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">
                    {area.name}
                  </h3>
                  <Badge variant="secondary" className="tabular-nums">
                    {area.items.length}
                  </Badge>
                </div>
                <Stagger
                  className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
                  delay={areaIndex * 0.06}
                  step={0.04}
                >
                  {area.items.map((item) => {
                    const Icon = navigationIcons[item.path] ?? FileText
                    return (
                      <StaggerItem key={item.path} className="relative h-full">
                        <Item
                          asChild
                          variant="outline"
                          size="sm"
                          className="group min-h-[88px] h-full flex-nowrap rounded-[18px] border-0 bg-card pe-12 shadow-[var(--card-shadow)] transition-[transform,box-shadow] duration-150 motion-safe:hover:-translate-y-px hover:shadow-[var(--card-shadow-hover)]"
                        >
                          <Link to={item.path}>
                            <ItemMedia
                              className="size-10 rounded-xl bg-muted text-muted-foreground"
                              aria-hidden="true"
                            >
                              <Icon className="size-5" />
                            </ItemMedia>
                            <ItemContent className="min-w-0 gap-0.5">
                              <ItemTitle className="w-full truncate">
                                {item.label}
                              </ItemTitle>
                            </ItemContent>
                            <ItemActions>
                              <ArrowUpRight
                                className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                                aria-hidden="true"
                              />
                            </ItemActions>
                          </Link>
                        </Item>
                        <StarToggle
                          path={item.path}
                          label={item.label}
                          favorites={favorites}
                        />
                      </StaggerItem>
                    )
                  })}
                </Stagger>
              </div>
            ))}
            {groups.length === 0 && (
              <EmptyState
                icon={<FileText className="size-6" />}
                title={t('Chưa có khu vực nghiệp vụ được cấp quyền')}
                description={t('Liên hệ quản trị viên để được cấp quyền.')}
              />
            )}
          </section>
        </TabsContent>
      </Tabs>
    </div>
  )
}

/** Star on a catalogue card; sits outside the card link (no nested controls). */
function StarToggle({
  path,
  label,
  favorites,
}: {
  path: string
  label: string
  favorites: FavoritesApi
}) {
  if (!favorites.canFavorite(path)) return null
  const active = favorites.isFavorite(path)
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="absolute end-2 top-2 size-8"
      aria-pressed={active}
      aria-label={
        active
          ? t('Bỏ {page} khỏi yêu thích', { page: label })
          : t('Thêm {page} vào yêu thích', { page: label })
      }
      onClick={() => favorites.toggle(path)}
    >
      <Star
        aria-hidden="true"
        className={cn(active && 'fill-current text-amber-500')}
      />
    </Button>
  )
}
