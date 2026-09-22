import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { ApiService, CatalogItem, EmployeeCreate } from '../../core/services/api.service';
import { describeError } from '../../shared/api-error';
import { PF_PAGE_STYLES } from '../../shared/page-styles';
import { NINO } from '../../shared/uk-formats';

/**
 * Creating an employee used to mean reading the empty state on the Employees
 * screen, which told you to POST to /api/v1/employees yourself. Nothing in the
 * product could add the first record, so every screen downstream of an
 * employee - contracts, tax codes, pay runs - had nothing to show and looked
 * broken rather than empty.
 */
@Component({
  selector: 'pf-employee-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pf-page">
      <header class="pf-page__header">
        <div>
          <h1>New employee</h1>
          <p class="pf-muted">
            Creates a record in the current tenant. NI category and tax code drive every later
            PAYE and National Insurance calculation, so they are set here rather than defaulted
            silently.
          </p>
        </div>
        <a routerLink="/employees" class="pf-button pf-button--ghost">Back to employees</a>
      </header>

      <form class="pf-card" [formGroup]="form" (ngSubmit)="submit()">
        <h2>Personal details</h2>
        <div class="pf-form-grid">
          <div class="pf-field" [class.pf-field--invalid]="invalid('first_name')">
            <label for="first_name">First name</label>
            <input id="first_name" formControlName="first_name" autocomplete="given-name" />
            @if (invalid('first_name')) {
              <span class="pf-field__error">Required.</span>
            }
          </div>

          <div class="pf-field" [class.pf-field--invalid]="invalid('last_name')">
            <label for="last_name">Last name</label>
            <input id="last_name" formControlName="last_name" autocomplete="family-name" />
            @if (invalid('last_name')) {
              <span class="pf-field__error">Required.</span>
            }
          </div>

          <div class="pf-field" [class.pf-field--invalid]="invalid('email')">
            <label for="email">Email</label>
            <input id="email" type="email" formControlName="email" autocomplete="email" />
            @if (invalid('email')) {
              <span class="pf-field__error">A valid email address is required.</span>
            }
          </div>

          <div class="pf-field" [class.pf-field--invalid]="invalid('national_insurance_number')">
            <label for="nino">National Insurance number</label>
            <input id="nino" formControlName="national_insurance_number" placeholder="AB123456C" />
            <span class="pf-field__hint">Two letters, six digits, then A-D.</span>
            @if (invalid('national_insurance_number')) {
              <span class="pf-field__error">
                Not a valid NI number. HMRC excludes D, F, I, Q, U and V from the first letter and
                O from the second.
              </span>
            }
          </div>

          <div class="pf-field">
            <label for="employee_number">Employee number</label>
            <input id="employee_number" formControlName="employee_number" placeholder="Auto" />
            <span class="pf-field__hint">Left blank, the API allocates one.</span>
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
              @if (taxCodeTreatments().length) {
                {{ taxCodeHint() }}
              }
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
          </div>

          <div class="pf-field" [class.pf-field--invalid]="invalid('employment_start_date')">
            <label for="start">Employment start date</label>
            <input id="start" type="date" formControlName="employment_start_date" />
            @if (invalid('employment_start_date')) {
              <span class="pf-field__error">Required.</span>
            }
          </div>
        </div>

        <h2 class="pf-section">Director</h2>
        <div class="pf-form-grid">
          <div class="pf-field pf-check">
            <input id="is_director" type="checkbox" formControlName="is_director" />
            <label for="is_director">This employee is a company director</label>
          </div>

          @if (form.controls.is_director.value) {
            <div class="pf-field">
              <label for="director_ni_method">Director NI method</label>
              <select id="director_ni_method" formControlName="director_ni_method">
                <option value="annual">Annual earnings period</option>
                <option value="alternative">Alternative (pro-rata, reconciled at year end)</option>
              </select>
            </div>

            <div class="pf-field">
              <label for="director_appointment_date">Appointment date</label>
              <input
                id="director_appointment_date"
                type="date"
                formControlName="director_appointment_date"
              />
              <span class="pf-field__hint">
                Directors appointed mid-year get a pro-rata annual threshold.
              </span>
            </div>
          }
        </div>

        <div class="pf-actions">
          <button type="submit" class="pf-button" [disabled]="saving()">
            {{ saving() ? 'Creating...' : 'Create employee' }}
          </button>
          <a routerLink="/employees" class="pf-button pf-button--ghost">Cancel</a>
          @if (form.touched && form.invalid) {
            <span class="pf-field__error">Some fields above need attention.</span>
          }
        </div>

        @if (error()) {
          <p class="pf-error">{{ error() }}</p>
        }
      </form>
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
export class EmployeeFormComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);

  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly niCategories = signal<CatalogItem[]>([]);
  readonly taxCodeTreatments = signal<{ code: string; label: string }[]>([]);

  readonly form = new FormGroup({
    first_name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    last_name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    national_insurance_number: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(NINO)],
    }),
    employee_number: new FormControl('', { nonNullable: true }),
    job_title: new FormControl('', { nonNullable: true }),
    tax_code: new FormControl('1257L', { nonNullable: true, validators: [Validators.required] }),
    ni_category: new FormControl('A', { nonNullable: true }),
    employment_status: new FormControl('active', { nonNullable: true }),
    employment_start_date: new FormControl(new Date().toISOString().slice(0, 10), {
      nonNullable: true,
      validators: [Validators.required],
    }),
    is_director: new FormControl(false, { nonNullable: true }),
    director_ni_method: new FormControl('annual', { nonNullable: true }),
    director_appointment_date: new FormControl('', { nonNullable: true }),
  });

  ngOnInit(): void {
    this.api.framework().subscribe({
      next: (framework) => {
        this.niCategories.set(framework.ni_categories);
        this.taxCodeTreatments.set(framework.tax_code_treatments);
      },
      error: () => {
        // The catalogue is a convenience. The defaults below are valid without
        // it, so a failed lookup must not block creating an employee.
      },
    });
  }

  invalid(name: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || control.dirty);
  }

  taxCodeHint(): string {
    return this.taxCodeTreatments()
      .map((t) => t.code)
      .join(', ');
  }

  submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) {
      return;
    }

    const raw = this.form.getRawValue();
    const payload: EmployeeCreate = {
      first_name: raw.first_name.trim(),
      last_name: raw.last_name.trim(),
      email: raw.email.trim(),
      national_insurance_number: raw.national_insurance_number.trim().toUpperCase(),
      tax_code: raw.tax_code.trim().toUpperCase(),
      ni_category: raw.ni_category,
      employment_status: raw.employment_status,
      employment_start_date: raw.employment_start_date,
      is_director: raw.is_director,
      employee_number: raw.employee_number.trim() || null,
      job_title: raw.job_title.trim() || null,
    };
    if (raw.is_director) {
      payload.director_ni_method = raw.director_ni_method;
      payload.director_appointment_date = raw.director_appointment_date || null;
    }

    this.saving.set(true);
    this.error.set(null);
    this.api.createEmployee(payload, `ui-employee-${crypto.randomUUID()}`).subscribe({
      next: (employee) => {
        this.saving.set(false);
        void this.router.navigate(['/employees', employee.id]);
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.error.set(describeError(err));
      },
    });
  }
}
