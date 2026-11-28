import {
  ArrowUpRight,
  CalendarDays,
  Check,
  KeyRound,
  LogOut,
  Mail,
  Palette,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react'
import { useTheme } from 'next-themes'
import { useState } from 'react'
import { NavLink, useNavigate } from 'react-router'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/shadcn/accordion'
import { Avatar, AvatarFallback } from '@/components/shadcn/avatar'
import { Badge } from '@/components/shadcn/badge'
import { Button } from '@/components/shadcn/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/shadcn/card'
import { Label } from '@/components/shadcn/label'
import { RadioGroup, RadioGroupItem } from '@/components/shadcn/radio-group'
import { Separator } from '@/components/shadcn/separator'
import { Switch } from '@/components/shadcn/switch'
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/shadcn/tabs'
import { THEME_OPTIONS } from '@/components/theme/ModeToggle'
import { isPalette, PALETTES, usePalette } from '@/components/theme/palette'
import { formatDate, formatDateTime } from '@/lib/formatters'
import { cn } from '@/lib/utils'
import {
  allowsNavigation,
  navigationGroups,
  routePermissions,
} from '@/app/navigation'
import { navigationIcons } from '@/app/navigationIcons'
import { ChangePasswordModal } from '../authentication/ChangePasswordModal'
import { PageHeader } from '@/components/blocks/PageHeader'
import {
  setHintsEnabled,
  useHintsEnabled,
} from '@/components/guide/preferences'
import { ASSISTANT_PERMISSIONS } from '../chatbot/contract'
import {
  setAssistantPlacement,
  useAssistantPlacement,
} from '../chatbot/preferences'
import { LanguagePicker } from '@/components/i18n/LanguagePicker'
import { useAuth } from '../authentication/useAuth'
import { initials, PERMISSION_AREAS } from './profileModel'
import { t } from '@/lib/i18n/core'

export function ProfilePage() {
  const { user, allowedFunctions, hasPermission, logout } = useAuth()
  const navigate = useNavigate()
  const { theme = 'system', setTheme } = useTheme()
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [palette, setPalette] = usePalette()
  const hints = useHintsEnabled()
  const assistant = useAssistantPlacement()
  if (!user) return null

  const granted = new Set<string>(allowedFunctions)
  const modules = navigationGroups
    .flatMap((group) => group.items)
    .filter(
      (item) =>
        !item.unavailable &&
        item.path !== '/' &&
        allowsNavigation(hasPermission, routePermissions[item.path]),
    )

  return (
    <div className="page-container mx-auto w-full max-w-6xl space-y-6">
      <PageHeader title={t('Hồ sơ cá nhân')} icon={<UserRound />} />

      <Card className="rounded-[18px] border-border bg-card py-0 shadow-none">
        <CardContent className="flex flex-col gap-6 p-6 sm:p-7 lg:flex-row lg:items-center">
          <div className="flex min-w-0 flex-1 items-start gap-4 sm:items-center sm:gap-5">
            <Avatar className="size-16 shrink-0 rounded-[18px] sm:size-20">
              <AvatarFallback className="rounded-[18px] bg-muted text-xl font-semibold text-foreground sm:text-2xl">
                {initials(user.fullName)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                  {user.fullName}
                </h2>
                <Badge
                  variant="secondary"
                  className="gap-1 rounded-full bg-muted font-normal text-foreground"
                >
                  {user.status === 'ACTIVE' ? <Check /> : <X />}
                  {user.status === 'ACTIVE'
                    ? t('Đang hoạt động')
                    : t('Đã khóa')}
                </Badge>
              </div>
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Mail className="size-4 shrink-0" aria-hidden="true" />
                <span className="break-all">{user.email}</span>
              </p>
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-2">
                  <UserRound className="size-3.5" aria-hidden="true" />
                  {user.groupName}
                </span>
                <span className="inline-flex items-center gap-2">
                  <CalendarDays className="size-3.5" aria-hidden="true" />
                  {t('Từ {createdAt}', {
                    createdAt: formatDate(user.createdAt),
                  })}
                </span>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-5 lg:border-t-0 lg:pt-0">
            <Button
              variant="outline"
              className="rounded-full"
              onClick={() => setPasswordOpen(true)}
            >
              <KeyRound /> {t('Đổi mật khẩu')}
            </Button>
            <Button
              variant="ghost"
              className="rounded-full"
              onClick={() =>
                void logout().then(() => navigate('/login', { replace: true }))
              }
            >
              <LogOut /> {t('Đăng xuất')}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="overview" className="gap-5">
        <TabsList className="max-w-full gap-1 rounded-full bg-muted p-1 group-data-[orientation=horizontal]/tabs:h-11">
          {[
            { value: 'overview', label: t('Tổng quan'), icon: UserRound },
            { value: 'permissions', label: t('Quyền hạn'), icon: ShieldCheck },
            { value: 'appearance', label: t('Giao diện'), icon: Palette },
          ].map(({ value, label, icon: Icon }) => (
            <TabsTrigger
              key={value}
              value={value}
              className="rounded-full px-3 text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-none sm:px-5 sm:text-sm dark:data-[state=active]:border-transparent dark:data-[state=active]:bg-primary dark:data-[state=active]:text-primary-foreground"
            >
              <Icon className="size-4" /> {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent
          value="overview"
          className="grid items-start gap-5 lg:grid-cols-2"
        >
          <Card className="rounded-[18px] border-border bg-card shadow-none">
            <CardHeader>
              <CardTitle>
                <h2 className="text-base">{t('Thông tin tài khoản')}</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-x-6 gap-y-6 text-sm sm:grid-cols-2">
                {[
                  [
                    t('Mã người dùng'),
                    <code key="id" className="text-xs">
                      {user.id}
                    </code>,
                  ],
                  [t('Nhóm'), `${user.groupName} · ${user.groupCode}`],
                  [t('Tạo lúc'), formatDateTime(user.createdAt)],
                  [t('Cập nhật lúc'), formatDateTime(user.updatedAt)],
                ].map(([label, value]) => (
                  <div key={String(label)} className="min-w-0 space-y-2">
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="break-words font-medium text-foreground">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
          <Card className="rounded-[18px] border-border bg-card shadow-none">
            <CardHeader>
              <CardTitle>
                <h2 className="text-base">{t('Truy cập nhanh')}</h2>
              </CardTitle>
              <CardDescription>
                {t('{count} chức năng khả dụng', { count: modules.length })}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="grid gap-2 sm:grid-cols-2">
                {modules.map((item) => {
                  const Icon = navigationIcons[item.path]
                  return (
                    <li key={item.path} className="min-w-0">
                      <NavLink
                        to={item.path}
                        className="flex min-h-11 items-center gap-3 rounded-xl bg-muted/60 px-3 py-2.5 text-sm text-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        {Icon && (
                          <Icon className="size-4 shrink-0 text-muted-foreground" />
                        )}
                        <span className="min-w-0 flex-1">{item.label}</span>
                        <ArrowUpRight
                          className="size-3.5 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      </NavLink>
                    </li>
                  )
                })}
              </ul>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="permissions">
          <Card className="rounded-[18px] border-border bg-card shadow-none">
            <CardHeader>
              <CardTitle>
                <h2 className="text-base">{t('Chi tiết quyền')}</h2>
              </CardTitle>
              <CardDescription>{user.groupName}</CardDescription>
            </CardHeader>
            <CardContent>
              <Accordion
                type="multiple"
                defaultValue={[PERMISSION_AREAS[0]!.key]}
              >
                {PERMISSION_AREAS.map((area) => {
                  const count = area.codes.filter(({ code }) =>
                    granted.has(code),
                  ).length
                  return (
                    <AccordionItem key={area.key} value={area.key}>
                      <AccordionTrigger className="gap-4 py-5 hover:no-underline">
                        <span className="flex flex-1 flex-wrap items-center justify-between gap-2">
                          <span>{area.label}</span>
                          <span className="text-xs font-normal text-muted-foreground tabular-nums">
                            {t('Quyền được cấp')} · {count}/{area.codes.length}
                          </span>
                        </span>
                      </AccordionTrigger>
                      <AccordionContent>
                        <ul className="grid gap-2 pb-2 sm:grid-cols-2">
                          {area.codes.map(({ code, label }) => {
                            const ok = granted.has(code)
                            return (
                              <li
                                key={code}
                                className={cn(
                                  'flex items-start gap-3 rounded-xl bg-muted/60 px-4 py-3',
                                  ok
                                    ? 'text-foreground'
                                    : 'text-muted-foreground',
                                )}
                                title={code}
                              >
                                {ok ? (
                                  <Check className="mt-0.5 size-4 shrink-0" />
                                ) : (
                                  <X className="mt-0.5 size-4 shrink-0" />
                                )}
                                <span className="min-w-0 space-y-1">
                                  <span
                                    className={cn(
                                      'block text-sm',
                                      !ok && 'line-through',
                                    )}
                                  >
                                    {label}
                                  </span>
                                  <code className="block text-[11px] break-all text-muted-foreground">
                                    {code}
                                  </code>
                                </span>
                              </li>
                            )
                          })}
                        </ul>
                      </AccordionContent>
                    </AccordionItem>
                  )
                })}
              </Accordion>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="appearance" className="space-y-5">
          <Card className="rounded-[18px] border-border bg-card shadow-none">
            <CardHeader>
              <CardTitle>
                <h2 className="text-base">{t('Chủ đề giao diện')}</h2>
              </CardTitle>
              <CardDescription>{t('Lưu trên trình duyệt này')}</CardDescription>
            </CardHeader>
            <CardContent>
              <RadioGroup
                value={theme}
                onValueChange={setTheme}
                className="grid gap-3 sm:grid-cols-3"
                aria-label={t('Chủ đề giao diện')}
              >
                {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
                  <Label
                    key={value}
                    htmlFor={`theme-${value}`}
                    className="flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border border-border bg-card px-4 py-4 text-foreground transition-colors hover:bg-muted has-[[data-state=checked]]:bg-muted"
                  >
                    <Icon className="size-5 text-muted-foreground" />
                    <span className="flex-1">{label}</span>
                    <RadioGroupItem id={`theme-${value}`} value={value} />
                  </Label>
                ))}
              </RadioGroup>
              <Separator className="my-6" />
              <p className="mb-4 text-sm font-medium text-foreground">
                {t('Màu chủ đạo')}
              </p>
              <RadioGroup
                value={palette}
                onValueChange={(value) => isPalette(value) && setPalette(value)}
                className="grid grid-cols-2 gap-3 sm:grid-cols-3"
                aria-label={t('Màu chủ đạo')}
              >
                {PALETTES.map((option) => (
                  <Label
                    key={option.value}
                    htmlFor={`palette-${option.value}`}
                    className="flex cursor-pointer items-center gap-3 rounded-xl border border-border bg-card p-3 text-foreground transition-colors hover:bg-muted has-[[data-state=checked]]:bg-muted sm:p-4"
                  >
                    <span
                      className="size-6 shrink-0 rounded-full"
                      style={{ background: option.swatch }}
                      aria-hidden="true"
                    />
                    <span className="grid flex-1 gap-1 leading-tight">
                      <span>{option.label}</span>
                      <span className="text-[11px] font-normal text-muted-foreground">
                        {option.hint}
                      </span>
                    </span>
                    <RadioGroupItem
                      id={`palette-${option.value}`}
                      value={option.value}
                    />
                  </Label>
                ))}
              </RadioGroup>
            </CardContent>
          </Card>
          <Card
            className="rounded-[18px] border-border bg-card shadow-none"
            data-testid="language-settings"
          >
            <CardHeader>
              <CardTitle>
                <h2 className="text-base">{t('Ngôn ngữ giao diện')}</h2>
              </CardTitle>
              <CardDescription>{t('Lưu trên trình duyệt này')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <LanguagePicker />
              <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
                {t(
                  'Chỉ chữ của phần mềm đổi theo ngôn ngữ. Dữ liệu nghiệp vụ như tên hàng hóa, tên đại lý, phường/xã, ghi chú và mã chứng từ luôn giữ nguyên tiếng Việt; tiền luôn tính bằng đồng (₫).',
                )}
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-[18px] border-border bg-card shadow-none">
            <CardHeader>
              <CardTitle>
                <h2 className="text-base">{t('Hướng dẫn thao tác')}</h2>
              </CardTitle>
              <CardDescription>{t('Lưu trên trình duyệt này')}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-start justify-between gap-5">
                <Label
                  htmlFor="next-step-hints"
                  className="grid max-w-3xl cursor-pointer gap-2 leading-snug"
                >
                  <span>{t('Hiện gợi ý bước tiếp theo')}</span>
                  <span className="text-sm leading-relaxed font-normal text-muted-foreground">
                    {t(
                      'Sau mỗi thao tác thành công, góc dưới màn hình hiện vài giây bước cần làm tiếp và nút Mở.',
                    )}
                  </span>
                </Label>
                <Switch
                  id="next-step-hints"
                  checked={hints}
                  onCheckedChange={(checked) => setHintsEnabled(checked)}
                />
              </div>
              {hasPermission(ASSISTANT_PERMISSIONS) && (
                <div className="mt-6 flex items-start justify-between gap-5 border-t border-border pt-6">
                  <Label
                    htmlFor="assistant-companion"
                    className="grid max-w-3xl cursor-pointer gap-2 leading-snug"
                  >
                    <span>{t('Hiện trợ lý ảo')}</span>
                    <span className="text-sm leading-relaxed font-normal text-muted-foreground">
                      {t(
                        'Trợ lý nằm ở góc màn hình, kéo để đổi chỗ và bấm vào để hỏi về công nợ, tồn kho, doanh số.',
                      )}
                    </span>
                  </Label>
                  <Switch
                    id="assistant-companion"
                    checked={!assistant.hidden}
                    onCheckedChange={(checked) =>
                      setAssistantPlacement({ hidden: !checked })
                    }
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      <ChangePasswordModal
        isOpen={passwordOpen}
        onClose={() => setPasswordOpen(false)}
      />
    </div>
  )
}
