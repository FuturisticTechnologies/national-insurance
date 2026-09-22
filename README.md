# PayrollFuturistic

A UK-compliant, API-first Payroll SaaS platform by **Snovasys Software Solutions Ltd**.

Aligned with HMRC regulations for PAYE, National Insurance, RTI, statutory
payments, pension auto-enrolment and UK GDPR.

## Status

**Milestone 5 - National Insurance Calculations**
(1 Aug 2026 - 31 Aug 2026)

Milestone 5 extends the tenant, employee, payroll ledger and PAYE foundation with:

- Employer tenants with seeded Snovasys/Futuristic default tenant.
- Tenant-scoped employees with employee numbers, NI category and employment status.
- RBAC tables and bearer-token permission enforcement for M2 tenant, employee,
  contract and framework endpoints.
- Employment contracts with contract type, pay frequency, salary, hours and dates.
- Payroll framework catalog endpoint for pay frequencies, contract types, NI categories and roles.
- Transactional idempotency support for create endpoints through `Idempotency-Key`.
- Pay periods and calculated pay runs for weekly, fortnightly, four-weekly and
  monthly payroll cycles.
- Basic payroll engine for contract salary, manual earnings, manual deductions,
  gross pay, total deductions and net pay.
- Employee-level payroll run lines, line items and immutable hash-chain ledger
  evidence for each calculated run.
- PAYE tax-year reference data for the 2026 to 2027 UK tax year.
- Tax-code history with active, pending and superseded states for HMRC notices.
- PAYE calculations for standard allowance codes, BR, D0, D1, NT, 0T, emergency
  W1/M1/X basis and K-codes with the 50% pre-tax pay cap.
- Cumulative year-to-date PAYE calculation using previous run taxable pay and tax
  already deducted in the same tax year.
- Payroll run evidence now includes taxable pay, tax code, tax basis, PAYE tax,
  tax allowance, tax due to date and tax paid to date.
- National Insurance reference data for the 2026 to 2027 UK tax year, including
  Class 1 employee and employer thresholds.
- Expanded HMRC NI category catalog covering standard, reduced, deferred,
  under-21, apprentice, veteran, Freeport, Investment Zone, pension-age and
  exempt categories.
- Employee primary NI and employer secondary NI calculations with employee-level
  evidence, NIable pay, thresholds, due-to-date and paid-to-date values.
- Director NI support for annual and alternative methods, including final-period
  true-up evidence.
- Payroll run totals for employee NI, employer NI and employer payroll cost.
- Angular payroll run evidence views for historical runs, PAYE and NI detail,
  ledger entries and employer cost.
- Security headers for CSP, HSTS in production, frame protection, content sniffing
  protection and CSRF bootstrap/guard.
- Alembic migration `20260501_0002` with strict Postgres row-level security
  policies and forced tenant isolation, migration `20260601_0003` for M3 payroll
  tables and append-only ledger protection, and migration `20260701_0004` for
  PAYE reference data, tax-code history and M4 payroll tax fields, plus
  migration `20260801_0005` for M5 National Insurance references and evidence.

See [`docs/`](./docs) for requirements, architecture, data model, HMRC compliance
notes, security/GDPR posture, API design and deployment guidance.

## Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Backend API | Python 3.12 + FastAPI | Async, typed, API-first, strong integration DX |
| ORM | SQLAlchemy 2.x + Alembic | Typed models and migration-driven schema |
| Frontend | Angular 21 standalone | Enterprise-grade, typed, component-driven UI |
| Database | PostgreSQL 16 | Strict types, numeric precision, RLS, JSONB audit/context |
| Cache / Jobs | Redis 7 | Session store, rate limit and background job foundation |
| Auth | OAuth2 + JWT | Standard, stateless, SSO-ready |
| Runtime | Docker Compose | One command brings up the local stack |
| CI | GitHub Actions | Backend, frontend and security pipelines |

## Local Development Setup

Everything needed to install and run the platform on your own machine. Commands
are written for **Git Bash** on Windows (installed with Git for Windows; it
provides `cp`, `curl` and `source`). They run unchanged in a macOS or Linux
terminal except where a note says otherwise.

### 1. Prerequisites

<<<<<<< HEAD
### Run the Whole Stack
=======
| Tool | Version | Used for |
|---|---|---|
| Git | 2.x | Cloning the repository, `pre-commit` hooks |
| Docker Desktop (or Docker Engine) with Compose v2 | Compose v2 - the `docker compose` command | Recommended way to run the stack. Pulls `postgres:16-alpine` and `redis:7-alpine`; builds from `python:3.12-slim` and `node:24-alpine` |
| Python | 3.12 (`requires-python = ">=3.12"`; CI and `backend/Dockerfile` use 3.12) | Native backend, Alembic, tests, demo data scripts |
| Node.js | 24 (as in `frontend/Dockerfile`); 20.19+ or 22.13+ also meet the Angular 21.2 / ESLint 10 engine ranges, and CI runs Node 20 | Native frontend (Angular CLI 21.2) |
| npm | Bundled with Node (`package-lock.json` is lockfile v3, npm 7+) | `npm ci`, `npm start`, `npm test` |
| PostgreSQL | 16 - *optional*, Compose provides it | Running the backend against a native Postgres instead of the container |
| Redis | 7 - *optional*, Compose provides it | Configured as `REDIS_URL`, but no application code uses it yet |
| Google Chrome | Current - *optional* | Frontend unit tests (Karma `ChromeHeadless`) |
| GNU Make | *optional*, not included with Git Bash | `Makefile` shortcuts, which wrap `docker compose` |
| pre-commit | *optional*, `pip install pre-commit` | Runs the CI lint gates on each commit (`.pre-commit-config.yaml`) |

### 2. Get the Code

```bash
git clone https://github.com/FuturisticTechnologies/national-insurance.git
cd national-insurance
git checkout development
```

Day-to-day work happens on `development`; branch from it. `main` is what is
deployed: a push to `main` runs `.github/workflows/deploy.yml`, which builds the
images and deploys them to Azure (pushes that change only `*.md` or `docs/`
files are skipped).

### 3. Configure

There are two environment templates, one for each way of running the backend:

| Template | Copy to | Read by | Database host in the template |
|---|---|---|---|
| `.env.example` | `.env` | `docker compose` | `postgres` (the Compose service name) |
| `backend/.env.example` | `backend/.env` | The backend run natively from `backend/` | `localhost` |
>>>>>>> ab45ba6596fd713ba62d16d1c941840303162f75

```bash
cp .env.example .env
cp backend/.env.example backend/.env
```

The templates hold safe development defaults and work unchanged. The values
that matter:

- `APP_SECRET_KEY` signs JWTs and must be at least 32 characters or the backend
  refuses to start. The `change-me-...` placeholder is fine locally; it is only
  rejected when `APP_ENV=production`.
- `APP_ENV` stays `development`. Any non-production value seeds the development
  admin at startup; `production` also turns on the CSRF guard and HSTS.
- `LOCAL_ADMIN_EMAIL` and `LOCAL_ADMIN_PASSWORD` (minimum 8 characters) define
  the development admin. It is created only if missing, so changing the password
  later does not change an existing user.
- `DATABASE_URL` (async, used by the app) and `DATABASE_URL_SYNC` (used by
  Alembic) must point at the same database.
- `APP_CORS_ORIGINS` must include the origin you open the frontend on
  (`http://localhost:4200` and `http://127.0.0.1:4200` by default).
- `POSTGRES_PORT`, `REDIS_PORT`, `BACKEND_PORT` and `FRONTEND_PORT` are the host
  ports Compose publishes.
- `HMRC_CLIENT_ID` and `HMRC_CLIENT_SECRET` stay blank locally.

Both `.env` files are gitignored. Never commit them or put real credentials in them.

### 4. Run Locally

#### Option A - Docker Compose (recommended)

Start Docker Desktop, then from the repository root:

```bash
docker compose up --build
```

This starts `payroll-postgres`, `payroll-redis`, `payroll-backend` (runs
`alembic upgrade head`, then `uvicorn --reload`) and `payroll-frontend` (the
Angular dev server). `backend/` and `frontend/` are bind-mounted, so both reload
when you save. The first build takes a few minutes. Use
`docker compose up -d --build` to run in the background and
`docker compose logs -f backend` to follow a service.

<<<<<<< HEAD
| Service | URL |
|---|---|
| Frontend | http://localhost:4200 |
| Backend API | http://localhost:8000 |
| OpenAPI docs | http://localhost:8000/docs |
| Health check | http://localhost:8000/api/v1/health |
| Postgres | localhost:5432, user `payroll` |
=======
With Make installed, `make up`, `make logs`, `make ps`, `make migrate`,
`make backend-sh` and `make down` wrap the same commands.
>>>>>>> ab45ba6596fd713ba62d16d1c941840303162f75

#### Option B - Native backend and frontend

<<<<<<< HEAD
| Email | Password |
|---|---|
| `admin@payrollfuturistic.co.uk` | `Admin12345!` |

Stop with `Ctrl+C` and clean with:

```bash
docker compose down -v
```

### Run Only the Backend

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
alembic upgrade head
uvicorn app.main:app --reload
```

For a lightweight native run without Postgres, set SQLite URLs in `backend/.env`:
=======
Backend, from the repository root:

```bash
cd backend
py -3.12 -m venv .venv            # macOS/Linux: python3.12 -m venv .venv
source .venv/Scripts/activate     # macOS/Linux: source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
```

In PowerShell the activation script is `.venv\Scripts\Activate.ps1`.

Choose a database (see [Database](#5-database)), then start the API:

```bash
uvicorn app.main:app --reload
```

The API listens on http://localhost:8000. Run backend commands from `backend/`
with the venv active: settings are read from `.env` in the current directory.

Frontend, in a second terminal:

```bash
cd frontend
npm ci
npm start
```

`npm start` runs `ng serve` on http://localhost:4200 with the development
configuration, which calls the API at `http://127.0.0.1:8000/api/v1`
(`frontend/src/environments/environment.development.ts`).

The two options mix: `docker compose up -d postgres` gives the native backend a
database without running the rest of the stack.

### 5. Database

| Option | Setup | Schema |
|---|---|---|
| Postgres in Compose (matches CI and Azure) | `docker compose up -d postgres` from the repository root; `backend/.env` already points at `localhost:5432` | `alembic upgrade head` |
| Native PostgreSQL 16 | Create the role and database below | `alembic upgrade head` |
| SQLite (no server) | Change the two URLs in `backend/.env` | Created automatically at startup - do not run Alembic |

**Postgres.** Apply the migrations from `backend/` with the venv active:

```bash
alembic upgrade head
```

Migrations live in `backend/app/db/migrations/versions/` (head is
`20260814_0006`). They create the tables, the row-level security policies and the
reference data: default tenant, roles, permissions, and PAYE and NI tax-year
rates. Compose runs `alembic upgrade head` on every backend start. Migrations are
append-only: never edit one that has been applied; add a new revision with
`alembic revision --autogenerate -m "describe the change"` (`make revision msg="..."`
under Compose).

For a native Postgres, create the role and database. A superuser role, as the
Postgres Docker image creates for `POSTGRES_USER`, is simplest:

```sql
CREATE ROLE payroll WITH LOGIN SUPERUSER PASSWORD 'payroll_dev_pwd';
CREATE DATABASE payroll OWNER payroll;
```

A non-superuser role also works for the backend: row-level security then applies
to it, and the startup seeding sets the default tenant's context for that. The
migrations create the `pgcrypto`, `citext` and `btree_gist` extensions, which a
database owner can do on PostgreSQL 13 and later (they are trusted extensions).

Optionally, before the first migration, run `psql -U payroll -d payroll -f infra/postgres/init.sql`
from the repository root. It creates the `payroll`, `audit` and `reference`
schemas and the `search_path` that Compose sets up.

**SQLite.** Replace the two database lines in `backend/.env`:
>>>>>>> ab45ba6596fd713ba62d16d1c941840303162f75

```env
DATABASE_URL=sqlite+aiosqlite:///./payrollfuturistic-dev.db
DATABASE_URL_SYNC=sqlite:///./payrollfuturistic-dev.db
```

The backend creates `backend/payrollfuturistic-dev.db` with its tables and
reference data on first start. SQLite has no row-level security, so use Postgres
for anything touching tenant isolation or migrations.

<<<<<<< HEAD
### Run Only the Frontend
=======
With either database, a non-production backend seeds the development admin, the
default tenant, roles, permissions and tax-year references at startup.

**Demo data.** With the API running, from `backend/` with the venv active:
>>>>>>> ab45ba6596fd713ba62d16d1c941840303162f75

```bash
python scripts/seed_demo_workforce.py --count 100
python scripts/seed_payroll_history.py
```

<<<<<<< HEAD
=======
- `seed_demo_workforce.py` generates a fixed workforce (same `--seed`, same
  people; default `20260908`) spread across tax bands, NI categories, tax codes,
  directors and pay frequencies, and creates each employee and contract through
  the API. `--count` defaults to 100; `--dry-run` prints the summary without
  importing. Run it once per database: the API has no delete.
- `seed_payroll_history.py` adds four more employers, then runs monthly pay runs
  for tax months 1 to 4 of 2026/27 for up to `--employees` (default 57) active,
  monthly-paid employees whose contract started by 6 April 2026. Run it after the
  workforce script. `--employers-only` adds just the employers. Re-running it is
  safe: employers and months that already exist are reported as `exists` and
  `already run, skipped`, and nothing is created twice.
- Both take `--api` (default `http://127.0.0.1:8000`) and `--email` /
  `--password` (default: the development admin).

Under Compose, run them inside the backend container instead:

```bash
docker compose exec backend python scripts/seed_demo_workforce.py --count 100
docker compose exec backend python scripts/seed_payroll_history.py
```

### 6. Verify

| Service | URL |
|---|---|
| Frontend | http://localhost:4200 (sign in at `/login`) |
| Backend API | http://localhost:8000 |
| OpenAPI docs | http://localhost:8000/docs (ReDoc at `/redoc`) |
| Health check (liveness) | http://localhost:8000/api/v1/health |
| Readiness (checks the database) | http://localhost:8000/api/v1/health/ready |
| Postgres (Compose) | localhost:5432, database `payroll`, user `payroll`, password `payroll_dev_pwd` |
| Redis (Compose) | localhost:6379 |

```bash
curl http://localhost:8000/api/v1/health
# {"status":"ok","version":"0.1.0","environment":"development"}
curl http://localhost:8000/api/v1/health/ready
# {"status":"ready","database":"ok"}
```

The liveness check passes even when the database is unreachable; readiness is
the one that proves the backend can reach it.

Development admin credentials are seeded automatically in non-production
environments (from `LOCAL_ADMIN_EMAIL` / `LOCAL_ADMIN_PASSWORD`):

| Email | Password |
|---|---|
| `admin@payrollfuturistic.co.uk` | `Admin12345!` |

Every endpoint except health, meta and auth needs a bearer token. Log in:

```bash
curl -X POST http://localhost:8000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@payrollfuturistic.co.uk","password":"Admin12345!"}'
```

The response holds `access_token` (valid for `JWT_ACCESS_TOKEN_EXPIRE_MINUTES`,
30 by default), `refresh_token`, `tenant_id` and `permissions`. To keep the token
in a shell variable (uses the venv's `python`):

```bash
TOKEN=$(curl -s -X POST http://localhost:8000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@payrollfuturistic.co.uk","password":"Admin12345!"}' \
  | python -c "import sys, json; print(json.load(sys.stdin)['access_token'])")
curl http://localhost:8000/api/v1/tenants -H "Authorization: Bearer $TOKEN"
```

In Swagger at `/docs`, choose **Authorize** and paste the `access_token`.

### 7. Tests and Linters

Backend, as `.github/workflows/ci-backend.yml` runs it, from `backend/` with the
venv active:

```bash
ruff check app tests    # blocking
mypy app                # run in CI but non-blocking (|| true)
alembic upgrade head    # CI applies migrations to Postgres 16 first
pytest
```

CI runs `pytest` against a Postgres 16 service with `APP_ENV=test`. Locally,
`tests/conftest.py` points the tests at a throwaway SQLite file in your temp
directory unless `DATABASE_URL` is set in the shell environment (a `.env` file
does not count), so `pytest` needs no database. To reproduce CI against the
Compose Postgres (the tests write test employers into it):

```bash
docker compose up -d postgres
cd backend
export APP_ENV=test
export DATABASE_URL=postgresql+asyncpg://payroll:payroll_dev_pwd@localhost:5432/payroll
export DATABASE_URL_SYNC=postgresql+psycopg2://payroll:payroll_dev_pwd@localhost:5432/payroll
alembic upgrade head
pytest
```

Run one module with `pytest tests/test_redaction.py -q`.

Frontend, as `.github/workflows/ci-frontend.yml` runs it, from `frontend/`:

```bash
npm ci
npm test -- --watch=false --browsers=ChromeHeadless   # non-blocking in CI
npm run build -- --configuration production
```

`npm run lint` (Angular ESLint) is not in the CI workflow, but
[`docs/handbook/developer-workflow.md`](./docs/handbook/developer-workflow.md)
lists it as a merge gate, so run it too.

`.github/workflows/ci-security.yml` also runs `pip-audit -r requirements.txt` and
`npm audit --audit-level=high`, both report-only. To get the CI lint gates on
every commit, run `pip install pre-commit` and `pre-commit install` once.

### 8. Stop and Reset

```bash
docker compose down        # stop and remove the containers; data is kept
docker compose down -v     # also delete the pgdata and redisdata volumes
```

After `down -v`, the next `docker compose up` recreates the database, reruns
`infra/postgres/init.sql` and the migrations, and seeds the admin again.
`make down` and `make clean` do the same.

Natively, stop `uvicorn` and `ng serve` with `Ctrl+C` and leave the venv with
`deactivate`. Then:

- SQLite: delete `backend/payrollfuturistic-dev.db`; it is recreated on the next start.
- Native Postgres: drop and recreate the `payroll` database, then run `alembic upgrade head`.
- Frontend: delete `frontend/node_modules` and `frontend/.angular`, then `npm ci`.

### 9. Troubleshooting

- **`Python was not found; run without arguments to install from the Microsoft Store`.**
  On Windows, `python` can be the Store alias rather than a real install. Create
  the venv with the launcher, `py -3.12 -m venv .venv`; inside the activated venv
  `python` works.
- **`alembic upgrade head` fails with `near "EXTENSION": syntax error`.** The
  database URLs point at SQLite, and the migrations are PostgreSQL-only. With
  SQLite, skip Alembic; the backend creates the tables at startup.
- **`could not translate host name "postgres" to address`.** A native backend is
  using Compose settings. `postgres` only resolves inside Compose: run from
  `backend/` so `backend/.env` (with `localhost`) is the file read, and check
  that nothing in your shell exports the root `.env` values.
- **Login returns `401 Invalid credentials`.** The admin is only created when
  missing, at startup, outside production. If you changed `LOCAL_ADMIN_PASSWORD`
  after the first start, the old password still applies until you reset the
  database. If the seeding itself fails, the backend still starts, with no admin,
  and logs `database.seed_failed` at ERROR with the database's reason; fix that
  and restart.
- **The frontend loads but API calls fail.** The dev build always calls
  `http://127.0.0.1:8000/api/v1`, natively and in Compose; no environment
  variable changes it. If you change `BACKEND_PORT`, edit
  `frontend/src/environments/environment.development.ts` locally. A CORS error
  in the browser console means the frontend origin is missing from
  `APP_CORS_ORIGINS`.
- **`make frontend-test` fails.** It runs Karma inside the `node:24-alpine`
  frontend container, which has no Chrome. Run the frontend tests natively with
  Chrome installed; if Karma cannot find Chrome, set `CHROME_BIN` to its path.

>>>>>>> ab45ba6596fd713ba62d16d1c941840303162f75
## Repository Layout

```text
national-insurance/
|-- backend/              FastAPI application, models, migrations, tests
|-- frontend/             Angular 21 standalone application
|-- docs/                 Architecture, requirements, compliance, API
|-- infra/                Database init scripts and local dev infra
|-- .github/workflows/    CI pipelines
|-- docker-compose.yml    Local orchestration
|-- Makefile              Developer shortcuts
`-- .env.example          Template environment variables
```

## Useful API Calls

Health and meta endpoints are public:

```bash
curl http://localhost:8000/api/v1/health
curl http://localhost:8000/api/v1/meta/milestone
```

Everything else needs the bearer token from `POST /api/v1/auth/login` (see
[Verify](#6-verify) for setting `$TOKEN`):

```bash
curl http://localhost:8000/api/v1/tenants -H "Authorization: Bearer $TOKEN"
curl http://localhost:8000/api/v1/framework -H "Authorization: Bearer $TOKEN"
curl http://localhost:8000/api/v1/pay-runs -H "Authorization: Bearer $TOKEN"
```

Requests act for the tenant in the token; add `X-Tenant-ID: <tenant_id>` to act
for another employer.

Create endpoints accept idempotency:

```bash
curl -X POST http://localhost:8000/api/v1/employees \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: demo-employee-001" \
  -d "{\"first_name\":\"Jane\",\"last_name\":\"Doe\",\"email\":\"jane@example.com\",\"national_insurance_number\":\"AB123456C\",\"tax_code\":\"1257L\",\"employment_start_date\":\"2026-05-01\"}"
```

Create a basic payroll run after at least one active employee has a matching
primary employment contract:

```bash
curl -X POST http://localhost:8000/api/v1/pay-runs \
  -H "Authorization: Bearer <access_token>" \
  -H "X-Tenant-ID: <tenant_id>" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: demo-pay-run-001" \
  -d "{\"tax_year\":2026,\"period_number\":6,\"pay_frequency\":\"monthly\",\"period_start\":\"2026-06-01\",\"period_end\":\"2026-06-30\",\"payment_date\":\"2026-06-30\",\"adjustments\":[]}"
```

## Compliance & Security

- HMRC: PAYE, NI, RTI FPS/EPS, P60, P45 and tax-code handling are tracked in
  [`docs/05-hmrc-compliance.md`](./docs/05-hmrc-compliance.md).
- UK GDPR: data minimisation, RBAC, RLS, auditability and security headers are
  tracked in [`docs/04-security-gdpr.md`](./docs/04-security-gdpr.md).
- Payroll framework: tenants, employee structure, contracts and pay frequency
  setup are tracked in [`docs/03-data-model.md`](./docs/03-data-model.md).

## License

Proprietary (c) 2026 Snovasys Software Solutions Ltd. All rights reserved.
