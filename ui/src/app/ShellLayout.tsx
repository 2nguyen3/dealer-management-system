import {
  ChevronsUpDown,
  ChevronRight,
  KeyRound,
  LogOut,
  Search,
  UserRound,
} from 'lucide-react'
import { lazy, Suspense, useDeferredValue, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import {
  PageIconContext,
  PageHeaderHostContext,
  PageNavigationContext,
  PageToolsContext,
} from '@/components/blocks/pageIconContext'
import { registerGuideNavigator } from '@/components/guide/notifyNextStep'
import { PageTransition } from '@/components/motion/Motion'
import { Avatar, AvatarFallback } from '@/components/shadcn/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/shadcn/dropdown-menu'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInput,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from '@/components/shadcn/sidebar'
import { TooltipProvider } from '@/components/shadcn/tooltip'
import { ModeToggle } from '@/components/theme/ModeToggle'
import { initials } from '../features/profile/profileModel'
import { ChangePasswordModal } from '../features/authentication/ChangePasswordModal'
import { GuideButton } from '../features/guide/GuideButton'
import { FavoriteButton } from '../features/portal/FavoriteButton'
import { useAuth } from '../features/authentication/useAuth'
import {
  allowsNavigation,
  navigationGroups,
  routePermissions,
} from './navigation'
import { navigationIcons } from './navigationIcons'
import { SectionTabs } from './SectionTabs'
import { sidebarGroups } from './sidebarEntries'
import { getLocale, t } from '@/lib/i18n/core'
import { localeDirection } from '@/lib/i18n/locales'

const AssistantCompanion = lazy(() =>
  import('../features/chatbot/AssistantCompanion').then((module) => ({
    default: module.AssistantCompanion,
  })),
)

function isRouteActive(pathname: string, path: string): boolean {
  return path === '/'
    ? pathname === '/'
    : pathname === path || pathname.startsWith(`${path}/`)
}

function WorkspaceSidebar({
  onChangePassword,
  onLogout,
  isLoggingOut,
}: {
  onChangePassword: () => void
  onLogout: () => void
  isLoggingOut: boolean
}) {
  const { user, hasPermission } = useAuth()
  const { isMobile, setOpenMobile } = useSidebar()
  const { pathname } = useLocation()
  const [query, setQuery] = useState('')
  // Typing stays responsive; the menu filters on the deferred value.
  const search = useDeferredValue(query).trim().toLocaleLowerCase('vi')
  const groups = sidebarGroups(hasPermission, search)

  return (
    <Sidebar
      collapsible="icon"
      variant="floating"
      id="workspace-navigation"
      side={localeDirection(getLocale()) === 'rtl' ? 'right' : 'left'}
    >
      <SidebarHeader className="gap-4 px-3 pt-5 pb-4 group-data-[collapsible=icon]:px-2">
        <NavLink
          to="/"
          aria-label={t('Agentra - Cổng quản lý')}
          data-testid="sidebar-brand"
          className="flex min-w-0 items-center gap-3 rounded-xl py-1 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
        >
          <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white ring-1 ring-black/5 group-data-[collapsible=icon]:size-8">
            <img
              src="/assets/brand/agentra-icon.png"
              alt=""
              width={28}
              height={28}
              className="aspect-square size-7 max-w-none shrink-0 object-contain"
            />
          </span>
          <span className="grid min-w-0 leading-tight whitespace-nowrap group-data-[collapsible=icon]:hidden">
            <span className="truncate text-lg font-bold tracking-[-0.02em] text-foreground">
              Agentra
            </span>
            <span className="text-[10px] font-semibold tracking-[0.16em] text-muted-foreground">
              DMS
            </span>
          </span>
        </NavLink>
        <label className="relative group-data-[collapsible=icon]:hidden">
          <span className="sr-only">{t('Tìm chức năng')}</span>
          <Search className="pointer-events-none absolute top-1/2 start-2.5 size-4 -translate-y-1/2 text-sidebar-foreground/60" />
          <SidebarInput
            type="search"
            placeholder={t('Tìm chức năng…')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-[42px] border-transparent bg-muted ps-8 text-foreground placeholder:text-[var(--subtle)]"
          />
        </label>
      </SidebarHeader>
      <SidebarContent className="px-1 group-data-[collapsible=icon]:px-0">
        <nav aria-label={t('Điều hướng nghiệp vụ')}>
          {groups.map((group) => (
            <SidebarGroup key={group.key} className="gap-1.5 pb-3">
              <SidebarGroupLabel className="flex justify-between gap-2 text-[10px] font-bold tracking-[0.1em] text-muted-foreground uppercase">
                <span>{group.title}</span>
                <span
                  className="inline-flex size-5 items-center justify-center rounded-full bg-muted text-[10px] font-semibold tracking-normal tabular-nums"
                  aria-hidden="true"
                >
                  {group.entries.length}
                </span>
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu className="gap-1">
                  {group.entries.map((item) => {
                    const Icon = item.icon
                    return (
                      <SidebarMenuItem key={item.label}>
                        <SidebarMenuButton
                          asChild
                          isActive={item.paths.some((path) =>
                            isRouteActive(pathname, path),
                          )}
                          tooltip={item.label}
                          className="h-11 gap-3 rounded-xl px-2.5 text-[13px] font-medium transition-colors duration-150 hover:bg-muted data-[active=true]:bg-sidebar-accent data-[active=true]:font-semibold data-[active=true]:text-sidebar-accent-foreground group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:p-1!"
                        >
                          <NavLink
                            to={item.path}
                            end={item.path === '/'}
                            onClick={() => isMobile && setOpenMobile(false)}
                          >
                            {Icon && <Icon />}
                            <span className="min-w-0 flex-1 truncate">
                              {item.label}
                            </span>
                            <ChevronRight
                              className="ms-auto !size-3 !bg-transparent !p-0 opacity-40 group-data-[collapsible=icon]:hidden"
                              aria-hidden="true"
                            />
                          </NavLink>
                        </SidebarMenuButton>
                        {item.unavailable && (
                          <SidebarMenuBadge className="text-[10px] text-sidebar-foreground/60">
                            {t('Sắp có')}
                          </SidebarMenuBadge>
                        )}
                      </SidebarMenuItem>
                    )
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
          {groups.length === 0 && (
            <p
              className="px-4 py-2 text-sm text-sidebar-foreground/70"
              role="status"
            >
              {t('Không tìm thấy chức năng phù hợp.')}
            </p>
          )}
        </nav>
      </SidebarContent>
      {user && (
        <SidebarFooter className="m-2 rounded-[14px] border-t border-border bg-muted/65 p-1 group-data-[collapsible=icon]:m-0 group-data-[collapsible=icon]:rounded-none group-data-[collapsible=icon]:bg-transparent">
          <SidebarMenu>
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <SidebarMenuButton
                    size="lg"
                    aria-label={t('Tài khoản {fullName}', {
                      fullName: user.fullName,
                    })}
                    className="h-14 gap-3 rounded-xl px-2.5 data-[state=open]:bg-sidebar-accent group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:p-1!"
                  >
                    <Avatar className="size-8 rounded-lg">
                      <AvatarFallback className="rounded-lg bg-muted text-xs font-bold text-foreground">
                        {initials(user.fullName)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="grid flex-1 text-start text-sm leading-tight">
                      <span
                        className="truncate text-[13px] font-semibold text-foreground"
                        title={user.fullName}
                      >
                        {user.fullName}
                      </span>
                      <span className="truncate text-xs text-sidebar-foreground/70">
                        {user.groupName}
                      </span>
                    </span>
                    <ChevronsUpDown className="ms-auto size-4" />
                  </SidebarMenuButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  side={isMobile ? 'bottom' : 'right'}
                  align="end"
                  className="min-w-56"
                >
                  <DropdownMenuLabel className="font-normal">
                    <div className="grid text-sm leading-tight">
                      <span className="font-medium">{user.fullName}</span>
                      <span className="text-xs text-muted-foreground">
                        {user.email}
                      </span>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <NavLink
                      to="/profile"
                      onClick={() => isMobile && setOpenMobile(false)}
                    >
                      <UserRound />
                      {t('Hồ sơ cá nhân')}
                    </NavLink>
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={onChangePassword}>
                    <KeyRound />
                    {t('Đổi mật khẩu')}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    disabled={isLoggingOut}
                    onSelect={onLogout}
                  >
                    <LogOut />
                    {isLoggingOut ? t('Đang thoát…') : t('Đăng xuất')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      )}
      <SidebarRail />
    </Sidebar>
  )
}

export function ShellLayout() {
  const { logout, hasPermission } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false)
  const [logoutError, setLogoutError] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [headerHost, setHeaderHost] = useState<HTMLDivElement | null>(null)

  const current = navigationGroups
    .flatMap((group) => group.items.map((item) => ({ group, item })))
    .find(({ item }) => item.path === location.pathname)
  const pageIcon =
    location.pathname === '/profile'
      ? UserRound
      : (navigationIcons[current?.item.path ?? ''] ??
        Object.entries(navigationIcons)
          .filter(
            ([path]) => path !== '/' && isRouteActive(location.pathname, path),
          )
          .sort(([a], [b]) => b.length - a.length)[0]?.[1] ??
        null)
  const pageLabel =
    current?.item.label ??
    (location.pathname === '/profile'
      ? t('Hồ sơ cá nhân')
      : t('Không gian làm việc'))

  useEffect(() => {
    registerGuideNavigator(
      (to) => navigate(to),
      (to) =>
        allowsNavigation(
          hasPermission,
          routePermissions[to.split(/[?#]/)[0] ?? to],
        ),
    )
    return () => registerGuideNavigator(null)
  }, [navigate, hasPermission])
  const guidePath =
    current?.item.path ??
    Object.keys(navigationIcons)
      .filter((path) => isRouteActive(location.pathname, path))
      .sort((a, b) => b.length - a.length)[0] ??
    location.pathname

  const handleLogout = async () => {
    if (isLoggingOut) return
    setIsLoggingOut(true)
    setLogoutError(false)
    try {
      await logout()
      navigate('/login', { replace: true })
    } catch {
      setLogoutError(true)
    } finally {
      setIsLoggingOut(false)
    }
  }

  return (
    <TooltipProvider delayDuration={200}>
      <SidebarProvider>
        <a
          className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:start-2"
          href="#main-content"
        >
          {t('Đến nội dung chính')}
        </a>
        <WorkspaceSidebar
          onChangePassword={() => setIsPasswordModalOpen(true)}
          onLogout={() => void handleLogout()}
          isLoggingOut={isLoggingOut}
        />
        <SidebarInset className="workspace min-w-0 bg-background">
          {/* Solid (not blurred) bar: a backdrop blur would be recomputed on
              every scroll frame over long tables and charts. */}
          <header className="workspace-topbar sticky top-0 z-20 shrink-0 border-b border-border bg-card px-4 py-4 md:px-7">
            <SidebarTrigger
              className="-ms-1 [grid-area:menu]"
              aria-label={t('Mở hoặc thu gọn menu')}
            />
            <div ref={setHeaderHost} className="contents" />
            <div className="flex items-center gap-1 [grid-area:theme]">
              <ModeToggle />
            </div>
          </header>
          <main
            id="main-content"
            tabIndex={-1}
            className="shell-content mx-auto w-full max-w-[1440px] min-w-0 flex-1 outline-none"
          >
            {logoutError && (
              <p
                role="alert"
                className="mb-4 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
              >
                {t('Không thể đăng xuất. Vui lòng thử lại.')}
              </p>
            )}
            <PageIconContext.Provider value={pageIcon}>
              <PageToolsContext.Provider
                value={
                  <>
                    <GuideButton
                      key={guidePath}
                      path={guidePath}
                      title={pageLabel}
                    />
                    <FavoriteButton path={guidePath} title={pageLabel} />
                  </>
                }
              >
                <PageNavigationContext.Provider
                  value={<SectionTabs pathname={location.pathname} />}
                >
                  <PageHeaderHostContext.Provider value={headerHost}>
                    <PageTransition key={location.pathname}>
                      <Outlet />
                    </PageTransition>
                  </PageHeaderHostContext.Provider>
                </PageNavigationContext.Provider>
              </PageToolsContext.Provider>
            </PageIconContext.Provider>
          </main>
        </SidebarInset>
        <ChangePasswordModal
          isOpen={isPasswordModalOpen}
          onClose={() => setIsPasswordModalOpen(false)}
        />
        <Suspense fallback={null}>
          <AssistantCompanion />
        </Suspense>
      </SidebarProvider>
    </TooltipProvider>
  )
}
