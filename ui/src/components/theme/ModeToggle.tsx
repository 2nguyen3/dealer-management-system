import { Laptop, Moon, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import { Button } from '@/components/shadcn/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuLabel,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/shadcn/dropdown-menu'
import { isPalette, PALETTES, usePalette } from './palette'
import { t } from '@/lib/i18n/core'

export const THEME_OPTIONS = [
  { value: 'light', label: t('Sáng'), icon: Sun },
  { value: 'dark', label: t('Tối'), icon: Moon },
  { value: 'system', label: t('Theo hệ thống'), icon: Laptop },
] as const

/** shadcn "mode toggle": light / dark / system menu plus the colour palette. */
export function ModeToggle() {
  const { theme = 'system', setTheme } = useTheme()
  const [palette, setPalette] = usePalette()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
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
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuLabel>{t('Chế độ')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
          {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
            <DropdownMenuRadioItem key={value} value={value}>
              <Icon className="size-4" />
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t('Màu chủ đạo')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={palette}
          onValueChange={(value) => isPalette(value) && setPalette(value)}
        >
          {PALETTES.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value}>
              <span
                className="size-3.5 rounded-full ring-1 ring-black/10"
                style={{ background: option.swatch }}
                aria-hidden="true"
              />
              {option.label}
              <span className="ms-auto text-xs text-muted-foreground">
                {option.hint}
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
