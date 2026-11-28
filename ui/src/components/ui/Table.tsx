import type { TableHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'
import { Table as ShadcnTable, TableCaption } from '../shadcn/table'

export interface TableProps extends TableHTMLAttributes<HTMLTableElement> {
  caption?: string
}

/**
 * Data table. Header/body styling for raw `<thead>/<tbody>` children is applied
 * through descendant selectors so feature pages need no per-cell classes.
 */
export function Table({
  children,
  caption,
  className = '',
  ...props
}: TableProps) {
  return (
    <ShadcnTable
      className={cn(
        'table text-[0.82rem]',
        '[&_thead]:sticky [&_thead]:top-0 [&_thead]:z-10 [&_thead_th]:h-11 [&_thead_th]:bg-muted [&_thead_th]:px-4 [&_thead_th]:text-[12.5px] [&_thead_th]:font-semibold [&_thead_th]:text-muted-foreground',
        '[&_tbody_td]:h-11 [&_tbody_td]:px-4 [&_tbody_td]:py-2 [&_tbody_td]:align-middle',
        '[&_tbody_tr]:border-b [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-muted [&_tbody_tr:last-child]:border-0 [&_tbody_tr[aria-selected=true]]:bg-accent',
        className,
      )}
      {...props}
    >
      {caption && <TableCaption className="sr-only">{caption}</TableCaption>}
      {children}
    </ShadcnTable>
  )
}
