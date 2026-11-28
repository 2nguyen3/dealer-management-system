import { createElement, useContext, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import {
  PageIconContext,
  PageNavigationContext,
  PageToolsContext,
} from './pageIconContext'

export interface PageHeaderProps {
  title: string
  description?: ReactNode
  eyebrow?: string
  actions?: ReactNode
  /** Title icon; defaults to the route's navigation icon, `false` hides it. */
  icon?: ReactNode | false
  className?: string
}

/** Stable header -> controls -> content grammar across workspace routes. */
export function PageHeader({
  title,
  eyebrow,
  actions,
  icon,
  className,
}: PageHeaderProps) {
  const RouteIcon = useContext(PageIconContext)
  const tools = useContext(PageToolsContext)
  const navigation = useContext(PageNavigationContext)
  const tile =
    icon === false
      ? null
      : (icon ?? (RouteIcon ? createElement(RouteIcon) : null))
  return (
    <>
      <div className={cn('page-header', className)}>
        <div className="flex min-w-0 items-center gap-3">
          {tile && (
            <span
              aria-hidden="true"
              data-testid="page-header-icon"
              className="flex size-12 shrink-0 items-center justify-center rounded-[14px] bg-white text-[#25334d] [&_svg]:size-5"
            >
              {tile}
            </span>
          )}
          <div className="min-w-0 space-y-1">
            {eyebrow && (
              <p className="text-[11px] font-bold tracking-[0.12em] uppercase opacity-80">
                {eyebrow}
              </p>
            )}
            <h1 className="text-[26px] leading-tight font-bold tracking-[-0.02em] text-inherit">
              {title}
            </h1>
          </div>
        </div>
        {(actions || tools) && (
          <div className="page-header-actions">
            {tools}
            {actions}
          </div>
        )}
      </div>
      {navigation}
    </>
  )
}
