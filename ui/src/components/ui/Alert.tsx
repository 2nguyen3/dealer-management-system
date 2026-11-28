import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import {
  AlertDescription,
  AlertTitle,
  Alert as ShadcnAlert,
} from '../shadcn/alert'

export interface AlertProps {
  type?: 'error' | 'warning' | 'info' | 'success'
  title?: string
  children: ReactNode
  className?: string
}

const STYLES = {
  error:
    'border-0 bg-[var(--danger-bg)] text-foreground [&>svg]:text-destructive',
  warning:
    'border-0 bg-[var(--warning-bg)] text-foreground [&>svg]:text-warning',
  info: 'border-0 bg-info/10 text-foreground [&>svg]:text-info',
  success:
    'border-0 bg-[var(--success-bg)] text-foreground [&>svg]:text-success',
}

const ICONS = {
  error: CircleAlert,
  warning: TriangleAlert,
  info: Info,
  success: CircleCheck,
}

export function Alert({
  type = 'info',
  title,
  children,
  className = '',
}: AlertProps) {
  const Icon = ICONS[type]
  return (
    <ShadcnAlert
      className={cn(
        'alert rounded-[14px] animate-in fade-in-0 duration-150',
        `alert--${type}`,
        STYLES[type],
        className,
      )}
      role={type === 'error' ? 'alert' : 'status'}
    >
      <Icon aria-hidden="true" />
      {title && <AlertTitle>{title}</AlertTitle>}
      <AlertDescription className="text-current opacity-90">
        {children}
      </AlertDescription>
    </ShadcnAlert>
  )
}
