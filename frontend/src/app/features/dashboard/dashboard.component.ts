import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

import {
  ApiService,
  Employee,
  EmploymentContract,
  MilestoneInfo,
  PayRunSummary,
  Tenant,
} from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { describeError } from '../../shared/api-error';
import { sumMoney } from '../../shared/money';
import { PF_PAGE_STYLES } from '../../shared/page-styles';

interface Tile {
  label: string;
  figure: string;
  detail: string;
  link: string;
  action: string;
  actionLink: string;
  permission: string;
}

/**
 * The dashboard's job is to be a way in, not a poster.
 *
 * Every tile was previously a static sentence describing a capability -
 * "Create-safe API", "Headers + CSRF" - which is a fact about the codebase
 * rather than anything an employer wants at 9am. Each tile now shows a real
 * count, goes somewhere when clicked, and carries the one action somebody is
 * most likely to want next from it.
 *
 * Tiles are filtered by permission: a payroll viewer is not shown an "Add
 * employee" action that the API will refuse.
 */
@Component({
  selector: 'pf-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pf-page">
      <header class="pf-page__header">
        <div>
          <h1>Payroll control room</h1>
          <p class="pf-muted">
            @if (milestone(); as m) {
              Milestone {{ m.milestone }} - {{ m.title }} ({{ m.status }})
            } @else {
              UK-compliant payroll with PAYE and National Insurance.
            }
          </p>
        </div>
        <div class="pf-whoami">
          <span class="pf-pill pf-pill--active">{{ roleLabel() }}</span>
        </div>
      </header>

      @if (error()) {
        <p class="pf-error">{{ error() }}</p>
      }

      <div class="pf-tiles">
        @for (tile of visibleTiles(); track tile.label) {
          <article class="pf-tile">
            <a [routerLink]="tile.link" class="pf-tile__body">
              <h3>{{ tile.label }}</h3>
              <p class="pf-tile__figure">{{ loading() ? '-' : tile.figure }}</p>
              <p class="pf-muted">{{ tile.detail }}</p>
            </a>
            <a [routerLink]="tile.actionLink" class="pf-tile__action">{{ tile.action }}</a>
          </article>
        }
      </div>

      @if (payRuns().length) {
        <h2 class="pf-section">Latest payroll</h2>
        <div class="pf-table-wrap">
          <table class="pf-table">
            <thead>
              <tr>
                <th>Calculated</th>
                <th class="pf-num">Employees</th>
                <th class="pf-num">Gross</th>
                <th class="pf-num">Due to HMRC</th>
                <th class="pf-num">Net paid</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (run of recentRuns(); track run.id) {
                <tr>
                  <td>{{ run.calculated_at.slice(0, 10) }}</td>
                  <td class="pf-num">{{ run.employee_count }}</td>
                  <td class="pf-num">{{ +run.gross_earnings | currency: run.currency }}</td>
                  <td class="pf-num">{{ +hmrcDue(run) | currency: run.currency }}</td>
                  <td class="pf-num">{{ +run.net_pay | currency: run.currency }}</td>
                  <td><a routerLink="/payslips" class="pf-link">Payslips</a></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </section>
  `,
  styles: [
    PF_PAGE_STYLES,
    `
      .pf-tiles {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
        gap: 16px;
        margin-top: 24px;
      }

      .pf-tile {
        display: flex;
        flex-direction: column;
        background: var(--pf-color-surface);
        border: 1px solid var(--pf-color-border);
        border-radius: var(--pf-radius);
        box-shadow: var(--pf-shadow);
        overflow: hidden;
        transition: box-shadow 0.15s ease, transform 0.15s ease;
      }

      .pf-tile:hover {
        transform: translateY(-1px);
        box-shadow: 0 2px 4px rgba(15, 23, 42, 0.08), 0 8px 20px rgba(15, 23, 42, 0.08);
      }

      .pf-tile__body {
        flex: 1;
        padding: 18px 20px;
        text-decoration: none;
        color: inherit;
      }

      .pf-tile__body h3 {
        margin: 0;
        font-size: 12px;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: var(--pf-color-ink-muted);
      }

      .pf-tile__figure {
        margin: 8px 0 6px;
        font-size: 30px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        color: var(--pf-color-primary);
      }

      .pf-tile__action {
        display: block;
        padding: 10px 20px;
        font-size: 13px;
        font-weight: 600;
        color: var(--pf-color-primary);
        background: #f1f5f9;
        border-top: 1px solid var(--pf-color-border);
        text-decoration: none;
      }

      .pf-tile__action:hover {
        background: #e2e8f0;
      }

      .pf-section {
        margin-top: 32px;
      }

      .pf-whoami {
        text-align: right;
      }
    `,
  ],
})
export class DashboardComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);

  readonly milestone = signal<MilestoneInfo | null>(null);
  readonly tenants = signal<Tenant[]>([]);
  readonly employees = signal<Employee[]>([]);
  readonly contracts = signal<EmploymentContract[]>([]);
  readonly payRuns = signal<PayRunSummary[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  readonly recentRuns = computed(() =>
    [...this.payRuns()]
      .sort((a, b) => b.calculated_at.localeCompare(a.calculated_at))
      .slice(0, 5),
  );

  readonly tiles = computed<Tile[]>(() => {
    const employees = this.employees();
    const active = employees.filter((e) => e.employment_status === 'active').length;
    const withoutContract = employees.filter(
      (e) => !this.contracts().some((c) => c.employee_id === e.id),
    ).length;
    const runs = this.payRuns();
    const due = sumMoney(
      runs.map((r) => sumMoney([r.total_paye_tax, r.total_employee_ni, r.total_employer_ni])),
    );

    return [
      {
        label: 'Employers',
        figure: String(this.tenants().length),
        detail: 'Tenant isolation, PAYE and Accounts Office references.',
        link: '/organisation',
        action: 'Add an employer',
        actionLink: '/organisation',
        permission: 'employees:read',
      },
      {
        label: 'Employees',
        figure: String(employees.length),
        detail: `${active} active, ${employees.length - active} on leave or left.`,
        link: '/employees',
        action: 'Add an employee',
        actionLink: '/employees/new',
        permission: 'employees:read',
      },
      {
        label: 'Contracts',
        figure: String(this.contracts().length),
        detail: withoutContract
          ? `${withoutContract} employees have no contract and cannot be paid.`
          : 'Every employee has a contract.',
        link: '/contracts',
        action: 'Add a contract',
        actionLink: '/contracts',
        permission: 'employees:read',
      },
      {
        label: 'Payroll runs',
        figure: String(runs.length),
        detail: runs.length ? 'PAYE, NI, net pay and ledger evidence.' : 'Nothing calculated yet.',
        link: '/pay-runs',
        action: 'Run payroll',
        actionLink: '/pay-runs',
        permission: 'payroll:read',
      },
      {
        label: 'Due to HMRC',
        figure: runs.length ? `£${due}` : '-',
        detail: 'PAYE plus both halves of NI, year to date.',
        link: '/reports',
        action: 'Open reports',
        actionLink: '/reports',
        permission: 'payroll:read',
      },
      {
        label: 'Payslips',
        figure: String(runs.reduce((total, r) => total + r.employee_count, 0)),
        detail: 'One per employee per calculated run.',
        link: '/payslips',
        action: 'View payslips',
        actionLink: '/payslips',
        permission: 'payroll:read',
      },
    ];
  });

  readonly visibleTiles = computed(() =>
    this.tiles().filter((tile) => this.auth.can(tile.permission)),
  );

  roleLabel(): string {
    const role = this.auth.role();
    return role ? role.replace(/_/g, ' ') : 'signed in';
  }

  hmrcDue(run: PayRunSummary): string {
    return sumMoney([run.total_paye_tax, run.total_employee_ni, run.total_employer_ni]);
  }

  ngOnInit(): void {
    // One round trip per resource, issued together. A tile showing a dash
    // because one call failed is better than a dashboard that shows nothing
    // because one call failed, so each falls back to empty.
    forkJoin({
      milestone: this.api.milestone().pipe(catchError(() => of(null))),
      tenants: this.api.listTenants().pipe(catchError(() => of([] as Tenant[]))),
      employees: this.api.listEmployees(500).pipe(catchError(() => of([] as Employee[]))),
      contracts: this.api.listContracts().pipe(catchError(() => of([] as EmploymentContract[]))),
      payRuns: this.api.listPayRuns().pipe(catchError(() => of([] as PayRunSummary[]))),
    }).subscribe({
      next: ({ milestone, tenants, employees, contracts, payRuns }) => {
        this.milestone.set(milestone);
        this.tenants.set(tenants);
        this.employees.set(employees);
        this.contracts.set(contracts);
        this.payRuns.set(payRuns);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.error.set(describeError(err));
        this.loading.set(false);
      },
    });
  }
}
