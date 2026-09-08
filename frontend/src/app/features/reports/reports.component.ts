import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';

import { ApiService, Employee, PayRun } from '../../core/services/api.service';
import { describeError } from '../../shared/api-error';
import { sumMoney } from '../../shared/money';
import { PF_PAGE_STYLES } from '../../shared/page-styles';
import { periodLabel, taxYearLabel } from '../../shared/uk-formats';
import { LiabilityChartComponent, LiabilityPoint } from './liability-chart.component';
import { PowerBiComponent } from './power-bi.component';
import { WorkforceChartsComponent } from './workforce-charts.component';

interface PeriodRow {
  runId: string;
  label: string;
  paymentDate: string;
  employees: number;
  gross: string;
  paye: string;
  employeeNi: string;
  employerNi: string;
  hmrcDue: string;
  net: string;
  employerCost: string;
  currency: string;
}

interface EmployeeYtdRow {
  employeeId: string;
  name: string;
  employeeNumber: string;
  periods: number;
  gross: string;
  paye: string;
  employeeNi: string;
  employerNi: string;
  net: string;
  currency: string;
}

/**
 * What the employer owes and what the year looks like so far.
 *
 * The single number an employer actually needs each month is the HMRC
 * liability - PAYE plus both halves of National Insurance - because that is
 * the payment due to the Accounts Office by the 22nd. It is not stored
 * anywhere: the pay run records its three components separately, and adding
 * them is this screen's job.
 *
 * Every total here is summed in integer pence (see shared/money). Reducing
 * over `+value` would be shorter and would drift by pennies across a year,
 * which is exactly the sort of discrepancy that costs a day to find.
 */
@Component({
  selector: 'pf-reports',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    LiabilityChartComponent,
    PowerBiComponent,
    WorkforceChartsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pf-page">
      <header class="pf-page__header">
        <div>
          <h1>Reports</h1>
          <p class="pf-muted">
            Employer liability per period and year to date. PAYE, employee NI and employer NI are
            one payment to HMRC, due by the 22nd of the following month.
          </p>
        </div>
      </header>

      @if (loading()) {
        <p class="pf-muted">Loading...</p>
      } @else if (error()) {
        <p class="pf-error">{{ error() }}</p>
      } @else if (periods().length === 0) {
        <div class="pf-empty">
          <p>Nothing to report yet.</p>
          <p class="pf-muted">Reports are built from calculated pay runs.</p>
          <p><a routerLink="/pay-runs" class="pf-button">Go to payroll runs</a></p>
        </div>
      } @else {
        <div class="pf-headline">
          <article>
            <h3>Due to HMRC, year to date</h3>
            <p class="pf-headline__figure">{{ +totals().hmrcDue | currency: currency() }}</p>
            <p class="pf-muted">
              {{ +totals().paye | currency: currency() }} PAYE +
              {{ +totals().employeeNi | currency: currency() }} employee NI +
              {{ +totals().employerNi | currency: currency() }} employer NI
            </p>
          </article>
          <article>
            <h3>Total employer cost</h3>
            <p class="pf-headline__figure">{{ +totals().employerCost | currency: currency() }}</p>
            <p class="pf-muted">Gross pay plus employer NI, across {{ periods().length }} runs.</p>
          </article>
          <article>
            <h3>Net paid to employees</h3>
            <p class="pf-headline__figure">{{ +totals().net | currency: currency() }}</p>
            <p class="pf-muted">What actually left the bank.</p>
          </article>
        </div>

        <div class="pf-charts">
          <pf-liability-chart [points]="liabilityPoints()" />
        </div>

        <h2 class="pf-section">By period</h2>
        <div class="pf-table-wrap">
          <table class="pf-table">
            <thead>
              <tr>
                <th>Period</th>
                <th>Paid</th>
                <th class="pf-num">Employees</th>
                <th class="pf-num">Gross</th>
                <th class="pf-num">PAYE</th>
                <th class="pf-num">Employee NI</th>
                <th class="pf-num">Employer NI</th>
                <th class="pf-num">Due to HMRC</th>
                <th class="pf-num">Net paid</th>
              </tr>
            </thead>
            <tbody>
              @for (p of periods(); track p.runId) {
                <tr>
                  <td>
                    <a [routerLink]="['/payslips']" class="pf-link">{{ p.label }}</a>
                  </td>
                  <td>{{ p.paymentDate }}</td>
                  <td class="pf-num">{{ p.employees }}</td>
                  <td class="pf-num">{{ +p.gross | currency: p.currency }}</td>
                  <td class="pf-num">{{ +p.paye | currency: p.currency }}</td>
                  <td class="pf-num">{{ +p.employeeNi | currency: p.currency }}</td>
                  <td class="pf-num">{{ +p.employerNi | currency: p.currency }}</td>
                  <td class="pf-num pf-strong">{{ +p.hmrcDue | currency: p.currency }}</td>
                  <td class="pf-num">{{ +p.net | currency: p.currency }}</td>
                </tr>
              }
            </tbody>
            <tfoot>
              <tr>
                <td colspan="3"><strong>Year to date</strong></td>
                <td class="pf-num"><strong>{{ +totals().gross | currency: currency() }}</strong></td>
                <td class="pf-num"><strong>{{ +totals().paye | currency: currency() }}</strong></td>
                <td class="pf-num">
                  <strong>{{ +totals().employeeNi | currency: currency() }}</strong>
                </td>
                <td class="pf-num">
                  <strong>{{ +totals().employerNi | currency: currency() }}</strong>
                </td>
                <td class="pf-num">
                  <strong>{{ +totals().hmrcDue | currency: currency() }}</strong>
                </td>
                <td class="pf-num"><strong>{{ +totals().net | currency: currency() }}</strong></td>
              </tr>
            </tfoot>
          </table>
        </div>

        <h2 class="pf-section">By employee, year to date</h2>
        <p class="pf-muted">
          The figures a P60 is built from. Employer NI is shown because it is part of the cost of
          employing somebody, not because it appears on their P60.
        </p>
        <div class="pf-table-wrap">
          <table class="pf-table">
            <thead>
              <tr>
                <th>Employee</th>
                <th class="pf-num">Periods</th>
                <th class="pf-num">Gross</th>
                <th class="pf-num">PAYE</th>
                <th class="pf-num">Employee NI</th>
                <th class="pf-num">Employer NI</th>
                <th class="pf-num">Net</th>
              </tr>
            </thead>
            <tbody>
              @for (e of employeeYtd(); track e.employeeId) {
                <tr>
                  <td>
                    <a [routerLink]="['/employees', e.employeeId]" class="pf-link">
                      {{ e.name }}
                    </a>
                    <span class="pf-muted"> {{ e.employeeNumber }}</span>
                  </td>
                  <td class="pf-num">{{ e.periods }}</td>
                  <td class="pf-num">{{ +e.gross | currency: e.currency }}</td>
                  <td class="pf-num">{{ +e.paye | currency: e.currency }}</td>
                  <td class="pf-num">{{ +e.employeeNi | currency: e.currency }}</td>
                  <td class="pf-num">{{ +e.employerNi | currency: e.currency }}</td>
                  <td class="pf-num">{{ +e.net | currency: e.currency }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <h2 class="pf-section">Workforce</h2>
        <pf-workforce-charts [employees]="employees()" />
      }

      <h2 class="pf-section">Business intelligence</h2>
      <pf-power-bi />
    </section>
  `,
  styles: [
    PF_PAGE_STYLES,
    `
      .pf-headline {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
        gap: 16px;
        margin-top: 24px;
      }

      .pf-headline article {
        padding: 20px 22px;
        background: var(--pf-color-surface);
        border: 1px solid var(--pf-color-border);
        border-radius: var(--pf-radius);
        box-shadow: var(--pf-shadow);
      }

      .pf-headline h3 {
        margin: 0;
        font-size: 12px;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: var(--pf-color-ink-muted);
      }

      .pf-headline__figure {
        margin: 8px 0 6px;
        font-size: 28px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }

      .pf-section {
        margin-top: 32px;
      }

      .pf-charts {
        margin-top: 24px;
      }

      .pf-strong {
        font-weight: 700;
      }

      tfoot td {
        background: #f8fafc;
        border-top: 2px solid var(--pf-color-border);
      }
    `,
  ],
})
export class ReportsComponent implements OnInit {
  private readonly api = inject(ApiService);

  readonly runs = signal<PayRun[]>([]);
  readonly employees = signal<Employee[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  readonly currency = computed(() => this.runs()[0]?.currency ?? 'GBP');

  readonly liabilityPoints = computed<LiabilityPoint[]>(() =>
    this.periods().map((p) => ({
      label: p.label,
      paye: p.paye,
      employeeNi: p.employeeNi,
      employerNi: p.employerNi,
      currency: p.currency,
    })),
  );

  readonly periods = computed<PeriodRow[]>(() =>
    this.runs().map((run) => ({
      runId: run.id,
      label: `${periodLabel(run.pay_period.pay_frequency, run.pay_period.period_number)}, ${taxYearLabel(run.pay_period.tax_year)}`,
      paymentDate: run.pay_period.payment_date,
      employees: run.employee_count,
      gross: run.gross_earnings,
      paye: run.total_paye_tax,
      employeeNi: run.total_employee_ni,
      employerNi: run.total_employer_ni,
      // The one figure the employer is asked for, and the one the pay run
      // does not store: PAYE plus both halves of National Insurance.
      hmrcDue: sumMoney([run.total_paye_tax, run.total_employee_ni, run.total_employer_ni]),
      net: run.net_pay,
      employerCost: run.employer_payroll_cost,
      currency: run.currency,
    })),
  );

  readonly totals = computed(() => {
    const rows = this.periods();
    return {
      gross: sumMoney(rows.map((r) => r.gross)),
      paye: sumMoney(rows.map((r) => r.paye)),
      employeeNi: sumMoney(rows.map((r) => r.employeeNi)),
      employerNi: sumMoney(rows.map((r) => r.employerNi)),
      hmrcDue: sumMoney(rows.map((r) => r.hmrcDue)),
      net: sumMoney(rows.map((r) => r.net)),
      employerCost: sumMoney(rows.map((r) => r.employerCost)),
    };
  });

  readonly employeeYtd = computed<EmployeeYtdRow[]>(() => {
    const byEmployee = new Map<string, EmployeeYtdRow>();
    for (const run of this.runs()) {
      for (const line of run.lines) {
        const existing = byEmployee.get(line.employee_id);
        if (existing) {
          existing.periods += 1;
          existing.gross = sumMoney([existing.gross, line.gross_pay]);
          existing.paye = sumMoney([existing.paye, line.paye_tax]);
          existing.employeeNi = sumMoney([existing.employeeNi, line.employee_ni]);
          existing.employerNi = sumMoney([existing.employerNi, line.employer_ni]);
          existing.net = sumMoney([existing.net, line.net_pay]);
        } else {
          byEmployee.set(line.employee_id, {
            employeeId: line.employee_id,
            name: line.employee_name,
            employeeNumber: line.employee_number,
            periods: 1,
            gross: line.gross_pay,
            paye: line.paye_tax,
            employeeNi: line.employee_ni,
            employerNi: line.employer_ni,
            net: line.net_pay,
            currency: line.currency,
          });
        }
      }
    }
    return [...byEmployee.values()].sort((a, b) => a.name.localeCompare(b.name));
  });

  ngOnInit(): void {
    // Summaries do not carry the pay period or the per-employee lines, and
    // both are needed here, so each run is fetched in full. Fine at the scale
    // of a tax year: twelve requests for a monthly payroll, issued together.
    this.api.listEmployees().subscribe({
      next: (employees) => this.employees.set(employees),
      error: () => {
        // The workforce charts are additive; the liability report does not
        // depend on them.
      },
    });

    this.api.listPayRuns().subscribe({
      next: (summaries) => {
        if (summaries.length === 0) {
          this.loading.set(false);
          return;
        }
        forkJoin(summaries.map((s) => this.api.getPayRun(s.id))).subscribe({
          next: (runs) => {
            this.runs.set(
              [...runs].sort((a, b) =>
                a.pay_period.payment_date.localeCompare(b.pay_period.payment_date),
              ),
            );
            this.loading.set(false);
          },
          error: (err: unknown) => {
            this.error.set(describeError(err));
            this.loading.set(false);
          },
        });
      },
      error: (err: unknown) => {
        this.error.set(describeError(err));
        this.loading.set(false);
      },
    });
  }
}
