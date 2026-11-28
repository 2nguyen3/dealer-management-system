import { createElement, useContext, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import {
  PageIconContext,
  PageHeaderHostContext,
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
  const host = useContext(PageHeaderHostContext)
  const tile =
    icon === false
      ? null
      : (icon ?? (RouteIcon ? createElement(RouteIcon) : null))
  const heading = (
    <div
      className={cn(
        host
          ? 'contents'
          : 'mb-5 flex flex-wrap items-center justify-between gap-4',
        className,
      )}
    >
      <div
        data-slot="page-title"
        className="flex min-w-0 items-center gap-3 [grid-area:title]"
      >
        {tile && (
          <span
            aria-hidden="true"
            data-testid="page-header-icon"
            className="hidden size-9 shrink-0 items-center justify-center rounded-[11px] bg-muted text-muted-foreground sm:flex [&_svg]:size-[18px]"
          >
            {tile}
          </span>
        )}
        <div className="min-w-0 space-y-1">
          {eyebrow && (
            <p className="text-[10px] font-bold tracking-[0.12em] text-muted-foreground uppercase">
              {eyebrow}
            </p>
          )}
          <h1 className="text-[22px] leading-tight font-bold tracking-[-0.02em] text-foreground sm:text-2xl">
            {title}
          </h1>
        </div>
      </div>
      {(actions || tools) && (
        <div
          data-slot="page-actions"
          className="workspace-header-actions flex min-w-0 flex-wrap items-center gap-2 [grid-area:actions]"
        >
          {tools}
          {actions}
        </div>
      )}
    </div>
  )
  return (
    <>
      {host ? createPortal(heading, host) : heading}
      {navigation}
    </>
  )
}
