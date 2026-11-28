import type { ReactNode } from 'react'
import { BRAND_LOGO } from '../../components/brand/BrandLogo'
import { LanguagePicker } from '../../components/i18n/LanguagePicker'
import { ModeToggle } from '../../components/theme/ModeToggle'

export interface AuthLayoutProps {
  title: string
  description?: string
  /** Optional lucide icon next to the form title. */
  icon?: ReactNode
  children: ReactNode
}

/** Shared, centered form frame for sign-in and password recovery. */
export function AuthLayout({
  title,
  description,
  icon,
  children,
}: AuthLayoutProps) {
  return (
    <div className="relative isolate min-h-dvh bg-muted text-foreground">
      {/* UIT campus photo: https://www.uit.edu.vn/media/740215593_1000874972575871_5368889140275719740_n_1_ca47231baf.jpg */}
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <img
          src="/assets/uit-campus.jpg"
          alt=""
          fetchPriority="high"
          className="h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-black/55" />
      </div>
      <header className="absolute inset-x-0 top-0 flex items-center justify-between gap-3 px-5 py-5 sm:px-8 sm:py-6">
        <img
          src={BRAND_LOGO.dark}
          alt="Agentra"
          className="h-8 w-auto max-w-[42%] object-contain sm:h-9"
        />
        <div className="flex shrink-0 items-center gap-1 rounded-full bg-card p-1 text-foreground shadow-sm">
          <LanguagePicker compact />
          <ModeToggle />
        </div>
      </header>
      <main className="flex min-h-dvh items-center justify-center px-4 py-28 sm:px-6">
        <section
          aria-labelledby="auth-title"
          data-testid="auth-form-card"
          className="w-full max-w-[27.5rem] rounded-[18px] border border-border bg-card p-7 shadow-xl sm:p-10"
        >
          <div className="mb-8">
            <div className="flex items-center gap-3">
              {icon && (
                <span
                  aria-hidden="true"
                  data-testid="auth-title-icon"
                  className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground [&_svg]:size-5"
                >
                  {icon}
                </span>
              )}
              <h1
                id="auth-title"
                className="text-2xl leading-tight font-semibold tracking-tight text-balance"
              >
                {title}
              </h1>
            </div>
            {description && (
              <p className="mt-2 text-sm text-pretty text-muted-foreground sm:text-[0.95rem]">
                {description}
              </p>
            )}
          </div>
          <div className="[&_[data-slot=input]]:h-[42px] [&_[data-slot=input]]:rounded-[11px] [&_button[type=submit]]:h-[42px] [&_button[type=submit]]:rounded-[11px]">
            {children}
          </div>
        </section>
      </main>
    </div>
  )
}
