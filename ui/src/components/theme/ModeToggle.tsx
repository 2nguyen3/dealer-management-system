import { Laptop, Moon, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import { Button } from '@/components/shadcn/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/shadcn/popover'
import { RadioGroup, RadioGroupItem } from '@/components/shadcn/radio-group'
import { Label } from '@/components/shadcn/label'
import { Separator } from '@/components/shadcn/separator'
import { AccentColorPicker } from './AccentColorPicker'
import { t } from '@/lib/i18n/core'

export const THEME_OPTIONS = [
  { value: 'light', label: t('Sáng'), icon: Sun },
  { value: 'dark', label: t('Tối'), icon: Moon },
  { value: 'system', label: t('Theo hệ thống'), icon: Laptop },
] as const

/** Form controls live in a popover, rather than a menu with arrow-key interception. */
export function ModeToggle() {
  const { theme = 'system', setTheme } = useTheme()
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t('Đổi giao diện và màu chủ đạo')}
        >
          <Sun className="size-4 dark:hidden" />
          <Moon className="hidden size-4 dark:block" />
          <span className="dark:hidden">{t('Sáng')}</span>
          <span className="hidden dark:inline">{t('Tối')}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label={t('Đổi giao diện và màu chủ đạo')}
        className="max-h-[calc(100dvh-5rem)] w-80 overflow-y-auto rounded-[18px] bg-card"
      >
        <p className="mb-3 text-sm font-medium">{t('Chế độ')}</p>
        <RadioGroup
          value={theme}
          onValueChange={setTheme}
          aria-label={t('Chế độ')}
          className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1"
        >
          {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
            <Label
              key={value}
              className="relative flex min-h-16 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg px-1 py-2 text-center text-xs has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[[data-state=checked]]:bg-card has-[[data-state=checked]]:shadow-sm"
            >
              <RadioGroupItem
                value={value}
                className="absolute inset-0 size-full rounded-lg opacity-0"
                aria-label={label}
              />
              <Icon className="size-4" />
              {label}
            </Label>
          ))}
        </RadioGroup>
        <Separator className="my-4" />
        <p className="mb-3 text-sm font-medium">{t('Màu chủ đạo')}</p>
        <AccentColorPicker />
      </PopoverContent>
    </Popover>
  )
}
