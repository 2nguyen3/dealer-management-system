# Backend project context

## Business simplification checkpoint - 2026-11-14

Head 0011 rebuilds schema `dms` (16 tables, 22 function codes). Modules now: auth,
users, user_groups, permissions, audit_logs, business_rules, wards, agency_types,
units, products, agencies, document_core (shared DocumentService + router factory),
stock_receipts, stock_issues, payment_receipts, online_payments (VNPAY sandbox),
document_history, reports, dashboard, chatbot (M32 web assistant, 15/11/2026:
OpenAI-compatible tool loop over the `../mcp-server/` MCP tools with the caller's token,
`CHATBOT_*` settings incl. `CHATBOT_MCP_URL`, offline tests in `tests/chatbot/`), health — 93 operations (incl. printOnlinePayment:
payment request PDF/HTML with the VNPAY QR; receipt PDFs add amount in words + signatures). The native VNPAY
Return renders the agency's payment receipt page (`online_payments/return_page.py`, success
only after IPN/querydr recorded it). Removed (Bỏ theo yêu cầu
14/11/2026): agency_credit, credit_applications, document_corrections, inventory,
receivables, refunds, sales_returns, settlement_core, stock_adjustments, stock_counts,
upfront_payments, durable commands/idempotency. Seed v2 (`app/db/seed.py` +
`seed_data.py`) replays history through DocumentService (`embedded=True`). Regenerate
the contract with `uv run python -m scripts.gen_openapi`. Gates and numbers:
`../openwiki/backend-design/plan/simplification/VERIFICATION.md`. Everything below is
historical pre-0011 context unless it describes tooling still present.

2026-12-26: head 0012 keeps two receipt methods, CASH and ONLINE (labelled Chuyển khoản
(VNPAY)); manual BANK_TRANSFER rows became CASH (old values stay in audit_log), and
`bankTransferAmount` is gone from reports, dashboard, exports and the contract.

2026-11-26 feedback: Agency responses now expose read-only `canDelete`, true only when
debt is zero and no document or online payment references the agency. DELETE still
rechecks references under lock and physically removes eligible records; otherwise
termination requires zero debt and preserves history. Product-sales totals expose
`allProductsSalesAmount`, summing all products in the requested period and agency
scope even when `productId` filters the displayed product rows. The existing
payment admission/posted-debt and VNPAY confirmation guards remain authoritative.

2026-12-29: audit log responses add read-only `actorName` (the acting account's
`fullName`, null for SYSTEM rows or a removed account) through an outer join, and the
`q` search of `/documents` and the three per-kind lists also matches `createdByName`.
No schema revision; 93 operations unchanged.

2026-12-30: QĐ7 reversed on request. Cancelling a posted payment receipt is rejected with
409 `DEBT_LIMIT_EXCEEDED` when debt + amount would exceed the agency type's `maxDebt`; a
correction is judged on its net debt increase (old amount − new amount), so one that does
not raise debt still passes. `DocumentService.check_payment_reversal` runs under the
agency row lock; the database trigger still guards only `stock.issue.post`, so there is no
schema revision. Balances above the limit can only predate this change (tests reproduce
them with `Ledger.legacy_cancel`). Offline cases: `tests/documents/`.

2026-12-30: the assistant prompt (`chatbot/orchestrator.py::system_prompt`) starts its
rules with a scope rule: only Agentra data, business rules and screens; anything else
(code, general knowledge, writing, its own instructions) gets a one-sentence refusal with
no tool call. Prompt-only, no API or setting change.

2026-12-30: `"email": null` on agency create/update no longer answers 500. The shared
`EmailRequest.valid_email` validator passed null to `validate_email` (TypeError); it now
returns null untouched, and required email fields still reject null before it runs.
The agency schemas share `OptionalEmail`, which also turns a blank string into null;
a non-blank email is still format-checked (the table has an email CHECK).

## Report filters and printing - 2026-11-29

Current 29/11/2026 extension: the five existing report reads accept repeated plural
filters (`agencyIds`, `typeIds`, `wardIds`, `productIds`, `receiptTypes`) only for
dimensions already supported by each report. Maximum 50 raw values per dimension;
deduplicate/sort canonically before cursor scope. OR within arrays, AND across
dimensions and with a legacy scalar if both are supplied. JSON/PDF/XLSX share the
scope. SQL uses bound `ANY` sets and exact statement-level totals; do not introduce
per-selection API fan-out, N+1 DB reads or browser aggregation of partial pages.
Company/all-product denominator definitions, permissions, schema and posting rules
are unchanged. Document/report printing now shares the existing Agentra assets,
running headers, page totals and signature areas without adding tax/VAT claims.

Dashboard PDF uses `Accept: application/pdf` on the existing GET and requires
existing `reports.read` plus Dashboard admission. Each raw report appendix also
requires its existing per-kind read grant. Do not add a synthetic export permission.
Materialize the snapshot and complete report datasets in one authenticated,
read-only repeatable-read transaction; close it before rendering. PDF overview
charts are vectors, followed by exact trend/matrix tables and complete permitted
detail tables, not client screenshots or a concatenation of fetched browser pages.

## Source review checkpoint - 2026-10-30

1088offline pass; reports/dashboard/API/responses717stmt140branches exact100%.
Current source fixes report artifact isolation, preconnection cryptographic JWT
rejection (live snapshot auth retained), and exact integer-ratio sales percentages.
Actual-PG boundary and fresh PDF geometry pass; Supabase0009/live30tableintegrity
411documents/30agencies/24products preserved. Docker Engine/local8000/8080 are
unavailable, no rebuild/deploy performed. Earlier image/health checkpoints are
historical, not parity for these fixes. WholePG/races/deployment/browser not rerun.

## Current M31 publication / M32 AI handoff - 2026-10-29

Existingdms153/154business+2health at0009; getDashboard published, chatbot alone absent.
Final1084offline incl291dashboard,14unique owningPG across serial selections,
3direct/proxy/public dashboard+8retaineddeployment pass. Six dashboardfiles161stmt/
24branches and API68/0 exact per-file100%. Real429 omission fixed, review DP07/DP08
money witnesses added/passed; no changed D09 policy or optional auth. All240appPython
hashes match image, live411documents/30agencies/24products and originalreceipt774/
payment37/oneevent retained. Docker/ngrok healthy, frontendunchanged. Next M32 AI API
per user; credentials/provider/model not supplied, D10 unresolved. Read latest HANDOFF
and dashboard VERIFICATION. Whole R5/R6/terminalbankrefund/browserrelease stay open.

## Current M29-M30 publication - 2026-10-29

Existing dms publishes152/154business+2health at0009: all12M29 and all5M30 reports.
Final1083offline pass incl191reports;11unique owningM30PG across completed resumes,
normal-appHTTP/resource rerun and11unique direct/proxy/public deploymentcases pass.
Reports438/98, API66/0, responses48/18 exact100%; M29 disjoint22files1124/196 retained
separately. PDF actual rendered-output checks are automated, not human inspection.
Live30tableintegrity411documents/30agencies/24products and immutable receipt774/
payment37/10200VND/oneevent preserved. Docker/ngrok healthy; frontend unchanged.
Next M31/M32; fullR5/R6, terminalbankrefund and finalrelease/browser remain open.
Read reports VERIFICATION/HANDOFF. Do not rerun unrelated baselines/newDB/services.

## Full M29 publication checkpoint - 2026-10-29

All twelve M29 owning correction/cancel operations are deployed on existing dms:
147business+2health, source/image/configured Supabase0009. Normal-app36sourcecases
and3direct/proxy/public deploymentcases pass. Disjoint owning22files1124statements/
196branches exact100%; aggregator64/0separately. Goods historical reintroduction fix
has realPG red/green. Live30tablesintegrity411documents/30agencies/24products and
receipt774/payment37/one-event preserved. Frontend not rebuilt. M30 PG verification
active, reports not mounted; M31/M32/fullR5/R6/terminalbankrefund remain open. No new
DB/service/server/seedreset; current SupabaseUUIDschemas and existingdms only. Earlier
entries below are history; read current owning VERIFICATION/HANDOFF.

## Current M29 six-operation publication - 2026-10-28

Existing Docker runtime141target+2health and configured Supabase0009. Six complete
goods/manual correction/cancel operations mounted; issue/return/credit handlers live
on separate unmounted routers, explicitly composed only in in-process tests.589offline
and3deployment cases pass; release12-file550/96exact100%. Live411documents/30agencies/
24products/receipt774/payment37 preserved. Frontend/ngrok routing unchanged. Read
current owning VERIFICATION/HANDOFF; full M29/M30-M32/R5/R6 remain open. No new DB/
service/server or seed reset; use only existing Supabase and dms services.

## Current M29 source-only checkpoint — 2026-10-25

Internal goods/manual-cash correction/cancel services and owning M29 plan now exist.
572offline+27owningPG+12retainedPG pass, affected310/76exact100% across9files. Source
0008 allows previously POSTED receipt products in historical successors; first/new
inactive goods remain denied. Only UUID Supabase schemas were migrated; configured
runtime is still0007/135target+2health. No M29 routes mounted or service restarted.
Live411documents/30agencies/24products and receipt774 retained. Next zero-upfront
issue, then money/return/credit orchestration; full M29/R5/R6 remain open. Read owning
VERIFICATION and backend HANDOFF; no new DB/container/service/server/tunnel allowed.

## Current native VNPAY publication — 2026-10-25

M26/M27/M28 mounted:135target+2health at0007. Native SHA512 checkout/GET IPN/Return/
query/refund implemented separately from PAYMENT_*.568offline/40uniquePG/6deployment
pass; packet/config/API1783/408exact per-file100%. Automatic dev IPN for payment37
created one10200VND receipt774/event. Live411documents/30agencies/24products; preserve
the original seeded history and the new immutable receipt. Use ordinary live integrity,
not a seed reset. External refund15714325/5000VND remains05/PENDING; terminal bank
settlement is open. Normal8000/8080/ngrok addresses retained. Isolated helper requires
a distinct preprovisioned endpoint and never changes ngrok. M29 is next.

## Historical VNPAY preparation — 2026-10-25

User selected VNPAY sandbox and reports merchant registration complete. Native
Settings fields in the main `.env` prepare credentials plus distinct HTTPS IPN/Return
URLs; Compose loads the same main file (2.20.2+). The separate VNPAY env file was
removed at user request. This is
configuration preparation only. No native adapter or route is enabled, no provider
acceptance is implied; do not feed VNPAY credentials into controlled `PAYMENT_*`.
Current preparation evidence belongs in the M26 owning VERIFICATION:50new settings
tests/482fulloffline pass; changed config121/40exact100%. Rebuilt Docker containers are
healthy, direct/proxy/public readiness200; safe inspection confirms credentials blank.

## Active M25–M28 packet — 2026-10-24

M25 core five operations are mounted:14owningPG+13offline,29retained M16/M24PG and
2isolated direct/Nginx pass. Latest full offline432passed. M26/M27/M28 implementations
and all their operation branches are being verified in the isolated composition;
normal publication stays held by D07 accepted-provider/prerequisite gates. M27 owns
exact514statements/100branches, M28 owns333/78 and M26 owns531/126, per-file100%.
All32affected production files are exact1832statements/340branches. Source/configured Supabase0007; live410documents/30agencies/
24products and54SQLchecks preserved. Normal runtime108target+2health, direct/proxy
readiness200, Docker healthy. HTTPX/ReportLab are runtime dependencies; Vietnamese
NotoSans/OFLfont is bundled. No accepted external sandbox is configured (user confirmed
not ready). M29 full posted correction/cancel remains next and deferred. Read owning
VERIFICATION and active GOAL; preserve unrelated frontend changes and data/ contents.

## Current packet checkpoint — 2026-10-18

M21 adjustment core, M22 counts, M23 return core and M24 credit readers are implemented
under four owning six-file plans.59new owning cases and packet338offline+84PG+
24direct/Nginx pass; affected30-file production1162statements/162branches exact100%.
Latest commands and node checkpoints are in owning VERIFICATION and full-backend
GOAL. Runtime103target+2health; source/isolated/configured
Supabase0007. Docker Desktop/backend/frontend are healthy; direct/proxied readiness200
and live integrity410documents/30agencies/24products pass. Next code after this packet
is M25. Historical counts below remain prior evidence, not a fresh whole-suite run.
Reviewed0007 allows current POSTED same-return successors to replenish original
immutable credit lots, preserving active reservations and paid refund references.
Historical credit statement balances now use canonical AggregateMoney; current/lot
Money bounds remain unchanged. M28/M29 and whole R4–R6 gates stay open.

This guide applies to work inside `backend/`. It describes the current repository,
how the backend fits into the full application, and conventions for extending it.
Paths in commands are relative to `backend/` unless stated otherwise.

## Project purpose and current state

**Agentra** is the app name. DMS means **Dealer Management System**, for managing the distribution
of goods to dealers. It is an Introduction to Software Engineering course project
at the University of Information Technology, Vietnam National University Ho Chi
Minh City. The root `README.md` contains the team and course information.

The intended business scope includes:

- Dealer information and dealer operations.
- Incoming and outgoing goods and inventory management.
- Payments and outstanding dealer debt.
- Business reports.

The repository contains API infrastructure and a deployed database. The backend has
configuration, database/session setup, health endpoints, migration tooling, and
health-check tests. The frontend is a starter page that checks API availability.
The database now has 29 domain tables plus a durable-command infrastructure table,
PostgreSQL domains/routines/triggers/views, nine reviewed SQL Alembic revisions,
core RBAC/rules and a full transactional demo
seed. Seven authentication endpoints, live session/version checks, reusable group
authorization and five identity/access ORM mappings are implemented. Full
administration/audit/master data through M12, M13 document foundations, M14
inventory, M15 receipt core and M16 internal settlement are implemented;
M17–M20 issue/manual-receipt/upfront/receivable APIs are now implemented with owning
and deployment evidence; all370retained PG/TLS and308offline cases pass.
M21–M31 pass their declared owning/publication gates; M32 remains unpublished.
M02 exact values/errors/cursors/preconditions/retries and M03 groups are implemented
with recorded PostgreSQL, coverage and deployment evidence. M04/M07/M08/M09 also
pass full local gates (207 offline, 217 PG/TLS, 16 smoke, exact 100% combined scope).
M05/M06/M10–M12 now also pass:209 offline +283 PG/TLS +18 direct/Nginx,
exact100% (2903 statements/484 branches), source/disposable head0006.
M13/M14/M15 core retain and extend those gates:219 offline+345 PG/TLS+20 direct/Nginx,
exact100% (3622 statements/622 branches). M28/M29 deferred gates stay open.
Database rules are specified
in `../openwiki/database-design/`; use the versioned DDL as the schema authority.

M16 extends the retained non-deployment gate to617 cases (247 offline+370 PG/TLS),
exact100% (4096 statements/830 branches), including28 pure+25 PG settlement cases.
M16 adds no HTTP route or schema revision. Prior20 deployment cases were not rerun.

2026-10-17 M17–M20 checkpoint:80owning cases, exact100%(808statements/98branches),
22direct/Nginx smoke pass. Runtime80target+2health, source/configured Supabase0006.
Supabase0002→0006 migration and live integrity check preserve410documents/30agencies/
24products. All database tests use explicit SUPABASE_TEST_SCHEMAS=1 temporary schemas;
no Docker database. Retained370PG/TLS nodes pass across checkpointed/resumed runs,
alongside308offline and27newPG cases (705non-deployment total). Affected M16–M20/shared
production coverage is33files/1285statements/306branches exact100%; do not equate
that scope with historical617-case whole-code coverage. E11/E12/R3 engineering gates pass.

## Technology stack

| Area | Technology and role |
| --- | --- |
| Python | Python 3.12 is the development/container target; `pyproject.toml` permits `>=3.12,<3.14`. |
| Dependencies | `uv`, with dependency definitions in `pyproject.toml` and resolved versions in `uv.lock`. |
| HTTP API | FastAPI, served by Uvicorn using an application factory. |
| Validation/configuration | Pydantic models and Pydantic Settings; database passwords use `SecretStr`. |
| Database | Supabase-hosted PostgreSQL, accessed directly from the backend. |
| ORM/driver | SQLAlchemy 2 synchronous engines and sessions, with psycopg 3. |
| Schema migrations | Alembic with reviewed SQL snapshots; metadata for future mapped models. |
| Demo passwords | Argon2id via argon2-cffi; demo credentials are in `openwiki/cred/account/account.md`. |
| Authentication | PyJWT HS256, opaque digest-only tokens, current PostgreSQL sessions/grants, TLS SMTP and one-process limiter. |
| Tests | pytest, FastAPI `TestClient`, HTTPX, and standard-library mocks. |
| Python quality | Ruff linting, import sorting, and formatting. |
| Frontend | React 19, TypeScript 5.9, Vite 7; ESLint and Prettier. Root setup recommends Node.js 24 LTS. |
| Deployment | Docker Compose, a Python 3.12 backend image, and an unprivileged Nginx frontend container. |

## Repository structure

```text
DMS/
├── README.md                    # Project overview and full-stack setup
├── compose.yaml                 # Backend, frontend, and migration services
├── .gitignore
├── backend/
│   ├── AGENTS.md                # This context and working guide
│   ├── README.md                # Backend setup and Supabase connection details
│   ├── pyproject.toml           # Python dependencies and Ruff/pytest configuration
│   ├── uv.lock                  # Reproducible Python dependency resolution
│   ├── .python-version         # Local Python version selection
│   ├── .env.example             # Environment template; copy to local .env
│   ├── .dockerignore
│   ├── Dockerfile              # Multi-stage backend build and liveness check
│   ├── alembic.ini             # Alembic configuration
│   ├── alembic/
│   │   ├── env.py              # Migration connection and model metadata setup
│   │   ├── script.py.mako      # Migration revision template
│   │   ├── sql/                # Immutable reviewed DDL snapshots for 0001–0007
│   │   └── versions/           # Initial DMS objects and pg_trgm indexes
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py             # create_app factory, lifespan, CORS, API mounting
│   │   ├── api/
│   │   │   ├── __init__.py
│   │   │   └── router.py       # Aggregate health/auth/admin/catalogue feature routers
│   │   ├── modules/
│   │   │   ├── auth/           # Login/refresh/logout/me/password, permissions dependencies
│   │   │   ├── users/ user_groups/ permissions/ audit_logs/  # Administration
│   │   │   ├── business_rules/ # maxAgenciesPerWard, sellingPriceRate
│   │   │   ├── wards/          # Read-only HCMC 2025 ward catalogue and capacity counts
│   │   │   ├── agency_types/ units/ products/ agencies/  # Master data (stock/price/debt columns)
│   │   │   ├── document_core/  # DocumentService: draft/post/cancel/correct for PN/PX/PT
│   │   │   ├── stock_receipts/ stock_issues/ payment_receipts/  # Thin routers per kind
│   │   │   ├── online_payments/ # VNPAY sandbox checkout, signed IPN/Return, query
│   │   │   ├── document_history/ # /documents search, detail, chain, print
│   │   │   ├── reports/ dashboard/  # Σ over POSTED documents; PDF/XLSX exports
│   │   │   └── health/         # Public health router and response schema
│   │   ├── common/             # Schemas/responses/transport, values/dates/cursors/commands
│   │   ├── core/
│   │   │   ├── __init__.py
│   │   │   ├── config.py       # Validated settings and cached settings loader
│   │   │   ├── security.py     # Shared Argon2id password helpers
│   │   │   ├── logging.py      # Application loggers; deployment configures handlers
│   │   │   ├── exceptions.py   # Application exception types
│   │   │   ├── transactions.py # Shared transaction/error/retry policy
│   │   │   └── request_context.py # Generated request IDs and transaction-local audit
│   │   └── db/
│   │       ├── __init__.py
│   │       ├── base.py         # Declarative Base and constraint naming conventions
│   │       ├── session.py      # Engine builder and request-scoped get_session
│   │       ├── seed.py         # Seed v2 time simulation through DocumentService
│   │       ├── seed_data.py    # Accounts, catalogue, agencies and scenarios of seed v2
│   │       ├── verify.py       # Live integrity, --seeded checks and isolated regression
│   │       └── sql/            # SQL regression (83 checks)
│   └── tests/
│       ├── auth/               # Offline crypto/schema/HTTP/adapter/limiter tests
│       ├── integration/auth/   # Isolated real PostgreSQL races/migration/TLS/seed tests
│       ├── deployment/         # Explicit direct/Nginx lifecycle and spoofing smoke
│       ├── test_config.py      # Credential/configuration handling
│       └── test_health.py      # Liveness, readiness, and database-error responses
└── ui/
    ├── AGENTS.md               # Frontend-local agent guide
    ├── README.md               # Frontend setup
    ├── package.json            # JavaScript dependencies and scripts
    ├── package-lock.json       # Reproducible JavaScript dependency resolution
    ├── .env.example            # Frontend environment template
    ├── .dockerignore
    ├── Dockerfile              # Frontend build and Nginx runtime
    ├── nginx.conf              # Static hosting and /api/ reverse proxy
    ├── index.html              # Browser entry document
    ├── vite.config.ts          # React plugin and local API proxy
    ├── tsconfig*.json          # TypeScript project configuration
    ├── eslint.config.js        # JavaScript/TypeScript lint configuration
    ├── .prettierrc.json        # Formatting configuration
    ├── .prettierignore
    └── src/
        ├── main.tsx            # React application entry point
        ├── styles.css          # Application styles
        ├── app/App.tsx         # Starter page and API availability state
        └── lib/api.ts          # API base URL and health-check fetch helper
```

Local environments and generated files such as `.venv/`, `__pycache__/`,
`.pytest_cache/`, `.ruff_cache/`, `node_modules/`, and build output are omitted.

## Architecture and request flow

1. The browser runs the React frontend. Its API helper defaults to `/api/v1`,
   with an optional `VITE_API_BASE_URL` override.
2. Locally, Vite serves port `5173` and proxies `/api` to `127.0.0.1:8000`.
   In Docker, Nginx serves the frontend and proxies `/api/` to the backend over
   the internal Compose network.
3. `app.main.create_app()` loads settings, configures CORS, and mounts the API
   router under `/api/v1`.
4. The application lifespan creates an engine on `app.state.engine` and disposes
   it on shutdown. Creating the engine does not require an immediate DB connection.
5. Routes needing a database use `Depends(get_session)` to receive a synchronous,
   request-scoped SQLAlchemy `Session`.
6. Sessions close after the request. Services must commit explicitly at their
   transaction boundary; uncommitted changes are rolled back when sessions close.

Supabase handles connection pooling. `build_engine()` uses `NullPool`, disables
psycopg prepared statements with `prepare_threshold=None`, and sets a five-second
connection timeout. This is a direct server-side PostgreSQL integration, not a
Supabase client SDK integration; Supabase API keys are not required.

### Existing HTTP interface

| Method/path | Behavior |
| --- | --- |
| `GET /api/v1/health` | Liveness; returns `200` with `{"status":"ok"}` without querying the database. |
| `GET /api/v1/health/ready` | Executes `SELECT 1`; returns `200` with `{"status":"ok"}` or `503` with `{"detail":"Database unavailable"}` on a SQLAlchemy error. |
| `/api/docs` | Swagger UI. |
| `/api/redoc` | ReDoc documentation. |
| `/api/openapi.json` | OpenAPI schema. |
| Seven `/api/v1/auth/*` operations | Login, refresh, logout, me, password change, reset request and reset completion; see backend README. |
| Five `/api/v1/user-groups*` operations | Authorized list/detail/create/update/delete, complete-detail ETags and atomic eligible grant cleanup; see user_groups evidence. |
| Five `/api/v1/users*` operations | Authorized list/detail/create/patch/admin-reset, joined-group ETags and atomic session invalidation; no delete. |
| Fifteen `/api/v1/{districts,agency-types,units}*` operations | Catalogue list/detail/create/patch/delete with full state/reference/limit/policy guards; see owning child evidence. |
| Twenty functions/grants/audit/rules/products/agencies operations | Full M05/M06/M10–M12 contracts, live authorization, exact quotes/audit and reviewed eligible deletion. |
| Six inventory/stock-receipt operations | Inventory statement plus receipt list/detail/create/draft patch/post. Full shared line/history and receipt correction/cancellation remain M28/M29-gated. |
| Twenty-two issue/manual-receipt/upfront/receivable operations | Seven issue operations, five manual-receipt operations, four upfront operations and six financial reads. Posted corrections/cancel remain M29. |
| Twenty-three adjustment/count/return/credit operations | Five adjustment and five return core operations, ten count operations and three credit readers;103target+2health total. Internal draft cancellation, count-linked immutability and protected return successors verified; public posted correction/cancel remain M29. |

Readiness failures log a generic warning and return a generic error rather than
database exception details. The Docker image defaults to a **liveness** check;
Compose overrides it with **database readiness**, so Compose startup requires
valid database credentials and a reachable Supabase database.

## Environment configuration

`app/core/config.py` loads `.env` relative to the working directory, ignores extra
settings, and caches `get_settings()`. Run backend commands from `backend/`.

| Variable | Requirement/default |
| --- | --- |
| `APP_NAME` | Optional; defaults to `Agentra API`. |
| `DB_HOST` | Required PostgreSQL hostname. |
| `DB_PORT` | Defaults to `5432`; must be between 1 and 65535. |
| `DB_NAME` | Defaults to `postgres`. |
| `DB_USER` | Required database username. |
| `DB_PASSWORD` | Required nonempty raw password, stored as `SecretStr`. |
| `DB_SSLMODE` | Defaults to `require`. |
| `CORS_ORIGINS` | JSON array; defaults to `["http://localhost:5173"]`. |
| `AUTH_SIGNING_KEY` | Backend-only SecretStr, at least 32 UTF-8 bytes at API startup; blank example; DB-only CLIs need no key. |

Copy `.env.example` to `.env`, verify the connection fields against Supabase's
Connect panel, and fill in `DB_PASSWORD`. The template includes the project's
session-pooler host and username but leaves the password blank. Keep
`DB_SSLMODE=require`; enter the raw password in single quotes without URL-encoding.
`Settings.database_url()` builds a SQLAlchemy URL object internally. Both the API
and Alembic use these `DB_*` fields; connection-string environment settings are no
longer used. The session pooler on port `5432` supports IPv4. If runtime uses
transaction pooling, override the host/port for migrations to use a direct or
session-pooler connection. The direct endpoint may require IPv6.

Keep credentials in backend environment files, which are ignored by Git, and
commit only example templates. Frontend `VITE_*` settings are browser-visible.
The current CORS setup disables credentials and allows configured origins,
common API methods, and `Authorization`/`Content-Type`/`X-Request-Id` headers;
If-Match/If-None-Match/Idempotency-Key are also allowed; ETag/Location/export filename
and request/retry/auth headers are exposed. Business features must use the implemented
principal and permission dependencies. A connection using `postgres` does not enforce
end-user RLS. Backend README documents auth/SMTP/TTL/limiter settings and single-worker
scope. Keep forwarded-header trust disabled unless a trusted proxy is explicitly configured.

## Development and verification commands

From `backend/`, after configuring `.env`:

```sh
uv sync --frozen
uv run alembic upgrade head
uv run python -m app.db.seed
uv run uvicorn app.main:create_app --factory --reload --no-proxy-headers
```

The API runs at `http://localhost:8000`; docs are at `/api/docs`.

Backend checks:

```sh
uv run ruff check .
uv run ruff format --check .
uv run pytest
```

For database changes, additionally run from `backend/` with configured `.env`:

```sh
uv run alembic current
uv run python -m app.db.verify --seeded --regression
```

Live verification reconciles 29 domain + 1 infrastructure tables, 60 timestamp columns,
documents, balances,
credit reservations, audit redaction and reports. It verifies all demo account
password hashes. Regression adds 54 assertions/rejections in an isolated schema
that is always rolled back; it requires schema-creation privileges. Unit tests
remain independent of Supabase. See `../.agents/workflows/verify.md` for shared checks.

Ruff targets Python 3.12, uses a 100-character line length, and enables `E`, `F`,
`I`, `UP`, and `B` rules. pytest discovers tests in `tests/` with the backend root
on the Python path. Offline tests supply settings with `_env_file=None` and a synthetic key, override
`get_session` with a mock for readiness, and use `TestClient` as a context manager
to run the application lifespan. They do not require a live database. Explicit
integration selection requires a disposable `AUTH_TEST_DATABASE_URL`; missing
configuration fails setup. The harness creates/drops isolated test databases and
generates a local TLS SMTP sink. Default pytest deselects integration tests. Use
TESTS.md for scoped coverage and the separate `deployment` smoke selection.

For the frontend, run `npm ci` and `npm run dev` from `ui/` in another terminal.
Frontend checks are `npm run typecheck`, `npm run lint`, `npm run format:check`,
and `npm run build`.

## Database migrations

The complete schema is versioned in `alembic/sql/0001_initial.sql` and
`alembic/sql/0002_search_indexes.sql`. Revisions execute those snapshots inside
Alembic's transaction; revision tracking is in `public.alembic_version` so the
DDL's local search path cannot hide it.

```sh
uv run alembic upgrade head
uv run alembic current
```

Revisions `0001`/`0002` contain the reviewed initial DDL/search indexes; `0003` adds
auth-token issuance versions, session lineage and immutable identity/revocation guards.
Revision `0004` adds immutable scoped commands, safe result/recovery state and timestamps.
Revision `0005` protects recorded unit meaning and takes unit locks before quantity validation.
Revision `0006` repairs eligible zero-cache owner cascades, product first-use locks
and agency acceptance/history-date serialization; direct cache writes stay denied.
Revision `0007` preserves original credit lots across same-return rounding successors;
same-document/current-POSTED guards retain immutable receipt/lot/refund provenance.
Use `uv run alembic upgrade head`, then `uv run python -m app.db.seed` for the
demo. Verify with `uv run python -m app.db.verify --seeded --regression`.
Do not edit deployed SQL snapshots; add a new revision. Autogeneration includes
only explicitly mapped tables so it does not drop SQL-managed/Supabase objects.
Review generated migrations before applying them.
Run migrations explicitly; application startup does not apply migrations or
create tables.

When adding ORM models, use `app.db.base.Base`, `schema="dms"` and the existing
quoted camelCase SQL column names. Register models in `alembic/env.py`.
Domains, triggers, functions and views need explicit reviewed SQL; Alembic cannot
infer their full behavior. Downgrading `0001` removes the schema and all its data.

## Seed conventions

`app/db/seed.py` (seed v2) requires the 0011 head and an empty migrated schema, then
replays business days from 01/06/2026 to the day before seeding, setting `dms.clock`
per action and calling `DocumentService(embedded=True)` so every posting goes through
the same rules and triggers as the API. A rerun prints "already present; verification
only" and changes nothing. Data must look real: Vietnamese names, addresses, phones,
office hours, no "mẫu/demo/test" words (checked by `verify --seeded`). Accounts and
passwords are in `seed_data.USERS` and `openwiki/cred/account/account.md`; passwords use Argon2id.
Never disable triggers or write balances directly.

## Docker deployment

From the repository root, with `backend/.env` configured:

```sh
docker compose build
docker compose --profile tools run --rm migrate
docker compose --profile tools run --rm migrate python -m app.db.seed
docker compose up -d --wait --wait-timeout 120
docker compose ps
```

- `backend` runs Uvicorn on port `8000` as a non-root user, published on
  `127.0.0.1:8000` for direct local access. Docs: `http://localhost:8000/api/docs`.
- `API_PORT` can override the default localhost-only backend port.
- `frontend` publishes `${WEB_PORT:-8080}:8080` and waits for backend database readiness.
- Backend and migration bind root `data/backend/` to `/app/data` with `TMPDIR` there;
  frontend binds `data/frontend/` to `/var/cache/nginx` for request/proxy buffers.
  The entire root `data/` folder is ignored by Git. Linux host ownership follows the
  current runtime UID/GIDs `999:999` and `101:101`; Docker Desktop shares Windows paths.
- `migrate` is a one-off service in the `tools` profile running `alembic upgrade head`.
- PostgreSQL remains external on Supabase; Compose does not start a local database.
- The default application URL is `http://localhost:8080`, with docs at `/api/docs`.
- Compose health checks run every 30 seconds and every five seconds during startup.
  Backend verifies writable data and JSON database readiness (10s timeout/30s grace);
  frontend verifies writable cache, static index, local Nginx and proxied readiness
  (15s timeout/20s grace). Both use three retries; migrate disables HTTP health.
  All services use the `app` bridge network and rotated JSON logs (10 MB,
  three files). Shutdown grace periods are 30 seconds for backend/migrations and
  15 seconds for frontend. An unhealthy status alone does not restart a container.

## Conventions for extending the backend

### General Plan and module dependencies

Read `../openwiki/backend-design/GENERAL_PLAN.md` before planning or implementing
a module. It defines the recommended order, direct prerequisite slices, shared
service ownership and full-module completion gates. M01 authentication is implemented;
M02 shared_api and M03 user_groups are also implemented and locally verified.
M04/M07–M09, M05/M06/M10–M12, M13/M14, M15 core and M16 internal settlement pass
local gates. M17–M20 now pass owning/deployment and retained regression gates.
M21–M24 now have owning plans/implementations and passing declared gates.
Next M32 needs complete owning/AI-provider/D10 gates. M25–M31 are implemented/published;
M28/M29 have closed deferred document/history/correction operations.

The full execution design is in `../openwiki/backend-design/plan/full_backend/PLAN.md`,
with all target operation IDs, 32 work packages, concrete schema/contract gaps and
integration/race gates. Shared_api and user_groups child plans have actual-symbol
registers and passing evidence. M04 and later work packages require owning child
materials and actual-symbol registration before code completion. M04/M07–M09 now
have those plans and evidence; preserve their combined verification. Chronological
replay for valid backdated postings starts in M16; M29 closes full corrections.
M16's owning six-file plan and actual-symbol evidence are under
`../openwiki/backend-design/plan/settlement_core/`. Reuse SettlementService and
ReservationService inside a caller-owned transaction: live authorize callback,
actor/request context, explicit command UUID, ordered master/stock locks before
document locks, final constraint checks and caller commit. The pure CAPABILITIES
register handles frozen financial effects of all persisted kinds; return-line
rounding/new revisions stay M23, domain/provider workflows M17–M27, corrections M29.
Use the full-backend EXECUTION companion for delivery/release handoffs. Resolve
D16's selected DerivedSellingPrice/positive stored-price seam in later issue writers;
D17 requires financial
writers to support later kinds already in persisted history before publication.

Track roadmap progress in `../openwiki/backend-design/GENERAL_CHECKLIST.md` as well
as the owning child checklist/VERIFICATION. General slice checkboxes require linked
passing evidence; core delivery and deferred integrations remain separate.

- Create the owning `../openwiki/backend-design/plan/<module_name>/` materials
  before code; include requirements, design, actual-symbol tests, checklist and evidence.
- Follow the roadmap's split stock-issue/receipt/upfront integration and later
  cross-document correction gates. A delivered core slice is not a completed module.
- Test every completed function with success/failure/boundary assertions. Require
  real PostgreSQL persisted-state/rollback tests and appropriate multi-connection
  tests for caps, locks, retries and money consumption; declare scoped coverage gates.
- Reuse shared auth/API/document/settlement services with explicit caller-owned
  transactions. Do not call another HTTP endpoint to complete an atomic write.
- Update roadmap progress and dependency table/graph with the owning plan when
  implementation advances. Required skipped/xfailed/unrun tests leave gates open.

### Authentication plan and strict test gates

Authentication is implemented according to
`../openwiki/backend-design/plan/authentication/PLAN.md`. Read its REQUIREMENTS,
DESIGN, TESTS, CHECKLIST and VERIFICATION files before implementation. The source
contract is `../openwiki/backend-design/API/openapi.json`; its seven Authentication
operations are available runtime endpoints. Preserve recorded verification gates
when extending them; frontend auth and remaining administration/business routes are future work.

- Follow the plan's ordered phases and additive session/version migration design;
  recheck current Alembic head before choosing a new revision. Preserve deployed
  SQL snapshots and demo seed compatibility. Authentication uses `dms.app_user`.
- Every completed auth function, helper, method, validator, route and generated
  dependency must be registered by actual symbol with passing behavior tests.
  Include success, failure/boundary and secret-redaction assertions as applicable.
- Repository/transaction behavior requires isolated real PostgreSQL tests,
  including persisted-state/rollback assertions. Session rotation, reset consumption
  and invalidation races require independent connections, not mocked concurrency.
- Meet the auth statement/branch coverage gate in TESTS.md. Required skipped,
  xfailed or unrun tests leave the function/phase incomplete. Keep offline tests
  independent of Supabase; explicitly selected integration tests must fail setup
  when their disposable environment is missing rather than silently skip.
- Update CHECKLIST.md only after the function's required tests pass and record exact
  commands/results in VERIFICATION.md. Register and test newly introduced symbols
  before closing them. Do not present proposed files/settings as implemented.
- Preserve source response schemas and nonempty-password policy; never log or
  echo password/token/hash values in validation errors, audit or delivery failures.

### General extension conventions

- Preserve the `create_app(settings: Settings | None = None)` factory and lifespan
  resource management so tests can inject configuration.
- Keep feature HTTP routes, request/response schemas and dependencies in
  `app/modules/<feature>/`; `app/api/router.py` only aggregates their routers.
  Add feature-owned models/repositories/services incrementally. Repositories never
  commit/roll back; routes delegate business logic to services. Shared transport
  and exact-value helpers belong in `app/common/`, cross-cutting policy in `app/core/`.
  Reuse existing user/group/auth mappings rather than mapping a table twice.
  See `README.md` and `REFACTOR_VERIFICATION.md` for layout and verified relocation.
- Use the existing synchronous SQLAlchemy session dependency and explicit service
  transaction boundaries. Place ORM models on the shared declarative Base.
- Mount new API routes through the existing `/api/v1` router structure and use
  typed Pydantic request/response models.
- Use BusinessRoute for modeled JSON bodies; raw signed handlers must read Request
  bytes before parsing. Use CatalogParameter for catalogue path/query IDs and
  CatalogId for strict integer JSON fields. Use read_preconditions for duplicate-safe
  headers; required If-Match bindings map missing values to 428 through safe validation.
- Add schema changes as reviewed Alembic revisions and register model imports
  for autogeneration.
- Keep configuration centralized in `Settings`; update `.env.example` when
  introducing a setting and preserve credential-safe errors and logging.
- Follow the configured Ruff rules and existing typed Python style. Run the
  relevant backend checks after changing Python behavior.
- Keep this guide aligned with the actual implementation as domain features and
  folders are introduced. See `../README.md`, `README.md`, and `../ui/README.md`
  for the supporting setup documentation.
