import { NavLink } from 'react-router'
import { useAuth } from '../features/authentication/useAuth'
import {
  allowsNavigation,
  routeLabel,
  routePermissions,
  sectionOf,
} from './navigation'
import { navigationIcons } from './navigationIcons'
import { cn } from '@/lib/utils'

/**
 * Horizontal sub-tabs of a merged sidebar entry. Each tab is a route link, so
 * the address, browser history and per-route permissions keep working; tabs the
 * user cannot open are hidden and a single remaining tab hides the bar.
 */
export function SectionTabs({ pathname }: { pathname: string }) {
  const { hasPermission } = useAuth()
  const section = sectionOf(pathname)
  if (!section) return null
  const paths = section.paths.filter((path) =>
    allowsNavigation(hasPermission, routePermissions[path]),
  )
  if (paths.length < 2) return null

  return (
    <nav
      aria-label={section.label}
      data-testid="section-tabs"
      className="mb-5 w-fit max-w-full rounded-[22px] bg-muted p-1"
    >
      <ul className="flex flex-wrap items-center gap-1">
        {paths.map((path) => {
          const Icon = navigationIcons[path]
          return (
            <li key={path}>
              <NavLink
                to={path}
                end
                className={({ isActive }) =>
                  cn(
                    'inline-flex min-h-9 items-center gap-2 rounded-full px-4 py-2 text-[13px] whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-4 focus-visible:ring-ring/22',
                    isActive
                      ? 'bg-primary font-semibold text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-card hover:text-foreground',
                  )
                }
              >
                {Icon && <Icon className="size-4" aria-hidden="true" />}
                {routeLabel(path)}
              </NavLink>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
