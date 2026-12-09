import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

import { ApiService, PayFrequency, Tenant, TenantCreate } from '../../core/services/api.service';
import { describeError } from '../../shared/api-error';
import { PF_PAGE_STYLES } from '../../shared/page-styles';
import { PF_STATE_BLOCKS } from '../../shared/state-blocks.component';
import {
  ACCOUNTS_OFFICE_REFERENCE,
  PAYE_REFERENCE,
  SLUG,
  toSlug,
} from '../../shared/uk-formats';

/**
 * Employers. Every other record in the system is scoped to one of these, and
 * the PAYE and Accounts Office references here are what appear on an RTI
 * submission - get them wrong and HMRC rejects the FPS, not the payslip.
 *
 * The Payroll framework screen already listed tenants read-only. Creating one
 * was API-only, which meant a second employer could not be added without a
 * developer.
 */
@Component({
  selector: 'pf-organisation',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, ...PF_STATE_BLOCKS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pf-page">
      <header class="pf-page__header">
        <div>
          <h1>Employers</h1>
          <p class="pf-muted">
            Tenant records. Employee, contract and payroll data is isolated per employer, and the
            HMRC references below identify the employer on every RTI submission.
          </p>
        </div>
      </header>

      <form class="pf-card" [formGroup]="form" (ngSubmit)="submit()">
        <h2>Add an employer</h2>
        <div class="pf-form-grid">
          <div class="pf-field" [class.pf-field--invalid]="invalid('name')">
            <label for="name">Trading name</label>
            <input id="name" formControlName="name" (input)="suggestSlug()" />
            @if (invalid('name')) {
              <span class="pf-field__error">Required.</span>
            }
          </div>

          <div class="pf-field" [class.pf-field--invalid]="invalid('legal_name')">
            <label for="legal_name">Registered legal name</label>
            <input id="legal_name" formControlName="legal_name" />
            @if (invalid('legal_name')) {
              <span class="pf-field__error">Required.</span>
            }
          </div>

          <div class="pf-field" [class.pf-field--invalid]="invalid('slug')">
            <label for="slug">Slug</label>
            <input id="slug" formControlName="slug" />
            <span class="pf-field__hint">Lower case, digits and hyphens. Used in URLs.</span>
            @if (invalid('slug')) {
              <span class="pf-field__error">Lower case letters, digits and hyphens only.</span>
            }
          </div>

          <div class="pf-field" [class.pf-field--invalid]="invalid('paye_reference')">
            <label for="paye_reference">PAYE reference</label>
            <input id="paye_reference" formControlName="paye_reference" placeholder="123/AB45678" />
            <span class="pf-field__hint">Three digits, a slash, then the office reference.</span>
            @if (invalid('paye_reference')) {
              <span class="pf-field__error">Expected the form 123/AB45678.</span>
            }
          </div>

          <div class="pf-field" [class.pf-field--invalid]="invalid('accounts_office_reference')">
            <label for="aor">Accounts Office reference</label>
            <input id="aor" formControlName="accounts_office_reference" placeholder="123PA00012345" />
            @if (invalid('accounts_office_reference')) {
              <span class="pf-field__error">Expected the form 123PA00012345.</span>
            }
          </div>

          <div class="pf-field">
            <label for="crn">Company registration number</label>
            <input id="crn" formControlName="company_registration_number" placeholder="01234567" />
          </div>

          <div class="pf-field">
            <label for="default_pay_frequency">Default pay frequency</label>
            <select id="default_pay_frequency" formControlName="default_pay_frequency">
              @for (f of payFrequencies(); track f.code) {
                <option [value]="f.code">{{ f.label }}</option>
              }
            </select>
          </div>
        </div>

        <div class="pf-actions">
          <button type="submit" class="pf-button" [disabled]="saving()">
            {{ saving() ? 'Creating...' : 'Add employer' }}
          </button>
          @if (form.touched && form.invalid) {
            <span class="pf-field__error">Some fields above need attention.</span>
          }
        </div>

        @if (error()) {
          <p class="pf-error">{{ error() }}</p>
        }
        @if (created()) {
          <p class="pf-ok">Employer created.</p>
        }
      </form>

      @if (loading()) {
        <pf-loading label="Loading employers..." />
      } @else if (loadError()) {
        <pf-error-banner
          title="Could not load employers"
          [message]="loadError()!"
          (retry)="retry()"
        />
      } @else if (tenants().length === 0) {
        <pf-empty-state title="No employers yet.">
          <p class="pf-muted">
            Employees, contracts and pay runs all belong to an employer, so create one above first.
          </p>
        </pf-empty-state>
      } @else {
        <div class="pf-table-wrap">
          <table class="pf-table">
            <thead>
              <tr>
                <th>Employer</th>
                <th>Legal name</th>
                <th>Slug</th>
                <th>PAYE ref</th>
                <th>Accounts Office ref</th>
                <th>Company no.</th>
                <th>Default frequency</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              @for (t of tenants(); track t.id) {
                <tr>
                  <td>{{ t.name }}</td>
                  <td>{{ t.legal_name }}</td>
                  <td><code>{{ t.slug }}</code></td>
                  <td><code>{{ t.paye_reference ?? '-' }}</code></td>
                  <td><code>{{ t.accounts_office_reference ?? '-' }}</code></td>
                  <td>{{ t.company_registration_number ?? '-' }}</td>
                  <td>{{ t.default_pay_frequency }}</td>
                  <td>
                    <span class="pf-pill" [class.pf-pill--active]="t.status === 'active'">
                      {{ t.status }}
                    </span>
                  </td>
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
export class OrganisationComponent implements OnInit {
  private readonly api = inject(ApiService);

  readonly tenants = signal<Tenant[]>([]);
  readonly loadError = signal<string | null>(null);
  readonly payFrequencies = signal<PayFrequency[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly created = signal(false);
  readonly error = signal<string | null>(null);

  readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    legal_name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    slug: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(SLUG)],
    }),
    // Both HMRC references are optional, but a malformed one is worse than a
    // missing one: it reaches the FPS and comes back as a submission error
    // weeks later. Validate the shape when something is entered.
    paye_reference: new FormControl('', {
      nonNullable: true,
      validators: [Validators.pattern(PAYE_REFERENCE)],
    }),
    accounts_office_reference: new FormControl('', {
      nonNullable: true,
      validators: [Validators.pattern(ACCOUNTS_OFFICE_REFERENCE)],
    }),
    company_registration_number: new FormControl('', { nonNullable: true }),
    default_pay_frequency: new FormControl('monthly', { nonNullable: true }),
  });

  ngOnInit(): void {
    this.load();
  }

  invalid(name: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || control.dirty);
  }

  /** Fill the slug from the trading name until somebody edits the slug itself. */
  suggestSlug(): void {
    const slug = this.form.controls.slug;
    if (slug.dirty) {
      return;
    }
    slug.setValue(toSlug(this.form.controls.name.value));
  }

  submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) {
      return;
    }

    const raw = this.form.getRawValue();
    const payload: TenantCreate = {
      name: raw.name.trim(),
      legal_name: raw.legal_name.trim(),
      slug: raw.slug.trim(),
      paye_reference: raw.paye_reference.trim().toUpperCase() || null,
      accounts_office_reference: raw.accounts_office_reference.trim().toUpperCase() || null,
      company_registration_number: raw.company_registration_number.trim() || null,
      default_pay_frequency: raw.default_pay_frequency,
    };

    this.saving.set(true);
    this.error.set(null);
    this.created.set(false);
    this.api.createTenant(payload, `ui-tenant-${crypto.randomUUID()}`).subscribe({
      next: () => {
        this.saving.set(false);
        this.created.set(true);
        this.form.reset({ default_pay_frequency: 'monthly' });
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
      tenants: this.api.listTenants(),
      framework: this.api.framework().pipe(catchError(() => of(null))),
    }).subscribe({
      next: ({ tenants, framework }) => {
        this.tenants.set(tenants);
        if (framework) {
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
