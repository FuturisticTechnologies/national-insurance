import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

import {
  ApiService,
  Employee,
  EmploymentContract,
  PayRun,
  PayRunLine,
} from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { describeError } from '../../shared/api-error';
import { PF_PAGE_STYLES } from '../../shared/page-styles';
import { periodLabel, taxYearLabel } from '../../shared/uk-formats';

interface MyPayslip {
  runId: string;
  period: string;
  paymentDate: string;
  line: PayRunLine;
}

/**
 * What one employee sees about themselves: their record and their payslips.
 *
 * The sign-in is matched to an employee by email address. That is a real link
 * rather than a convenient one - an employee self-service account is created
 * for a person who is already on the payroll, and the email is what both
 * records agree on. When there is no match the screen says so plainly instead
 * of showing an empty list that looks like "you have never been paid".
 *
 * Nothing here is a security boundary. An administrator signing in still gets
 * every payslip from the API, because the API decides that; this screen simply
 * shows the one person's view. Restricting the data itself would need
 * row-level scoping on the employee self-service role, which is a server
 * change, not a screen.
 */
@Component({
  selector: 'pf-self-service',
  standalone: true,
  imports: [CommonModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pf-page">
      <header class="pf-page__header">
        <div>
          <h1>My payroll</h1>
          <p class="pf-muted">Your record, your contract and every payslip issued to you.</p>
        </div>
      </header>

      @if (loading()) {
        <p class="pf-muted">Loading...</p>
      } @else if (error()) {
        <p class="pf-error">{{ error() }}</p>
      } @else if (!me()) {
        <div class="pf-empty">
          <p>No employee record is linked to this sign-in.</p>
          <p class="pf-muted">
            Self-service matches your sign-in to an employee by email address. This account
            <code>{{ signedInAs() }}</code> does not match any employee, which is normal for an
            administrator account - it is a login, not a person on the payroll.
          </p>
          <p class="pf-muted">
            To see this screen with data, create an employee with the same email address as the
            sign-in, or sign in as one.
          </p>
          <p><a routerLink="/employees" class="pf-button pf-button--ghost">Employee list</a></p>
        </div>
      } @else if (me(); as employee) {
        <div class="pf-card">
          <h2>{{ employee.first_name }} {{ employee.last_name }}</h2>
          <dl class="pf-dl">
            <div><dt>Employee number</dt><dd><code>{{ employee.employee_number }}</code></dd></div>
            <div><dt>Tax code</dt><dd><code>{{ employee.tax_code }}</code></dd></div>
            <div><dt>NI category</dt><dd><code>{{ employee.ni_category }}</code></dd></div>
            <div><dt>Started</dt><dd>{{ employee.employment_start_date }}</dd></div>
            <div><dt>Status</dt>
              <dd>
                <span class="pf-pill" [class.pf-pill--active]="employee.employment_status === 'active'">
                  {{ employee.employment_status }}
                </span>
              </dd>
            </div>
          </dl>
        </div>

        @if (contract(); as c) {
          <div class="pf-card">
            <h2>Contract</h2>
            <dl class="pf-dl">
              <div><dt>Type</dt><dd>{{ c.contract_type }}</dd></div>
              <div><dt>Paid</dt><dd>{{ c.pay_frequency }}</dd></div>
              <div>
                <dt>Annual salary</dt>
                <dd>{{ c.annual_salary ? (+c.annual_salary | currency: c.currency) : '-' }}</dd>
              </div>
              <div><dt>Weekly hours</dt><dd>{{ c.weekly_hours ?? '-' }}</dd></div>
            </dl>
          </div>
        }

        <h2 class="pf-section">My payslips</h2>
        @if (payslips().length === 0) {
          <div class="pf-empty">
            <p>No payslips yet.</p>
            <p class="pf-muted">One appears here for every pay run you are included in.</p>
          </div>
        } @else {
          <div class="pf-table-wrap">
            <table class="pf-table">
              <thead>
                <tr>
                  <th>Period</th>
                  <th>Paid</th>
                  <th class="pf-num">Gross</th>
                  <th class="pf-num">Tax</th>
                  <th class="pf-num">NI</th>
                  <th class="pf-num">Net</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (slip of payslips(); track slip.runId) {
                  <tr>
                    <td>{{ slip.period }}</td>
                    <td>{{ slip.paymentDate }}</td>
                    <td class="pf-num">{{ +slip.line.gross_pay | currency: slip.line.currency }}</td>
                    <td class="pf-num">{{ +slip.line.paye_tax | currency: slip.line.currency }}</td>
                    <td class="pf-num">
                      {{ +slip.line.employee_ni | currency: slip.line.currency }}
                    </td>
                    <td class="pf-num">{{ +slip.line.net_pay | currency: slip.line.currency }}</td>
                    <td>
                      <a
                        [routerLink]="['/payslips', slip.runId, slip.line.employee_id]"
                        class="pf-link"
                      >
                        View
                      </a>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      }
    </section>
  `,
  styles: [
    PF_PAGE_STYLES,
    `
      .pf-dl {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
        gap: 16px;
        margin: 0;
      }

      .pf-dl dt {
        font-size: 12px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--pf-color-ink-muted);
      }

      .pf-dl dd {
        margin: 4px 0 0;
        font-size: 14px;
      }
    `,
  ],
})
export class SelfServiceComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);

  readonly me = signal<Employee | null>(null);
  readonly contract = signal<EmploymentContract | null>(null);
  readonly payslips = signal<MyPayslip[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  signedInAs(): string {
    return this.auth.email() ?? 'this account';
  }

  ngOnInit(): void {
    const email = this.auth.email()?.toLowerCase();

    forkJoin({
      employees: this.api.listEmployees().pipe(catchError(() => of([] as Employee[]))),
      runs: this.api.listPayRuns().pipe(catchError(() => of([]))),
    }).subscribe({
      next: ({ employees, runs }) => {
        const mine = email
          ? (employees.find((e) => e.email.toLowerCase() === email) ?? null)
          : null;
        this.me.set(mine);
        if (!mine) {
          this.loading.set(false);
          return;
        }

        this.api.listContracts(mine.id).subscribe({
          next: (contracts) =>
            this.contract.set(contracts.find((c) => c.is_primary) ?? contracts[0] ?? null),
          error: () => {
            // The payslips are the point of the screen; a missing contract
            // hides one panel rather than the page.
          },
        });

        if (runs.length === 0) {
          this.loading.set(false);
          return;
        }

        forkJoin(runs.map((r) => this.api.getPayRun(r.id))).subscribe({
          next: (full: PayRun[]) => {
            this.payslips.set(
              full
                .map((run) => {
                  const line = run.lines.find((l) => l.employee_id === mine.id);
                  return line
                    ? {
                        runId: run.id,
                        period: `${periodLabel(run.pay_period.pay_frequency, run.pay_period.period_number)}, ${taxYearLabel(run.pay_period.tax_year)}`,
                        paymentDate: run.pay_period.payment_date,
                        line,
                      }
                    : null;
                })
                .filter((slip): slip is MyPayslip => slip !== null)
                .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate)),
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
