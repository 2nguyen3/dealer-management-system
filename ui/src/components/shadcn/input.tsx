import * as React from 'react'
import { cn } from '@/lib/utils'

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'h-[42px] w-full min-w-0 rounded-[11px] border-[1.5px] border-transparent bg-muted px-3 py-1 text-[13px] font-medium shadow-none transition-[background,border-color,box-shadow] duration-150 outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-[var(--subtle)] disabled:pointer-events-none disabled:cursor-not-allowed disabled:text-[var(--subtle)]',
        'focus-visible:border-[var(--accent-edge)] focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-ring/22',
        'aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40',
        className,
      )}
      {...props}
    />
  )
}

export { Input }
