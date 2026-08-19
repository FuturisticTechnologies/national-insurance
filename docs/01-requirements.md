# 01 - Requirements

## 1. Objective

Design, build and deploy a UK-compliant payroll SaaS that aligns with HMRC
regulations, statutory requirements and enterprise-grade operational standards.
The platform must be robust, scalable, secure and compliant with UK payroll
legislation.

## 2. Scope of Work

### 2.1 Core Payroll Capabilities

| Capability | Description |
|---|---|
| Employee payroll processing | Monthly, weekly, fortnightly and four-weekly pay cycles |
| PAYE calculations | Income tax per HMRC tax tables and tax codes |
| National Insurance | NI categories, Class 1 primary/secondary and director rules |
| Pension auto-enrolment | UK-compliant schemes such as NEST and People's Pension |
| Statutory payments | SSP, SMP and SPP eligibility and payment calculations |
| Tax codes and allowances | 1257L, BR, D0, D1, NT, K-codes and emergency codes |
| Payslip generation | Digital payslips and downloadable PDF |
| Deductions and adjustments | Pre-tax, post-tax, loans, advances and court orders |

### 2.2 HMRC Compliance and Integrations

| Area | Deliverable |
|---|---|
| RTI FPS | Full Payment Submission per pay run |
| RTI EPS | Employer Payment Summary per period |
| HMRC API integration | OAuth2 client, FPS/EPS submit and error reconciliation |
| Year-end processing | P60 generation for active employees |
| Leaver processing | P45 issuance |
| Legislation updates | Annual tax table refresh pipeline |

### 2.3 System and Platform Features

- Employer tenants with tenant-scoped employee and payroll data.
- Role-based access control for Snovasys operators, tenant owners, payroll admins, viewers and employee self-service users.
- Audit logs for every data-mutating action.
- Reporting and analytics for payroll summaries, liabilities and year-to-date views.
- Integration capability with external HRMS and accounting platforms.
- Data security aligned with UK GDPR and OWASP ASVS L2.

## 3. Non-Functional Requirements

| Category | Target |
|---|---|
| Availability | >= 99.9% monthly in production |
| RTO / RPO | 1 hour / 15 minutes |
| Concurrency | 10k concurrent employer sessions at steady state |
| Payslip batch | 50k payslips per hour per tenant |
| API latency | p95 < 300 ms for reads, p95 < 800 ms for writes |
| Security | OWASP ASVS L2, UK GDPR and ISO 27001-aligned controls |
| Observability | Structured JSON logs, traces, metrics and alerting |
| Auditability | Immutable append-only audit log with 7-year retention |
| Localisation | English (UK), GBP, UK date/time and UK tax-year boundaries |

## 4. Users and Roles

| Role | Description | Milestone 2 scope |
|---|---|---|
| Super admin | Snovasys operator | Seeded local admin and tenant-owner assignment |
| Tenant owner | Employer administrator | RBAC role and tenant mapping |
| Payroll admin | Runs payroll operations | RBAC role and employee/contract permissions |
| Payroll viewer | Read-only payroll stakeholder | RBAC role and read permission |
| Employee self-service | Views own payslips and profile | RBAC role placeholder, portal in M10 |

## 5. Delivered in Milestone 1

- Requirements, architecture, data model, security/GDPR, HMRC, API and deployment docs.
- Runnable scaffold: FastAPI, PostgreSQL, Angular and Docker Compose.
- Initial Alembic schema for users, employees and audit logs.
- Health, readiness, meta, auth-login and employee scaffold endpoints.
- Backend and frontend CI workflow foundations.

## 6. Delivered in Milestone 2

- Employer tenant model and default Snovasys/Futuristic tenant seed.
- RBAC models and bearer-token permission enforcement for M2 routes.
- Tenant-scoped employee structure with employee number, NI category and employment status.
- Employment contract model for pay frequency, contract type, salary, hours and effective dates.
- Payroll framework catalog for pay frequencies, contract types, NI categories, roles and permissions.
- Transactional create endpoint idempotency using `Idempotency-Key`.
- Security hardening: CSP, frame protection, content sniffing protection, production HSTS and CSRF bootstrap/guard.
- Strict Postgres row-level security policies for tenant-scoped tables.
- Angular dashboard and payroll framework view for M2 operational visibility.

## 7. Out of Scope for Milestone 2

- PAYE and National Insurance calculation engine, which starts in M3-M5.
- HMRC RTI submissions, which land in M6-M7.
- Statutory payment engines, which land in M8.
- Pension auto-enrolment integrations, which land in M9.
- Payslip rendering, reporting dashboards and audit UI, which land in M10.
- Enterprise SSO/MFA, which land in M9.

## 8. Delivered in Milestone 3

- Pay period model for tenant-scoped payroll cycles.
- Payroll run model with employee count, gross earnings, total deductions and net pay.
- Basic calculation engine for contract salary per pay frequency.
- Manual earning and deduction adjustments per employee per run.
- Employee-level payroll run lines and line item evidence.
- Append-only payroll ledger entries with hash-chain integrity fields.
- RBAC-protected `/api/v1/pay-runs` API and Angular payroll runs view.

## 9. Out of Scope for Milestone 3

- PAYE tax calculations, which land in M4.
- National Insurance calculations, which land in M5.
- HMRC RTI submissions, which land in M6-M7.
- Payslip PDF rendering, which lands in M10.

## 10. Delivered in Milestone 4

- PAYE tax-year reference data for the 2026 to 2027 UK tax year.
- Tax-code history with active, pending and superseded states.
- PAYE treatment for `1257L`/numeric allowance codes, `BR`, `D0`, `D1`, `NT`,
  `0T`, emergency `W1`/`M1`/`X` basis and K-codes.
- Cumulative PAYE calculation using previous taxable pay and PAYE already paid
  in the same tax year.
- Non-cumulative period-only PAYE calculation for emergency and flat-rate codes.
- K-code negative allowance handling with the 50% pre-tax pay cap.
- Employee-level PAYE evidence on payroll run lines and PAYE line items in the
  immutable ledger payload.
- RBAC-protected `/api/v1/tax-code-history` API for employee tax-code changes.
- Angular payroll run view showing PAYE totals, taxable pay and tax-code basis.

## 11. Out of Scope for Milestone 4

- National Insurance calculations, which land in M5.
- HMRC RTI submissions, which land in M6-M7.
- Scottish/Welsh devolved PAYE bands beyond validating common tax-code formats.
- Personal allowance tapering and tax refunds, which require deeper HMRC
  reconciliation state in later payroll-hardening work.
- Payslip PDF rendering, which lands in M10.

## 12. Delivered in Milestone 5

- National Insurance tax-year reference data for the 2026 to 2027 UK tax year.
- Expanded NI category catalog covering standard, reduced, deferred, under-21,
  apprentice, veteran, Freeport, Investment Zone, pension-age and exempt cases.
- Employee primary Class 1 NI and employer secondary Class 1 NI calculations.
- Employer upper secondary threshold relief for qualifying under-21, apprentice,
  veteran, Freeport and Investment Zone categories.
- Director NI support for annual and alternative methods, including final-period
  year-to-date true-up evidence.
- Employee-level NI evidence on payroll run lines: NIable pay, category,
  calculation basis, thresholds, due-to-date and paid-to-date values.
- Employee NI and employer NI line items in the immutable ledger payload.
- Payroll run totals for employee NI, employer NI and employer payroll cost.
- Angular payroll run view showing PAYE, employee NI, employer NI, employer
  cost, employee lines and historical run evidence.

## 13. Out of Scope for Milestone 5

- HMRC RTI FPS/EPS submissions, which land in M6-M7.
- Devolved PAYE bands and advanced HMRC reconciliation workflows.
- Pension auto-enrolment and statutory payment engines.
- Payslip PDF rendering and employee self-service payslip access.
- Annual reference-data ingestion pipeline; M5 seeds the 2026 to 2027 reference
  year and keeps the schema ready for later years.

## 14. Acceptance Criteria for Milestone 2

1. `alembic upgrade head` creates M2 tables and applies tenant-scoped employee changes.
2. `GET /api/v1/meta/milestone` reports milestone `2` with status `complete`.
3. `GET /api/v1/tenants` returns the seeded default tenant.
4. `GET /api/v1/framework` returns pay frequencies, contract types, NI categories, roles and permissions.
5. `POST /api/v1/employees` works with M1 payloads and adds tenant ID plus employee number.
6. `POST /api/v1/employment-contracts` persists a contract for an employee.
7. Repeating a create request with the same `Idempotency-Key` returns the original response.
8. Protected M2 endpoints require a bearer token with the required RBAC permission.
9. Security headers are present on API responses.
10. Backend tests and frontend production build pass.

## 15. Acceptance Criteria for Milestone 3

1. `alembic upgrade head` creates M3 payroll period, run, line item and ledger tables.
2. `GET /api/v1/meta/milestone` reports milestone `3` with status `complete`.
3. Protected payroll endpoints require bearer tokens with payroll permissions.
4. `POST /api/v1/pay-runs` creates a pay period when needed and calculates eligible employees.
5. Contract annual salary is divided by the configured pay frequency periods per tax year.
6. Manual earnings increase gross pay and manual deductions reduce net pay.
7. Pay run totals equal the aggregate of employee-level run lines.
8. Each calculated run writes an immutable hash-chain ledger entry.
9. Repeating a pay-run create request with the same `Idempotency-Key` returns the original response.
10. Backend tests, backend lint and frontend production build pass.

## 16. Acceptance Criteria for Milestone 4

1. `alembic upgrade head` creates M4 PAYE reference, tax-code history and payroll tax fields.
2. `GET /api/v1/meta/milestone` reports milestone `4` with status `complete`.
3. Creating an employee seeds initial tax-code history from the employee record.
4. `POST /api/v1/tax-code-history` records a tax-code change and supersedes overlapping prior history.
5. PAYE calculations apply BR, D0, D1, NT, 0T, numeric allowance and K-code treatments.
6. Emergency `W1`/`M1`/`X` tax codes calculate on a non-cumulative period-only basis.
7. Cumulative tax codes use prior period taxable pay and PAYE already deducted in the same tax year.
8. K-code PAYE deductions are capped at 50% of pre-tax pay.
9. Pay-run responses and ledger payloads expose taxable pay, tax code, tax basis and PAYE evidence.
10. Backend tests, backend lint and frontend production build pass.

## 17. Acceptance Criteria for Milestone 5

1. `alembic upgrade head` creates M5 NI reference data, employee director fields
   and payroll NI evidence fields.
2. `GET /api/v1/meta/milestone` reports milestone `5` with status `complete`.
3. `GET /api/v1/framework` exposes the expanded HMRC NI category catalog.
4. Employee create/read payloads support `is_director`, `director_ni_method` and
   `director_appointment_date`.
5. Pay-run calculation applies employee primary NI and employer secondary NI for
   supported categories.
6. Category C employees have no employee NI while employer NI remains applicable.
7. Under-21, apprentice, veteran, Freeport and Investment Zone categories use
   the correct upper secondary threshold treatment.
8. Director annual and alternative methods record calculation basis and
   due-to-date/paid-to-date evidence.
9. Pay-run responses and ledger payloads expose NIable pay, employee NI,
   employer NI, thresholds, due-to-date and paid-to-date values.
10. Backend tests, backend lint and frontend production build pass.
