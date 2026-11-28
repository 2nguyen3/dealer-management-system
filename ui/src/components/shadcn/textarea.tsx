import * as React from 'react'
import { cn } from '@/lib/utils'

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'flex field-sizing-content min-h-20 w-full rounded-[11px] border-[1.5px] border-transparent bg-muted px-3 py-2 text-[13px] font-medium shadow-none transition-[background,border-color,box-shadow] duration-150 outline-none placeholder:text-[var(--subtle)] focus-visible:border-[var(--accent-edge)] focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-ring/22 disabled:cursor-not-allowed disabled:text-[var(--subtle)] aria-invalid:border-destructive aria-invalid:ring-destructive/20',
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
