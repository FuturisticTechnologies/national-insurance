import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ApiService, PayrollFramework } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { describeError } from '../../shared/api-error';
import { PF_PAGE_STYLES } from '../../shared/page-styles';

/**
 * Administration: who can do what, and what this sign-in can do.
 *
 * The role and permission catalogue is read from the API rather than listed
 * here, so the matrix cannot drift from what the server actually enforces -
 * a screen that claims a payroll viewer can run payroll is worse than no
 * screen.
 *
 * The permissions on the current session are shown against that matrix,
 * because "why can I not see the Run payroll button" is the question this
 * page exists to answer.
 */
@Component({
  selector: 'pf-admin',
  standalone: true,
  imports: [CommonModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pf-page">
      <header class="pf-page__header">
        <div>
          <h1>Administration</h1>
          <p class="pf-muted">
            Roles, permissions and what the signed-in session is entitled to. Access is enforced
            by the API on every request; this screen describes it rather than granting it.
          </p>
        </div>
      </header>

      <div class="pf-card">
        <h2>This session</h2>
        <dl class="pf-dl">
          <div><dt>Role</dt><dd>{{ role() }}</dd></div>
          <div><dt>Permissions</dt><dd>{{ mine().length }} of {{ allPermissions().length }}</dd></div>
          <div>
            <dt>Employer</dt>
            <dd><code>{{ tenantId() ?? 'default' }}</code></dd>
          </div>
        </dl>
        <div class="pf-chips">
          @for (permission of allPermissions(); track permission.code) {
            <span class="pf-chip" [class.pf-chip--on]="has(permission.code)">
              {{ permission.code }}
            </span>
          }
        </div>
        <p class="pf-muted pf-note">
          A greyed permission means the API will refuse that action for this sign-in, so the
          interface does not offer it.
        </p>
      </div>

      @if (loading()) {
        <p class="pf-muted">Loading...</p>
      } @else if (error()) {
        <p class="pf-error">{{ error() }}</p>
      } @else {
        <h2 class="pf-section">Roles</h2>
        <div class="pf-table-wrap">
          <table class="pf-table">
            <thead>
              <tr>
                <th>Role</th>
                <th>Purpose</th>
              </tr>
            </thead>
            <tbody>
              @for (role of framework()?.roles ?? []; track role.code) {
                <tr>
                  <td><code>{{ role.code }}</code> {{ role.name }}</td>
                  <td>{{ role.description }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <h2 class="pf-section">Permissions</h2>
        <div class="pf-table-wrap">
          <table class="pf-table">
            <thead>
              <tr>
                <th>Permission</th>
                <th>Covers</th>
                <th>This session</th>
              </tr>
            </thead>
            <tbody>
              @for (permission of allPermissions(); track permission.code) {
                <tr>
                  <td><code>{{ permission.code }}</code></td>
                  <td>{{ permission.description }}</td>
                  <td>
                    <span class="pf-pill" [class.pf-pill--active]="has(permission.code)">
                      {{ has(permission.code) ? 'granted' : 'not granted' }}
                    </span>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <h2 class="pf-section">Reference data</h2>
        <p class="pf-muted">
          The tax years payroll can be run for. Adding a year is a change to the reference table
          on the server, not to this screen.
        </p>
        <div class="pf-table-wrap">
          <table class="pf-table">
            <thead>
              <tr>
                <th>Tax year</th>
                <th>Runs</th>
                <th>Status</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              @for (year of framework()?.tax_years ?? []; track year.tax_year) {
                <tr>
                  <td><strong>{{ year.label }}</strong></td>
                  <td>{{ year.starts_on }} to {{ year.ends_on }}</td>
                  <td>
                    <span class="pf-pill" [class.pf-pill--active]="!year.provisional">
                      {{ year.provisional ? 'provisional' : 'published' }}
                    </span>
                  </td>
                  <td class="pf-source">{{ year.source }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <p class="pf-muted pf-note">
          Employers are managed on the <a routerLink="/organisation" class="pf-link">Employers</a>
          screen.
        </p>
      }
    </section>
  `,
  styles: [
    PF_PAGE_STYLES,
    `
      .pf-dl {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
        gap: 16px;
        margin: 0 0 16px;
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

      .pf-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }

      .pf-chip {
        padding: 3px 9px;
        border-radius: 999px;
        font-size: 12px;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        background: #e2e8f0;
        color: #94a3b8;
        text-decoration: line-through;
      }

      .pf-chip--on {
        background: #d1fae5;
        color: #065f46;
        text-decoration: none;
      }

      .pf-note {
        margin-top: 12px;
        font-size: 13px;
      }

      .pf-source {
        white-space: normal;
        max-width: 420px;
        font-size: 13px;
      }
    `,
  ],
})
export class AdminComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);

  readonly framework = signal<PayrollFramework | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  readonly allPermissions = computed(() => this.framework()?.permissions ?? []);
  readonly mine = computed(() =>
    this.allPermissions().filter((p) => this.auth.can(p.code)),
  );

  role(): string {
    return this.auth.role()?.replace(/_/g, ' ') ?? 'unknown';
  }

  tenantId(): string | null {
    return this.auth.tenantId();
  }

  has(permission: string): boolean {
    return this.auth.can(permission);
  }

  ngOnInit(): void {
    this.api.framework().subscribe({
      next: (framework) => {
        this.framework.set(framework);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.error.set(describeError(err));
        this.loading.set(false);
      },
    });
  }
}
