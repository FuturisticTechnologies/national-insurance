# 08 - Milestone Plan

Aligned with Section 11.8 of the SOW. 13 milestones at GBP 21,000 per
milestone, total GBP 273,000 plus applicable taxes. Project span:
10 Apr 2026 - 9 Mar 2027.

Status column last reconciled against the repositories on 4 September 2026. It
had been a snapshot taken before the .NET services existed — not wrong when
written, but frozen, and by August it was calling built work `Planned`.

| # | Window | Theme | Key deliverables | Status |
|---|---|---|---|---|
| M1 | 10 - 30 Apr 2026 | Project initiation, requirements, architecture | Requirements, architecture, security/GDPR, HMRC outline, API design, deployment plan, runnable FastAPI + Angular + Postgres + Docker Compose scaffold, CI pipelines | Delivered |
| **M2** | **May 2026** | **Core data models, employee structures, payroll framework setup** | **Tenants, RBAC tables, row-level security, tenant-scoped employees, employment contracts, pay frequencies, idempotency, CSRF/CSP/HSTS hardening** | **Delivered** |
| **M3** | **Jun 2026** | **Basic payroll engine** | **Earnings and deductions calculation, pay run aggregation, immutable ledger** | **Delivered** |
| **M4** | **Jul 2026** | **PAYE tax calculations, tax codes, allowances** | **PAYE engine, tax code state machine, cumulative/non-cumulative, K-codes** | **Delivered** |
| **M5** | **Aug 2026** | **National Insurance calculations and compliance rules** | **NI categories, Class 1 primary/secondary, director's NI, annual reference data, payroll NI evidence** | **Delivered** |
| M6 | Sep 2026 | HMRC RTI integration, FPS submissions | HMRC OAuth client, FPS envelope builder, transmission, audit trail | **Built — awaiting sign-off** |
| M7 | Oct 2026 | HMRC RTI, EPS, error handling, reconciliation | EPS submissions, error state machine, retry and reconciliation UI | **Part built — awaiting sign-off** |
| M8 | Nov 2026 | Statutory payments | SSP, SMP, SPP eligibility and payment calculation | Planned |
| M9 | Dec 2026 | Pension auto-enrolment integration | Auto-enrolment assessment, contribution calculation, adapter layer | Planned |
| M10 | Jan 2027 | Payslips, reporting, dashboards, audit logs | Payslip PDF rendering, dashboards, audit UI, self-service portal | Planned |
| M11 | Feb 2027 early | QA, automation, regression completion | E2E test suite, pen test, accessibility audit | Planned |
| M12 | Feb 2027 late | DevOps, CI/CD, deployment environments | Blue/green, metrics, tracing, alerting, disaster recovery drill | Planned |
| M13 | 1 - 9 Mar 2027 | UAT, compliance validation, production go-live | UAT sign-off, HMRC live credentials, go-live runbook | Planned |

## Status vocabulary

Gating rule 1 says a milestone is delivered when its acceptance criteria are
met **and signed off**. Those are two different events, and a table with only
`Planned` and `Delivered` in it cannot express the gap between them — which is
exactly where M6 and M7 sat while this document still called them `Planned`.

| Status | Meaning |
|---|---|
| Planned | Not started, or in progress. |
| Built — awaiting sign-off | Code merged, tested and documented. Acceptance criteria met; **not** yet signed off, so not delivered under rule 1. |
| Part built — awaiting sign-off | Some deliverables merged, others outstanding. Named individually below. |
| Delivered | Acceptance criteria met and signed off. Rule 1 satisfied. |

### What is actually built for M6 and M7

Both live in the `hmrc-rti-service` repository (.NET 10), not in this one:

- **M6** — HMRC OAuth2 client with live-submission gating, FPS and EPS envelope
  builders with pre-transmission validation, submission domain and state
  machine, append-only event trail. Complete against the M6 deliverables.
- **M7** — EPS submissions, error state machine, rejection code classification,
  submission orchestration with retry and reconciliation. The **reconciliation
  UI is outstanding**: the service exposes the state, nothing renders it. That
  is the single reason M7 is *part* built rather than built.

Neither has been through acceptance sign-off, so neither is Delivered.

### Not in this plan

The Partner Integration service (`integration-hub`, the INT epic — connection
registry, outbox, dispatcher, HMAC-signed delivery) is built and tested but
does not correspond to any of the thirteen milestones. It was scoped after this
plan was agreed. It is recorded here so that reading the plan does not imply it
is unbuilt, and it is not counted as milestone progress against the SOW.

## Gating Rules

1. A milestone is considered delivered only when its acceptance criteria are
   met and signed off.
2. No milestone starts before the previous one has merged to `main`.
3. HMRC live submissions are disabled in every environment except production
   with explicit runtime configuration.
