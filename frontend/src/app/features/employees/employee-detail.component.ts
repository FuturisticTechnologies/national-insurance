import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

import {
  ApiService,
  Employee,
  EmploymentContract,
  TaxCodeHistory,
} from '../../core/services/api.service';
import { describeError } from '../../shared/api-error';
import { PF_PAGE_STYLES } from '../../shared/page-styles';

/**
 * Everything the payroll engine knows about one person, on one screen: the
 * record itself, the contracts that set their pay, and the tax code history
 * that HMRC expects to be auditable.
 *
 * The three calls are issued together rather than in sequence. A contract or
 * tax-code lookup that fails degrades to an empty section - the employee is
 * still readable, which is the point of the page.
 */
@Component({
  selector: 'pf-employee-detail',
  standalone: true,
  imports: [CommonModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pf-page">
      <header class="pf-page__header">
        <div>
          <a routerLink="/employees" class="pf-link">&larr; Employees</a>
          @if (employee(); as e) {
            <h1>{{ e.first_name }} {{ e.last_name }}</h1>
            <p class="pf-muted">
              {{ e.job_title ?? 'No job title recorded' }} &middot; employee
              <code>{{ e.employee_number }}</code>
            </p>
          } @else {
            <h1>Employee</h1>
          }
        </div>
        @if (employee(); as e) {
          <div class="pf-head-actions">
            <span class="pf-pill" [class.pf-pill--active]="e.employment_status === 'active'">
              {{ e.employment_status }}
            </span>
            <a [routerLink]="['/employees', e.id, 'edit']" class="pf-button">Edit</a>
            <a routerLink="/payslips" class="pf-button pf-button--ghost">Payslips</a>
          </div>
        }
      </header>

      @if (loading()) {
        <p class="pf-muted">Loading...</p>
      } @else if (error()) {
        <p class="pf-error">{{ error() }}</p>
      } @else if (employee(); as e) {
        <div class="pf-card">
          <h2>Record</h2>
          <dl class="pf-dl">
            <div><dt>Email</dt><dd>{{ e.email }}</dd></div>
            <div><dt>NI number</dt><dd><code>{{ e.national_insurance_number }}</code></dd></div>
            <div><dt>NI category</dt><dd><code>{{ e.ni_category }}</code></dd></div>
            <div><dt>Tax code</dt><dd><code>{{ e.tax_code }}</code></dd></div>
            <div><dt>Started</dt><dd>{{ e.employment_start_date }}</dd></div>
            <div>
              <dt>Director</dt>
              <dd>
                @if (e.is_director) {
                  {{ e.director_ni_method }} basis, appointed
                  {{ e.director_appointment_date ?? 'date not recorded' }}
                } @else {
                  No
                }
              </dd>
            </div>
          </dl>
        </div>

        <div class="pf-card">
          <div class="pf-card__head">
            <h2>Employment contracts</h2>
            <a [routerLink]="['/contracts']" [queryParams]="{ employee: e.id }" class="pf-link">
              Add a contract
            </a>
          </div>
          @if (contracts().length === 0) {
            <p class="pf-muted">
              No contract yet. Without one there is no salary, so this employee cannot be included
              in a pay run.
            </p>
          } @else {
            <div class="pf-table-wrap pf-table-wrap--flush">
              <table class="pf-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Frequency</th>
                    <th class="pf-num">Annual salary</th>
                    <th class="pf-num">Weekly hours</th>
                    <th>From</th>
                    <th>To</th>
                    <th>Primary</th>
                  </tr>
                </thead>
                <tbody>
                  @for (c of contracts(); track c.id) {
                    <tr>
                      <td>{{ c.contract_type }}</td>
                      <td>{{ c.pay_frequency }}</td>
                      <td class="pf-num">
                        {{ c.annual_salary ? (+c.annual_salary | currency: c.currency) : '-' }}
                      </td>
                      <td class="pf-num">{{ c.weekly_hours ?? '-' }}</td>
                      <td>{{ c.effective_from }}</td>
                      <td>{{ c.effective_to ?? 'open' }}</td>
                      <td>{{ c.is_primary ? 'Yes' : 'No' }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>

        <div class="pf-card">
          <div class="pf-card__head">
            <h2>Tax code history</h2>
            <a [routerLink]="['/tax-codes']" [queryParams]="{ employee: e.id }" class="pf-link">
              Record a change
            </a>
          </div>
          @if (taxCodes().length === 0) {
            <p class="pf-muted">
              Nothing recorded. The code on the record above ({{ e.tax_code }}) is what payroll
              will use.
            </p>
          } @else {
            <div class="pf-table-wrap pf-table-wrap--flush">
              <table class="pf-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Basis</th>
                    <th>Status</th>
                    <th>Source</th>
                    <th>Notice</th>
                    <th>From</th>
                    <th>To</th>
                  </tr>
                </thead>
                <tbody>
                  @for (t of taxCodes(); track t.id) {
                    <tr>
                      <td><code>{{ t.tax_code }}</code></td>
                      <td>{{ t.tax_basis }}</td>
                      <td>
                        <span class="pf-pill" [class.pf-pill--active]="t.status === 'active'">
                          {{ t.status }}
                        </span>
                      </td>
                      <td>{{ t.source }}</td>
                      <td>{{ t.notice_reference ?? '-' }}</td>
                      <td>{{ t.effective_from }}</td>
                      <td>{{ t.effective_to ?? 'open' }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>
      }
    </section>
  `,
  styles: [
    PF_PAGE_STYLES,
    `
      .pf-head-actions {
        display: flex;
        align-items: center;
        gap: 12px;
      }

      .pf-card__head {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 16px;
      }

      .pf-table-wrap--flush {
        margin-top: 8px;
        box-shadow: none;
        border: 1px solid var(--pf-color-border);
      }

      .pf-dl {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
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
export class EmployeeDetailComponent implements OnInit {
  private readonly api = inject(ApiService);

  /** Bound from the route parameter by withComponentInputBinding(). */
  readonly id = input.required<string>();

  readonly employee = signal<Employee | null>(null);
  readonly contracts = signal<EmploymentContract[]>([]);
  readonly taxCodes = signal<TaxCodeHistory[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    const employeeId = this.id();
    forkJoin({
      employee: this.api.getEmployee(employeeId),
      contracts: this.api.listContracts(employeeId).pipe(catchError(() => of([]))),
      taxCodes: this.api.listTaxCodeHistory(employeeId).pipe(catchError(() => of([]))),
    }).subscribe({
      next: ({ employee, contracts, taxCodes }) => {
        this.employee.set(employee);
        this.contracts.set(contracts);
        this.taxCodes.set(taxCodes);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.error.set(describeError(err));
        this.loading.set(false);
      },
    });
  }
}
