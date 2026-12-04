import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

import {
  ApiService,
  CatalogItem,
  Employee,
  EmploymentContract,
  EmploymentContractCreate,
  PayFrequency,
} from '../../core/services/api.service';
import { describeError } from '../../shared/api-error';
import { PF_PAGE_STYLES } from '../../shared/page-styles';
import { PF_STATE_BLOCKS } from '../../shared/state-blocks.component';
import { enumLabel, formatDate } from '../../shared/uk-formats';

/**
 * Employment contracts: the record that says what somebody is paid and how
 * often. The API has had GET and POST since Milestone 2 and nothing in the
 * product called either, so salaries could only be set with curl.
 *
 * A pay run reads the contract to find gross pay, which makes this the missing
 * link between "an employee exists" and "payroll can calculate anything".
 */
@Component({
  selector: 'pf-contracts',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, ...PF_STATE_BLOCKS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pf-page">
      <header class="pf-page__header">
        <div>
          <h1>Employment contracts</h1>
          <p class="pf-muted">
            Salary, hours and pay frequency per employee. A pay run takes gross pay from the
            primary contract in force on the payment date.
          </p>
        </div>
      </header>

      <form class="pf-card" [formGroup]="form" (ngSubmit)="submit()">
        <h2>Add a contract</h2>

        @if (employees().length === 0) {
          <p class="pf-muted">
            There are no employees yet, so there is nothing to attach a contract to.
            <a routerLink="/employees/new" class="pf-link">Create an employee first.</a>
          </p>
        } @else {
          <div class="pf-form-grid">
            <div class="pf-field" [class.pf-field--invalid]="invalid('employee_id')">
              <label for="employee_id">Employee</label>
              <select id="employee_id" formControlName="employee_id">
                <option value="">Select an employee</option>
                @for (e of employees(); track e.id) {
                  <option [value]="e.id">
                    {{ e.first_name }} {{ e.last_name }} ({{ e.employee_number }})
                  </option>
                }
              </select>
              @if (invalid('employee_id')) {
                <span class="pf-field__error">Choose an employee.</span>
              }
            </div>

            <div class="pf-field">
              <label for="contract_type">Contract type</label>
              <select id="contract_type" formControlName="contract_type">
                @for (t of contractTypes(); track t.code) {
                  <option [value]="t.code">{{ t.label }}</option>
                }
              </select>
            </div>

            <div class="pf-field">
              <label for="pay_frequency">Pay frequency</label>
              <select id="pay_frequency" formControlName="pay_frequency">
                @for (f of payFrequencies(); track f.code) {
                  <option [value]="f.code">
                    {{ f.label }} ({{ f.periods_per_tax_year }} periods)
                  </option>
                }
              </select>
            </div>

            <div class="pf-field" [class.pf-field--invalid]="invalid('annual_salary')">
              <label for="annual_salary">Annual salary (GBP)</label>
              <input
                id="annual_salary"
                type="number"
                min="0"
                step="0.01"
                formControlName="annual_salary"
              />
              @if (invalid('annual_salary')) {
                <span class="pf-field__error">Enter an amount of zero or more.</span>
              }
            </div>

            <div class="pf-field">
              <label for="weekly_hours">Weekly hours</label>
              <input
                id="weekly_hours"
                type="number"
                min="0"
                step="0.25"
                formControlName="weekly_hours"
              />
              <span class="pf-field__hint">Used for statutory pay averaging.</span>
            </div>

            <div class="pf-field" [class.pf-field--invalid]="invalid('effective_from')">
              <label for="effective_from">Effective from</label>
              <input id="effective_from" type="date" formControlName="effective_from" />
              @if (invalid('effective_from')) {
                <span class="pf-field__error">Required.</span>
              }
            </div>

            <div class="pf-field">
              <label for="effective_to">Effective to</label>
              <input id="effective_to" type="date" formControlName="effective_to" />
              <span class="pf-field__hint">Leave blank for an open-ended contract.</span>
            </div>

            <div class="pf-field pf-check">
              <input id="is_primary" type="checkbox" formControlName="is_primary" />
              <label for="is_primary">Primary contract</label>
            </div>
          </div>

          <div class="pf-actions">
            <button type="submit" class="pf-button" [disabled]="saving()">
              {{ saving() ? 'Saving...' : 'Add contract' }}
            </button>
            @if (form.touched && form.invalid) {
              <span class="pf-field__error">Some fields above need attention.</span>
            }
          </div>
        }

        @if (error()) {
          <p class="pf-error">{{ error() }}</p>
        }
        @if (created()) {
          <p class="pf-ok">Contract added.</p>
        }
      </form>

      @if (loading()) {
        <pf-loading label="Loading contracts..." />
      } @else if (loadError()) {
        <pf-error-banner
          title="Could not load contracts"
          [message]="loadError()!"
          (retry)="retry()"
        />
      } @else if (contracts().length === 0) {
        <pf-empty-state title="No contracts recorded yet.">
          <p class="pf-muted">Employees without a contract are skipped by the payroll engine.</p>
        </pf-empty-state>
      } @else {
        <div class="pf-table-wrap">
          <table class="pf-table">
            <thead>
              <tr>
                <th>Employee</th>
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
                  <td>
                    <a [routerLink]="['/employees', c.employee_id]" class="pf-link">
                      {{ employeeName(c.employee_id) }}
                    </a>
                  </td>
                  <td>{{ enumLabel(c.contract_type, contractTypes()) }}</td>
                  <td>{{ enumLabel(c.pay_frequency, payFrequencies()) }}</td>
                  <td class="pf-num">
                    {{ c.annual_salary ? (+c.annual_salary | currency: c.currency) : '-' }}
                  </td>
                  <td class="pf-num">{{ c.weekly_hours ?? '-' }}</td>
                  <td>{{ formatDate(c.effective_from) }}</td>
                  <td>{{ formatDate(c.effective_to, 'Open-ended') }}</td>
                  <td>{{ c.is_primary ? 'Yes' : 'No' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </section>
  `,
  styles: [PF_PAGE_STYLES],
})
export class ContractsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly route = inject(ActivatedRoute);

  readonly formatDate = formatDate;
  readonly enumLabel = enumLabel;
  readonly contracts = signal<EmploymentContract[]>([]);
  readonly loadError = signal<string | null>(null);
  readonly employees = signal<Employee[]>([]);
  readonly contractTypes = signal<CatalogItem[]>([]);
  readonly payFrequencies = signal<PayFrequency[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly created = signal(false);
  readonly error = signal<string | null>(null);

  readonly form = new FormGroup({
    employee_id: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    contract_type: new FormControl('permanent', { nonNullable: true }),
    pay_frequency: new FormControl('monthly', { nonNullable: true }),
    annual_salary: new FormControl<number | null>(null, { validators: [Validators.min(0)] }),
    weekly_hours: new FormControl<number | null>(null, { validators: [Validators.min(0)] }),
    effective_from: new FormControl(new Date().toISOString().slice(0, 10), {
      nonNullable: true,
      validators: [Validators.required],
    }),
    effective_to: new FormControl('', { nonNullable: true }),
    is_primary: new FormControl(true, { nonNullable: true }),
  });

  ngOnInit(): void {
    // ?employee= comes from the "Add a contract" link on an employee page, so
    // arriving from there preselects the person you were just looking at.
    const preselected = this.route.snapshot.queryParamMap.get('employee');
    if (preselected) {
      this.form.controls.employee_id.setValue(preselected);
    }
    this.load();
  }

  invalid(name: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || control.dirty);
  }

  employeeName(employeeId: string): string {
    const match = this.employees().find((e) => e.id === employeeId);
    return match ? `${match.first_name} ${match.last_name}` : employeeId.slice(0, 8);
  }

  submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) {
      return;
    }

    const raw = this.form.getRawValue();
    const payload: EmploymentContractCreate = {
      employee_id: raw.employee_id,
      contract_type: raw.contract_type,
      pay_frequency: raw.pay_frequency,
      // The API takes these as decimal strings. Sending a JavaScript number
      // would round-trip through a float, which is not a thing to do to money.
      annual_salary: raw.annual_salary === null ? null : raw.annual_salary.toFixed(2),
      weekly_hours: raw.weekly_hours === null ? null : raw.weekly_hours.toFixed(2),
      effective_from: raw.effective_from,
      effective_to: raw.effective_to || null,
      is_primary: raw.is_primary,
      currency: 'GBP',
    };

    this.saving.set(true);
    this.error.set(null);
    this.created.set(false);
    this.api.createContract(payload, `ui-contract-${crypto.randomUUID()}`).subscribe({
      next: () => {
        this.saving.set(false);
        this.created.set(true);
        this.form.controls.annual_salary.reset();
        this.form.controls.weekly_hours.reset();
        this.load();
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.error.set(describeError(err));
      },
    });
  }

  retry(): void {
    this.loadError.set(null);
    this.loading.set(true);
    this.load();
  }

  private load(): void {
    forkJoin({
      contracts: this.api.listContracts(),
      employees: this.api.listEmployees().pipe(catchError(() => of([] as Employee[]))),
      framework: this.api.framework().pipe(catchError(() => of(null))),
    }).subscribe({
      next: ({ contracts, employees, framework }) => {
        this.contracts.set(contracts);
        this.employees.set(employees);
        if (framework) {
          this.contractTypes.set(framework.contract_types);
          this.payFrequencies.set(framework.pay_frequencies);
        }
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.loadError.set(describeError(err));
        this.loading.set(false);
      },
    });
  }
}
