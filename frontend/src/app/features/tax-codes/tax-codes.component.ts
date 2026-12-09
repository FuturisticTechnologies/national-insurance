import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

import {
  ApiService,
  Employee,
  TaxCodeHistory,
  TaxCodeHistoryCreate,
  TaxCodeTreatment,
} from '../../core/services/api.service';
import { describeError } from '../../shared/api-error';
import { PF_PAGE_STYLES } from '../../shared/page-styles';
import { PF_STATE_BLOCKS } from '../../shared/state-blocks.component';
import { enumLabel, formatDate } from '../../shared/uk-formats';

/**
 * Tax code changes, with the provenance HMRC expects.
 *
 * A tax code is not a field you overwrite. When a P6 or P9 notice arrives the
 * old code has to stay readable, because a later correction or an HMRC query
 * needs to know which code was in force for which period and where it came
 * from. The API already models that as an effective-dated history with a
 * source; this screen is the first thing to expose it.
 */
@Component({
  selector: 'pf-tax-codes',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, ...PF_STATE_BLOCKS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pf-page">
      <header class="pf-page__header">
        <div>
          <h1>Tax codes</h1>
          <p class="pf-muted">
            Effective-dated history per employee. Recording a new code closes the previous one
            rather than overwriting it, so the code in force on any past pay date stays provable.
          </p>
        </div>
      </header>

      <form class="pf-card" [formGroup]="form" (ngSubmit)="submit()">
        <h2>Record a tax code</h2>

        @if (loading()) {
          <pf-loading label="Loading employees..." />
        } @else if (loadError()) {
          <p class="pf-muted">Employees could not be loaded, so a tax code cannot be recorded yet.</p>
        } @else if (employees().length === 0) {
          <p class="pf-muted">
            No employees yet.
            <a routerLink="/employees/new" class="pf-link">Create one first.</a>
          </p>
        } @else {
          <div class="pf-form-grid">
            <div class="pf-field" [class.pf-field--invalid]="invalid('employee_id')">
              <label for="employee_id">Employee</label>
              <select id="employee_id" formControlName="employee_id">
                <option value="">Select an employee</option>
                @for (e of employees(); track e.id) {
                  <option [value]="e.id">
                    {{ e.first_name }} {{ e.last_name }} (currently {{ e.tax_code }})
                  </option>
                }
              </select>
              @if (invalid('employee_id')) {
                <span class="pf-field__error">Choose an employee.</span>
              }
            </div>

            <div class="pf-field" [class.pf-field--invalid]="invalid('tax_code')">
              <label for="tax_code">Tax code</label>
              <input id="tax_code" formControlName="tax_code" placeholder="1257L" />
              @if (treatments().length) {
                <span class="pf-field__hint">
                  {{ treatmentHint() }}
                </span>
              }
              @if (invalid('tax_code')) {
                <span class="pf-field__error">Required.</span>
              }
            </div>

            <div class="pf-field">
              <label for="tax_basis">Basis</label>
              <select id="tax_basis" formControlName="tax_basis">
                <option value="cumulative">Cumulative</option>
                <option value="non_cumulative">Non-cumulative (week 1 / month 1)</option>
              </select>
            </div>

            <div class="pf-field">
              <label for="source">Source</label>
              <select id="source" formControlName="source">
                <option value="hmrc_notice">HMRC notice (P6 / P9)</option>
                <option value="p45">P45</option>
                <option value="p46">Starter checklist (P46)</option>
                <option value="manual">Manual correction</option>
              </select>
            </div>

            <div class="pf-field">
              <label for="notice_reference">Notice reference</label>
              <input id="notice_reference" formControlName="notice_reference" />
              <span class="pf-field__hint">The HMRC reference, where there is one.</span>
            </div>

            <div class="pf-field" [class.pf-field--invalid]="invalid('effective_from')">
              <label for="effective_from">Effective from</label>
              <input id="effective_from" type="date" formControlName="effective_from" />
              @if (invalid('effective_from')) {
                <span class="pf-field__error">Required.</span>
              }
            </div>
          </div>

          <div class="pf-actions">
            <button type="submit" class="pf-button" [disabled]="saving()">
              {{ saving() ? 'Saving...' : 'Record tax code' }}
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
          <p class="pf-ok">Tax code recorded.</p>
        }
      </form>

      @if (loading()) {
        <pf-loading label="Loading tax codes..." />
      } @else if (loadError()) {
        <pf-error-banner
          title="Could not load tax codes"
          [message]="loadError()!"
          (retry)="retry()"
        />
      } @else if (history().length === 0) {
        <pf-empty-state title="No tax code changes recorded.">
          <p class="pf-muted">
            Employees are using the code on their own record until something is recorded here.
          </p>
        </pf-empty-state>
      } @else {
        <div class="pf-table-wrap">
          <table class="pf-table">
            <thead>
              <tr>
                <th>Employee</th>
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
              @for (t of history(); track t.id) {
                <tr>
                  <td>
                    <a [routerLink]="['/employees', t.employee_id]" class="pf-link">
                      {{ employeeName(t.employee_id) }}
                    </a>
                  </td>
                  <td><code>{{ t.tax_code }}</code></td>
                  <td>{{ enumLabel(t.tax_basis) }}</td>
                  <td>
                    <span class="pf-pill" [class.pf-pill--active]="t.status === 'active'">
                      {{ enumLabel(t.status) }}
                    </span>
                  </td>
                  <td>{{ enumLabel(t.source) }}</td>
                  <td>{{ t.notice_reference ?? '-' }}</td>
                  <td>{{ formatDate(t.effective_from) }}</td>
                  <td>{{ formatDate(t.effective_to, 'Open-ended') }}</td>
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
export class TaxCodesComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly route = inject(ActivatedRoute);

  readonly formatDate = formatDate;
  readonly enumLabel = enumLabel;
  readonly history = signal<TaxCodeHistory[]>([]);
  readonly loadError = signal<string | null>(null);
  readonly employees = signal<Employee[]>([]);
  readonly treatments = signal<TaxCodeTreatment[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly created = signal(false);
  readonly error = signal<string | null>(null);

  readonly form = new FormGroup({
    employee_id: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    tax_code: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    tax_basis: new FormControl<'cumulative' | 'non_cumulative'>('cumulative', {
      nonNullable: true,
    }),
    source: new FormControl<TaxCodeHistoryCreate['source']>('hmrc_notice', { nonNullable: true }),
    notice_reference: new FormControl('', { nonNullable: true }),
    effective_from: new FormControl(new Date().toISOString().slice(0, 10), {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  ngOnInit(): void {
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

  treatmentHint(): string {
    return this.treatments()
      .map((t) => t.code)
      .join(', ');
  }

  submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) {
      return;
    }

    const raw = this.form.getRawValue();
    const payload: TaxCodeHistoryCreate = {
      employee_id: raw.employee_id,
      tax_code: raw.tax_code.trim().toUpperCase(),
      tax_basis: raw.tax_basis,
      source: raw.source,
      notice_reference: raw.notice_reference.trim() || null,
      effective_from: raw.effective_from,
    };

    this.saving.set(true);
    this.error.set(null);
    this.created.set(false);
    this.api.createTaxCodeHistory(payload, `ui-tax-code-${crypto.randomUUID()}`).subscribe({
      next: () => {
        this.saving.set(false);
        this.created.set(true);
        this.form.controls.tax_code.reset('');
        this.form.controls.notice_reference.reset('');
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
      history: this.api.listTaxCodeHistory(),
      employees: this.api.listEmployees().pipe(catchError(() => of([] as Employee[]))),
      framework: this.api.framework().pipe(catchError(() => of(null))),
    }).subscribe({
      next: ({ history, employees, framework }) => {
        this.history.set(history);
        this.employees.set(employees);
        if (framework) {
          this.treatments.set(framework.tax_code_treatments);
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
