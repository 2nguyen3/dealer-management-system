import { useContext, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import {
  PageHeaderHostContext,
  PageNavigationContext,
  PageToolsContext,
} from './pageIconContext'

export interface PageHeaderProps {
  title: string
  description?: ReactNode
  eyebrow?: string
  actions?: ReactNode
  /** Page callers may pass an icon; the compact main header does not display it. */
  icon?: ReactNode | false
  className?: string
}

/** Stable header -> controls -> content grammar across workspace routes. */
export function PageHeader({
  title,
  eyebrow,
  actions,
  className,
}: PageHeaderProps) {
  const tools = useContext(PageToolsContext)
  const navigation = useContext(PageNavigationContext)
  const host = useContext(PageHeaderHostContext)
  const heading = (
    <div
      className={cn(
        host
          ? 'contents'
          : 'mb-5 flex flex-wrap items-center justify-between gap-4',
        className,
      )}
    >
      <div data-slot="page-title" className="workspace-page-title min-w-0">
        <div className="min-w-0 space-y-1">
          {!host && eyebrow && (
            <p className="text-[10px] font-bold tracking-[0.12em] text-muted-foreground uppercase">
              {eyebrow}
            </p>
          )}
          <h1
            title={title}
            className="truncate text-lg leading-snug font-semibold tracking-[-0.02em] text-foreground sm:text-xl"
          >
            {title}
          </h1>
        </div>
      </div>
      {(actions || tools) && (
        <div
          data-slot="page-actions"
          className="workspace-header-actions flex min-w-0 flex-wrap items-center gap-2"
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
