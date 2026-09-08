import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { ApiService, CatalogItem, Employee, EmployeeUpdate } from '../../core/services/api.service';
import { describeError } from '../../shared/api-error';
import { PF_PAGE_STYLES } from '../../shared/page-styles';

/**
 * Edit an employee.
 *
 * Only the fields that are safe to edit are here. The NI number and the
 * employee number are what HMRC matches a person on across submissions, so
 * changing either is a correction with consequences for RTI already filed -
 * not a form field. Same for the employment start date, which anchors every
 * year-to-date figure already calculated.
 *
 * The request sends only what changed. Sending the whole form would work, but
 * it would also write a tax code on every save, and the API treats a tax code
 * write as a new entry in the employee's tax code history. Saving a job title
 * would produce an audit record claiming the tax code changed today.
 */
@Component({
  selector: 'pf-employee-edit',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pf-page">
      <header class="pf-page__header">
        <div>
          <a [routerLink]="['/employees', id()]" class="pf-link">&larr; Back to record</a>
          <h1>Edit {{ original()?.first_name }} {{ original()?.last_name }}</h1>
          <p class="pf-muted">
            Employee <code>{{ original()?.employee_number }}</code> &middot; NI
            <code>{{ original()?.national_insurance_number }}</code>
          </p>
        </div>
      </header>

      @if (loading()) {
        <p class="pf-muted">Loading...</p>
      } @else if (loadError()) {
        <p class="pf-error">{{ loadError() }}</p>
      } @else {
        <form class="pf-card" [formGroup]="form" (ngSubmit)="submit()">
          <h2>Details</h2>
          <div class="pf-form-grid">
            <div class="pf-field" [class.pf-field--invalid]="invalid('first_name')">
              <label for="first_name">First name</label>
              <input id="first_name" formControlName="first_name" />
            </div>
            <div class="pf-field" [class.pf-field--invalid]="invalid('last_name')">
              <label for="last_name">Last name</label>
              <input id="last_name" formControlName="last_name" />
            </div>
            <div class="pf-field" [class.pf-field--invalid]="invalid('email')">
              <label for="email">Email</label>
              <input id="email" type="email" formControlName="email" />
            </div>
            <div class="pf-field">
              <label for="job_title">Job title</label>
              <input id="job_title" formControlName="job_title" />
            </div>
          </div>

          <h2 class="pf-section">Payroll treatment</h2>
          <div class="pf-form-grid">
            <div class="pf-field">
              <label for="tax_code">Tax code</label>
              <input id="tax_code" formControlName="tax_code" />
              <span class="pf-field__hint">
                Changing this supersedes the current entry in the tax code history and records
                the change as a manual correction.
              </span>
            </div>
            <div class="pf-field">
              <label for="ni_category">NI category</label>
              <select id="ni_category" formControlName="ni_category">
                @for (c of niCategories(); track c.code) {
                  <option [value]="c.code">{{ c.code }} - {{ c.label }}</option>
                }
              </select>
            </div>
            <div class="pf-field">
              <label for="employment_status">Employment status</label>
              <select id="employment_status" formControlName="employment_status">
                <option value="active">Active</option>
                <option value="on_leave">On leave</option>
                <option value="leaver">Leaver</option>
              </select>
              <span class="pf-field__hint">A leaver is skipped by future pay runs.</span>
            </div>
            <div class="pf-field pf-check">
              <input id="is_director" type="checkbox" formControlName="is_director" />
              <label for="is_director">Company director</label>
            </div>
            @if (form.controls.is_director.value) {
              <div class="pf-field">
                <label for="director_ni_method">Director NI method</label>
                <select id="director_ni_method" formControlName="director_ni_method">
                  <option value="annual">Annual earnings period</option>
                  <option value="alternative">Alternative (pro-rata)</option>
                </select>
              </div>
            }
          </div>

          <div class="pf-actions">
            <button type="submit" class="pf-button" [disabled]="saving() || !hasChanges()">
              {{ saving() ? 'Saving...' : 'Save changes' }}
            </button>
            <a [routerLink]="['/employees', id()]" class="pf-button pf-button--ghost">Cancel</a>
            @if (!hasChanges()) {
              <span class="pf-muted">Nothing has changed yet.</span>
            } @else {
              <span class="pf-muted">{{ changeSummary() }}</span>
            }
          </div>

          @if (error()) {
            <p class="pf-error">{{ error() }}</p>
          }
        </form>
      }
    </section>
  `,
  styles: [
    PF_PAGE_STYLES,
    `
      .pf-section {
        margin-top: 28px;
        padding-top: 20px;
        border-top: 1px solid var(--pf-color-border);
      }
    `,
  ],
})
export class EmployeeEditComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);

  readonly id = input.required<string>();

  readonly original = signal<Employee | null>(null);
  readonly niCategories = signal<CatalogItem[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly error = signal<string | null>(null);

  readonly form = new FormGroup({
    first_name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    last_name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    job_title: new FormControl('', { nonNullable: true }),
    tax_code: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    ni_category: new FormControl('A', { nonNullable: true }),
    employment_status: new FormControl('active', { nonNullable: true }),
    is_director: new FormControl(false, { nonNullable: true }),
    director_ni_method: new FormControl('annual', { nonNullable: true }),
  });

  ngOnInit(): void {
    this.api.framework().subscribe({
      next: (framework) => this.niCategories.set(framework.ni_categories),
      error: () => {
        // The category already on the record stays selectable regardless.
      },
    });

    this.api.getEmployee(this.id()).subscribe({
      next: (employee) => {
        this.original.set(employee);
        this.form.patchValue({
          first_name: employee.first_name,
          last_name: employee.last_name,
          email: employee.email,
          job_title: employee.job_title ?? '',
          tax_code: employee.tax_code,
          ni_category: employee.ni_category,
          employment_status: employee.employment_status,
          is_director: employee.is_director,
          director_ni_method: employee.director_ni_method,
        });
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.loadError.set(describeError(err));
        this.loading.set(false);
      },
    });
  }

  invalid(name: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || control.dirty);
  }

  /** What the form would send: the fields whose value differs from the record. */
  private changes(): EmployeeUpdate {
    const employee = this.original();
    if (!employee) {
      return {};
    }
    const raw = this.form.getRawValue();
    const current: Record<string, unknown> = {
      first_name: employee.first_name,
      last_name: employee.last_name,
      email: employee.email,
      job_title: employee.job_title ?? '',
      tax_code: employee.tax_code,
      ni_category: employee.ni_category,
      employment_status: employee.employment_status,
      is_director: employee.is_director,
      director_ni_method: employee.director_ni_method,
    };
    const changed: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(raw)) {
      const normalized = typeof value === 'string' ? value.trim() : value;
      if (normalized !== current[field]) {
        changed[field] = field === 'job_title' && normalized === '' ? null : normalized;
      }
    }
    // The keys are the form's, which mirrors EmployeeUpdate field for field.
    return changed as EmployeeUpdate;
  }

  hasChanges(): boolean {
    return Object.keys(this.changes()).length > 0;
  }

  changeSummary(): string {
    const fields = Object.keys(this.changes()).map((f) => f.replace(/_/g, ' '));
    return `Will update: ${fields.join(', ')}.`;
  }

  submit(): void {
    this.form.markAllAsTouched();
    const changes = this.changes();
    if (this.form.invalid || this.saving() || Object.keys(changes).length === 0) {
      return;
    }

    this.saving.set(true);
    this.error.set(null);
    this.api.updateEmployee(this.id(), changes).subscribe({
      next: () => {
        this.saving.set(false);
        void this.router.navigate(['/employees', this.id()]);
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.error.set(describeError(err));
      },
    });
  }
}
