# Agentra frontend

React 19 + Vite + strict TypeScript, Tailwind CSS v4, shadcn/ui components,
Recharts (via shadcn `chart`), React Router, Vitest,
ESLint, and Prettier. Use Node.js 24 LTS (minimum 22.12) and npm. Commit
`package-lock.json` when dependencies change.

## Local development

From `ui/`:

```sh
npm ci
npm run dev
```

Open http://localhost:5173. Run the backend on port 8000 in a second terminal.
Vite proxies `/api` to FastAPI so local requests use the same origin.

The application uses authenticated, permission-aware navigation. The home page
shows accessible business functions without preloading their data. Use
`/api/v1/health/ready` to verify backend database connectivity.

The default API base URL is `/api/v1`. To override it, copy `.env.example` to
`.env` and set `VITE_API_BASE_URL`. Vite variables are public and are embedded
at build time. Never put database credentials or service-role keys in them.
An external API origin also needs the frontend origin in backend `CORS_ORIGINS`.

## Structure

```text
src/
  app/          # Application composition
  components/
    shadcn/     # Generated shadcn/ui sources
    ui/         # Existing component API adapters and application widgets
    blocks/     # Page blocks: PageHeader, KpiCard, ChartCard, DateField
  features/     # Business and authentication screens
  lib/          # Shared infrastructure, including API calls
  main.tsx      # React entry point
  tokens.css    # Light/dark surfaces, accent aliases, fixed signals and chart palette
  styles.css    # Tailwind import and shared workspace/component layout
```

`components.json` configures the shadcn CLI; run `npx shadcn@latest add <name>`
from `ui/`. Generated files live in `src/components/shadcn/` rather than
`src/components/ui/` because Windows file names are case-insensitive and the
existing `Button.tsx`/`Input.tsx` adapters must not be overwritten. Keep shared
component APIs stable while migrating screens. Group feature code under
`src/features/<feature>/`.

## Workspace design

`src/tokens.css` owns the neutral light/dark system and its shadcn aliases. The
free HSV/HEX colour editor changes only the accent; success, danger, warning,
comparison and additional data-series colours remain fixed. Red accents use neutral
ink for the main data series. `agentra-theme` persists the display mode and
`agentra-accent` persists a validated custom HEX colour. The former
`agentra-palette` preference remains a fallback for saved preferences. Accent
foregrounds are contrast-calculated, and the boot script applies the saved colour
before React mounts. All numbers use tabular figures.

Workspace pages follow main header, controls, content. `PageHeader` portals the
page title, guide, favourite and actions into the single shell header through
`PageHeaderHostContext`; no secondary title banner is rendered in the page.
Route-backed catalogue/administration tabs remain in the content area.
The header is compact and icon-free; actions follow a wrapping inline order rather
than fixed grid areas. Sidebar group labels have no decorative function counts,
and KPI cards have no default first-card emphasis.
The sidebar is 304px wide and becomes a drawer below 1200px. Tables scroll within their own
panel; segmented controls wrap on narrow screens. Reduced motion disables entry
effects, and charts render immediately rather than waiting for draw animations.
Document filter bars size columns from their actual available width: PN/PX/PT fit
one row on wide workspaces, without a fixed four-column cap. Assistant metric
menus explicitly use the foreground overlay layer above the chat window.
Selection menus and entity pickers use portals so scrolling dialogs cannot clip
their options. Goods lines use container-based layout rather than the viewport
breakpoint: the product field keeps its space alongside compact numeric columns,
or switches to stacked fields when the form panel is narrow. Grouped search
controls have a single shared focus surface in both modes.

Dashboard owns the business analytics tabs: overview, agencies, products and
documents. Only the active authorized panel mounts. The overview retains the
existing `GET /dashboard` admission; the other panels reuse existing source grants,
filters and cursor pagination. Their totals remain explicitly page-scoped.
Operational lists retain their tables, forms and essential context, not duplicate
chart dashboards. Catalogue, rules, users, permissions, audit logs and profile do
not have analytics dashboards. Reports retain their existing route and export flow.

The Overview tab exports a data-backed Dashboard PDF through the same applied
month/entity scope as its JSON request, using `Accept: application/pdf` and the
existing `reports.read` permission. It does not take a screenshot or collect browser
pages. The server renders vector KPI/charts, full trend/matrix tables and every
permitted detail row across pages. Dirty filters, changing scope and lost permissions
prevent stale downloads. Export progress/success/errors update one Sonner toast,
not a banner inside the report. Persistent field/data errors remain inline.
The same toast-only confirmation rule applies to account/catalogue saves, agency
actions, permissions, rules and document operations. `notifyOperation` always
confirms success exactly once even when next-step hints are disabled; optional
guidance does not create a second toast or an inline success strip. Partial saves
are warnings, never full-success confirmations. Auth completion pages keep their
necessary instructions and links as plain content. Business status pills are data,
not notifications, and remain visible.
Report KPI and chart layouts use their actual content count and container width;
five product-sales KPIs fit one row when space permits and wrap into balanced rows
without invented or empty tiles. Long legend values wrap instead of widening the page.
Dashboard selections scope the authoritative snapshot and related report queries,
not just highlight loaded rows. Agency/type/ward scope affects the applicable
KPIs, trend and reports; product scope uses selected line amounts and distinct
issues for sales. Current debt, receipts, agency counts and PT drafts cannot be
allocated to products; warehouse stock cannot be allocated to agencies. Those
exceptions are labelled, not fabricated. There is no selected-object KPI strip or
per-entity focus-query fan-out. Filtered values display immediately without a count-up
animation, and canonical unchanged selections do not refetch.

Entity filters in reports and Dashboard use checkbox multi-selects. Selection stays
in the popup until dismissed; the trigger shows one label or a selection count,
never a growing row of chips. Checkbox changes stage the filter bar. One Apply
commits it and one Clear resets it. Forms that require a single entity still use
the single-value picker. Periods, sorting and page size remain single selections.
The report query adapter sends one GET per affected report with repeated plural
parameters for multiple values (up to 50 per dimension), preserving the old scalar
path for one value. SQL owns totals and the matching full PDF/XLSX exports; the UI
does not fan out requests or combine partially fetched reports. Catalogue popups
debounce search, abort stale requests, and load the next 20 options only on request.

The assistant has a 480px compact view and an expanded 1100px conversation/result
workspace, which switches views on phones. Robot, cat, fox and owl mascots and an
effects switch persist separately in `agentra-assistant-appearance`; the existing
show/hide/position preference is unchanged. Reactions are finite and honor reduced
motion. Existing reply tables can be viewed as column/line charts without inventing
totals or combining units. Unsafe or non-numeric values remain exact table text;
result view/metric choices survive expanding and collapsing. The renderer boundary
is ready for future app content, but no external MCP App, arbitrary HTML, script or
iframe runtime is enabled and the chat API is unchanged.

Authentication uses a centered form and a locally hosted campus photograph from
the official UIT website; the source URL is recorded in `AuthLayout.tsx`. Profile
contains identity, account information, textual permissions and appearance settings.

## Commands

```sh
npm run lint
npm run typecheck
npm run format:check
npm run build
npm run test
npm run preview
```

`preview` serves a local production build; it is not a production server and
does not provide the development API proxy. Use Docker Compose for a full-stack
production-build smoke test. `npm run format` applies Prettier formatting.
`npm run test:e2e` runs the browser smoke test against a running app.
`npm run i18n:extract [-- out.json]` lists every interface message ID.

For a read-only visual and responsive sweep against a running stack, run
`node src/test/redesign_browser.cjs`. It captures all workspace routes in both
themes, visits each Dashboard and profile tab, checks page overflow, exercises
form dialogs without submitting and verifies theme persistence. It never creates
business data. Set `E2E_BASE_URL` to override `http://localhost:8080`, and optionally
`E2E_OUTPUT` for screenshot/JSON artifacts (default: the system temporary `kilo`
directory). `E2E_PHASE=before` captures a light-mode baseline without asserting the
redesigned layout. `E2E_EMAIL`/`E2E_PASSWORD` override the synthetic seeded manager
account; credentials and session tokens are never written to the artifacts.
`node src/test/goods_picker_browser.cjs` checks draft receipt/issue product
selection, dropdown hit testing, keyboard handling and estimates at five widths;
all non-auth API mutations are blocked. `node src/test/workspace_chrome_browser.cjs`
checks the single header, sidebar, colour editor and light/dark filter controls.
`node src/test/feedback_browser.cjs` checks compact header geometry, neutral KPIs,
reachable refresh controls and absence of resize-triggered report requests after a
single dashboard load. `node src/test/assistant_browser.cjs` uses intercepted API
fixtures to verify mascots, effect preferences, responsive workspace/chart state
and safe result rendering without calling a live model or writing business data.
`node src/test/report_layouts_browser.cjs` checks all five real report layouts at six
widths without resize-triggered requests. `node src/test/dashboard_pdf_browser.cjs`
checks dirty-filter locking, a single PDF request matching the displayed scope,
toast-only completion and absence of client pagination/fan-out.
`node src/test/operation_toasts_browser.cjs` reproduces account editing in Vietnamese
and English with hints on/off, using intercepted API fixtures only. It checks one
PATCH with the original ETag, one toast, no inline success strip and no narrow-page
overflow; it never changes a real account.
`node src/test/dashboard_filters_browser.cjs` checks real server-to-screen changes:
agency/product selections change KPI, trend and chart data; Clear restores the
unfiltered snapshot; staging, identical Apply and resize do not refetch. It verifies
one request per affected source, explicit unsupported-dimension notes, and absence
of selected-object cards without writing business data.

## Interface languages

Vietnamese is the source and default language; 23 more (English, Chinese ×2, Japanese,
Korean, Thai, Indonesian, Malay, Filipino, Khmer, Lao, Burmese, Hindi, Bengali, Urdu,
Arabic, Turkish, Russian, German, French, Spanish, Brazilian Portuguese, Italian) are chosen
in **Hồ sơ → Giao diện** or on the login screen and saved as `agentra-locale`. Wrap every
interface string in `t('…')` (or `msg('…')` for constants) from `@/lib/i18n/core`; the
Vietnamese text is the message ID and `{name}` marks parameters. Catalogues live in
`src/lib/i18n/locales/<code>.json` and load lazily; `src/test/i18n_catalogs.test.ts`
fails when a catalogue misses a message, has an extra key or changes a placeholder.
Business data (names, wards, notes, document codes) is never translated and money is
always VND. Use logical CSS utilities (`ms/me/ps/pe/start/end/text-start`) so Arabic and
Urdu render right-to-left. Terminology: `openwiki/frontend-design/plan/i18n/GLOSSARY.md`.

## Docker

The multi-stage Dockerfile builds static assets and serves them with unprivileged
Nginx on port 8080. Nginx provides SPA fallback, asset caching, and `/api/` proxying
to the `backend` service on the Compose network. Run from the repository root:

```sh
docker compose up --build -d --wait --wait-timeout 120
```

Compose waits for backend database readiness before starting the frontend. Fill
in `backend/.env` with valid Supabase settings first. The frontend health check
verifies writable cache storage, the compiled index, Nginx `/healthz`, and proxied
API/database readiness. Probes run every 30 seconds with a 15-second timeout, three
retries, 20-second startup grace period and five-second startup intervals. `/healthz`
by itself checks only Nginx liveness. Use Engine 25+/Compose 2.20.2+ for startup intervals.

Repository-root `data/frontend/` is bind-mounted to `/var/cache/nginx`; Nginx stores
request-body and upstream-response buffers under `client_temp/` and `proxy_temp/`.
Compiled assets come from the image. The entire root `data/` directory is Git-ignored
and host files survive container recreation. On Linux, grant the current Nginx
UID/GID `101:101` ownership of the host directory; Docker Desktop on Windows provides
writable shared folders. Logs use Docker stdout/stderr rotation (10 MB, three files).

For a separate API deployment, set `VITE_API_BASE_URL` in the shell or root `.env`
to override the Docker build argument and configure CORS. `ui/.env` configures
local Vite, not Compose build arguments. The API documentation link uses the default
same-origin `/api/docs` route. See the root README for environment setup.
