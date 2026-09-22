import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ApiService, PayRun, PayRunLine } from '../../core/services/api.service';
import { describeError } from '../../shared/api-error';
import { PF_PAGE_STYLES } from '../../shared/page-styles';
import { periodLabel, taxYearLabel } from '../../shared/uk-formats';

/**
 * One employee's payslip for one pay run.
 *
 * Everything here is already calculated and stored - the payroll engine
 * records the thresholds it used, the allowance it applied and the
 * year-to-date position, not just the answer. So this screen adds no
 * arithmetic of its own beyond summing the line items it displays; if a
 * figure looks wrong the engine is wrong, and the payslip will say so rather
 * than quietly reconciling it.
 *
 * The employer NI figure is shown deliberately. It is not deducted from the
 * employee and does not belong on a statutory payslip, but this is an admin
 * view rather than the employee's copy, and it is the number the employer is
 * actually asked to pay.
 */
@Component({
  selector: 'pf-payslip',
  standalone: true,
  imports: [CommonModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pf-page">
      @if (loading()) {
        <p class="pf-muted">Loading...</p>
      } @else if (error()) {
        <p class="pf-error">{{ error() }}</p>
      } @else if (line(); as l) {
        <header class="pf-page__header pf-noprint">
          <div>
            <a routerLink="/payslips" class="pf-link">&larr; Payslips</a>
            <h1>{{ l.employee_name }}</h1>
            <p class="pf-muted">
              {{ periodTitle() }} &middot; paid {{ run()?.pay_period?.payment_date }}
            </p>
          </div>
          <button type="button" class="pf-button" (click)="print()">Print</button>
        </header>

        <article class="pf-payslip">
          <div class="pf-payslip__head">
            <div>
              <strong>{{ l.employee_name }}</strong>
              <p class="pf-muted">
                Employee {{ l.employee_number }} &middot; NI category {{ l.ni_category }} &middot;
                tax code {{ l.tax_code }}
                ({{ l.tax_basis === 'cumulative' ? 'cumulative' : 'week 1 / month 1' }})
              </p>
            </div>
            <div class="pf-payslip__period">
              <strong>{{ periodTitle() }}</strong>
              <p class="pf-muted">
                {{ run()?.pay_period?.period_start }} to {{ run()?.pay_period?.period_end }}
              </p>
            </div>
          </div>

          <div class="pf-payslip__cols">
            <section>
              <h2>Payments</h2>
              <table class="pf-table pf-table--slip">
                <tbody>
                  <tr>
                    <td>Basic pay</td>
                    <td class="pf-num">{{ +l.base_salary | currency: l.currency }}</td>
                  </tr>
                  @for (item of earnings(); track item.id) {
                    <tr>
                      <td>
                        {{ item.description }}
                        @if (!item.taxable) {
                          <span class="pf-pill">non-taxable</span>
                        }
                      </td>
                      <td class="pf-num">{{ +item.amount | currency: l.currency }}</td>
                    </tr>
                  }
                  <tr class="pf-total">
                    <td>Gross pay</td>
                    <td class="pf-num">{{ +l.gross_pay | currency: l.currency }}</td>
                  </tr>
                </tbody>
              </table>
            </section>

            <section>
              <h2>Deductions</h2>
              <table class="pf-table pf-table--slip">
                <tbody>
                  <tr>
                    <td>PAYE income tax</td>
                    <td class="pf-num">{{ +l.paye_tax | currency: l.currency }}</td>
                  </tr>
                  <tr>
                    <td>National Insurance</td>
                    <td class="pf-num">{{ +l.employee_ni | currency: l.currency }}</td>
                  </tr>
                  @for (item of deductions(); track item.id) {
                    <tr>
                      <td>{{ item.description }}</td>
                      <td class="pf-num">{{ +item.amount | currency: l.currency }}</td>
                    </tr>
                  }
                  <tr class="pf-total">
                    <td>Total deductions</td>
                    <td class="pf-num">{{ +l.total_deductions | currency: l.currency }}</td>
                  </tr>
                </tbody>
              </table>
            </section>
          </div>

          <div class="pf-payslip__net">
            <span>Net pay</span>
            <strong>{{ +l.net_pay | currency: l.currency }}</strong>
          </div>

          <div class="pf-payslip__cols">
            <section>
              <h2>Year to date</h2>
              <table class="pf-table pf-table--slip">
                <tbody>
                  <tr>
                    <td>Taxable pay this period</td>
                    <td class="pf-num">{{ +l.taxable_pay | currency: l.currency }}</td>
                  </tr>
                  <tr>
                    <td>Tax due to date</td>
                    <td class="pf-num">{{ +l.tax_due_to_date | currency: l.currency }}</td>
                  </tr>
                  <tr>
                    <td>Tax paid to date</td>
                    <td class="pf-num">{{ +l.tax_paid_to_date | currency: l.currency }}</td>
                  </tr>
                  <tr>
                    <td>Employee NI to date</td>
                    <td class="pf-num">
                      {{ +l.employee_ni_due_to_date | currency: l.currency }}
                    </td>
                  </tr>
                  <tr>
                    <td>Employer NI to date</td>
                    <td class="pf-num">
                      {{ +l.employer_ni_due_to_date | currency: l.currency }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </section>

            <section>
              <h2>How this was calculated</h2>
              <table class="pf-table pf-table--slip">
                <tbody>
                  <tr>
                    <td>Free pay (tax allowance)</td>
                    <td class="pf-num">{{ +l.tax_allowance | currency: l.currency }}</td>
                  </tr>
                  <tr>
                    <td>NIable pay</td>
                    <td class="pf-num">{{ +l.niable_pay | currency: l.currency }}</td>
                  </tr>
                  <tr>
                    <td>NI primary threshold</td>
                    <td class="pf-num">{{ +l.ni_primary_threshold | currency: l.currency }}</td>
                  </tr>
                  <tr>
                    <td>NI secondary threshold</td>
                    <td class="pf-num">{{ +l.ni_secondary_threshold | currency: l.currency }}</td>
                  </tr>
                  <tr>
                    <td>Upper earnings limit</td>
                    <td class="pf-num">{{ +l.ni_upper_earnings_limit | currency: l.currency }}</td>
                  </tr>
                  <tr>
                    <td>NI basis</td>
                    <td class="pf-num">{{ l.ni_calculation_basis }}</td>
                  </tr>
                </tbody>
              </table>
              <p class="pf-muted pf-footnote">
                Employer NI of {{ +l.employer_ni | currency: l.currency }} is paid by the employer
                and is not deducted from this employee.
              </p>
            </section>
          </div>

          <footer class="pf-payslip__foot pf-muted">
            Calculated {{ run()?.calculated_at }} by engine {{ run()?.calculation_version }}.
            @if (run()?.ledger_entry_hash) {
              Ledger hash <code>{{ run()?.ledger_entry_hash }}</code>.
            }
          </footer>
        </article>
      }
    </section>
  `,
  styles: [
    PF_PAGE_STYLES,
    `
      .pf-payslip {
        margin-top: 24px;
        padding: 28px;
        background: var(--pf-color-surface);
        border: 1px solid var(--pf-color-border);
        border-radius: var(--pf-radius);
        box-shadow: var(--pf-shadow);
      }

      .pf-payslip__head {
        display: flex;
        justify-content: space-between;
        gap: 24px;
        flex-wrap: wrap;
        padding-bottom: 20px;
        border-bottom: 2px solid var(--pf-color-primary);
      }

      .pf-payslip__period {
        text-align: right;
      }

      .pf-payslip__cols {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
        gap: 28px;
        margin-top: 24px;
      }

      .pf-table--slip {
        min-width: 0;

        td {
          white-space: normal;
          padding: 9px 0;
        }

        .pf-total td {
          font-weight: 700;
          border-top: 1px solid var(--pf-color-ink);
          border-bottom: none;
        }
      }

      .pf-payslip__net {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-top: 24px;
        padding: 16px 20px;
        background: var(--pf-color-primary);
        color: #fff;
        border-radius: var(--pf-radius);
        font-size: 18px;
      }

      .pf-payslip__foot {
        margin-top: 24px;
        padding-top: 16px;
        border-top: 1px solid var(--pf-color-border);
        font-size: 12px;
      }

      .pf-footnote {
        margin-top: 12px;
        font-size: 12px;
      }

      h2 {
        font-size: 13px;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: var(--pf-color-ink-muted);
        margin: 0 0 4px;
      }

      /* A payslip gets printed. Drop the shell and the actions, keep the slip. */
      @media print {
        .pf-noprint {
          display: none;
        }

        .pf-payslip {
          margin: 0;
          border: none;
          box-shadow: none;
          padding: 0;
        }

        .pf-payslip__net {
          background: transparent;
          color: var(--pf-color-ink);
          border: 2px solid var(--pf-color-ink);
        }
      }
    `,
  ],
})
export class PayslipComponent implements OnInit {
  private readonly api = inject(ApiService);

  readonly runId = input.required<string>();
  readonly employeeId = input.required<string>();

  readonly run = signal<PayRun | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  readonly line = computed<PayRunLine | null>(
    () => this.run()?.lines.find((l) => l.employee_id === this.employeeId()) ?? null,
  );

  readonly earnings = computed(
    () => this.line()?.items.filter((i) => i.item_type === 'earning') ?? [],
  );
  readonly deductions = computed(
    () => this.line()?.items.filter((i) => i.item_type === 'deduction') ?? [],
  );

  periodTitle(): string {
    const period = this.run()?.pay_period;
    if (!period) {
      return '';
    }
    return `${periodLabel(period.pay_frequency, period.period_number)}, ${taxYearLabel(period.tax_year)}`;
  }

  print(): void {
    window.print();
  }

  ngOnInit(): void {
    this.api.getPayRun(this.runId()).subscribe({
      next: (run) => {
        this.run.set(run);
        if (!run.lines.some((l) => l.employee_id === this.employeeId())) {
          this.error.set('That employee was not included in this pay run.');
        }
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.error.set(describeError(err));
        this.loading.set(false);
      },
    });
  }
}
