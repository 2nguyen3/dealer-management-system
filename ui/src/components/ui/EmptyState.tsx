import type { ReactNode } from 'react'

export interface EmptyStateProps {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-[18px] bg-card px-5 py-8 text-center text-muted-foreground">
      <h3 className="flex items-center gap-2 text-[13px] font-medium">
        {icon && (
          <span className="[&_svg]:size-4" aria-hidden="true">
            {icon}
          </span>
        )}
        {title}
      </h3>
      {description && <p className="sr-only">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}
