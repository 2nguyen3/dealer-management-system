import { useId } from 'react'
import { Label } from '@/components/shadcn/label'
import { RadioGroup, RadioGroupItem } from '@/components/shadcn/radio-group'
import { Switch } from '@/components/shadcn/switch'
import { t } from '@/lib/i18n/core'
import {
  setAssistantAppearance,
  useAssistantAppearance,
  type MascotVariant,
} from './appearance'
import { PetMascot } from './PetMascot'

export function AssistantAppearancePicker({
  disabled = false,
  className = 'mt-6 border-t border-border pt-6',
}: {
  disabled?: boolean
  className?: string
}) {
  const appearance = useAssistantAppearance()
  const id = useId()
  const variants: { value: MascotVariant; label: string }[] = [
    { value: 'robot', label: t('Robot') },
    { value: 'cat', label: t('Mèo') },
    { value: 'fox', label: t('Cáo') },
    { value: 'owl', label: t('Cú') },
  ]
  return (
    <div className={`space-y-4 ${className}`}>
      <p id={`${id}-label`} className="text-sm font-medium text-foreground">
        {t('Linh vật')}
      </p>
      <RadioGroup
        value={appearance.mascot}
        onValueChange={(mascot: MascotVariant) =>
          setAssistantAppearance({ mascot })
        }
        disabled={disabled}
        aria-labelledby={`${id}-label`}
        className="grid grid-cols-[repeat(auto-fit,minmax(100px,1fr))] gap-3"
      >
        {variants.map(({ value, label }) => (
          <Label
            key={value}
            htmlFor={`${id}-${value}`}
            className="relative flex min-w-0 cursor-pointer flex-col gap-2 rounded-xl border border-border bg-card px-3 py-4 text-foreground hover:bg-muted has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-muted has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50"
          >
            <PetMascot
              variant={value}
              mood={appearance.mascot === value ? 'wave' : 'idle'}
              size={64}
              effects={appearance.effects && !disabled}
            />
            <span className="flex items-center gap-2 text-sm">
              <RadioGroupItem id={`${id}-${value}`} value={value} />
              {label}
            </span>
          </Label>
        ))}
      </RadioGroup>
      <div className="flex items-center justify-between gap-5">
        <Label htmlFor={`${id}-effects`} className="cursor-pointer">
          {t('Hiệu ứng')}
        </Label>
        <Switch
          id={`${id}-effects`}
          checked={appearance.effects}
          disabled={disabled}
          onCheckedChange={(effects) => setAssistantAppearance({ effects })}
        />
      </div>
    </div>
  )
}
