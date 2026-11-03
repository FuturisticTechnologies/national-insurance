import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ApiService, PayRun, PayRunSummary } from '../../core/services/api.service';
import { describeError } from '../../shared/api-error';
import { PF_PAGE_STYLES } from '../../shared/page-styles';
import { PF_STATE_BLOCKS } from '../../shared/state-blocks.component';
import { periodLabel, taxYearLabel } from '../../shared/uk-formats';

/**
 * Pick a pay run, then a person, then read their payslip.
 *
 * The run list comes back as summaries, which carry a pay_period_id but not
 * the period itself, so the tax month cannot be labelled until the full run is
 * fetched. Rather than fetch every run up front to fill in a dropdown, the
 * most recent run is loaded on arrival and the others on selection - one
 * request instead of one per run, and the common case is looking at the run
 * that was just calculated.
 */
@Component({
  selector: 'pf-payslips',
  standalone: true,
  imports: [CommonModule, RouterLink, ...PF_STATE_BLOCKS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pf-page">
      <header class="pf-page__header">
        <div>
          <h1>Payslips</h1>
          <p class="pf-muted">
            Every payslip is a view of a stored calculation. Nothing is recomputed here, so what
            an employee sees is what the engine recorded and what the ledger hashed.
          </p>
        </div>
      </header>

      @if (loading()) {
        <pf-loading label="Loading pay runs..." />
      } @else if (error()) {
        <pf-error-banner title="Could not load payslips" [message]="error()!" (retry)="retry()" />
      } @else if (runs().length === 0) {
        <pf-empty-state title="No payroll has been run yet.">
          <p class="pf-muted">Payslips appear once a pay run has been calculated.</p>
          <p><a routerLink="/pay-runs" class="pf-button">Go to payroll runs</a></p>
        </pf-empty-state>
      } @else {
        <div class="pf-card">
          <div class="pf-field">
            <label for="run">Pay run</label>
            <select id="run" [value]="selectedId()" (change)="select($event)">
              @for (r of runs(); track r.id) {
                <option [value]="r.id">
                  {{ label(r) }} - {{ r.employee_count }} employees,
                  {{ +r.net_pay | currency: r.currency }} net
                </option>
              }
            </select>
          </div>
        </div>

        @if (loadingRun()) {
          <pf-loading label="Loading run..." />
        } @else if (run(); as r) {
          <div class="pf-table-wrap">
            <table class="pf-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Tax code</th>
                  <th>NI</th>
                  <th class="pf-num">Gross</th>
                  <th class="pf-num">Tax</th>
                  <th class="pf-num">Employee NI</th>
                  <th class="pf-num">Net</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (l of r.lines; track l.id) {
                  <tr>
                    <td>
                      <a [routerLink]="['/employees', l.employee_id]" class="pf-link">
                        {{ l.employee_name }}
                      </a>
                      <span class="pf-muted"> {{ l.employee_number }}</span>
                    </td>
                    <td><code>{{ l.tax_code }}</code></td>
                    <td><code>{{ l.ni_category }}</code></td>
                    <td class="pf-num">{{ +l.gross_pay | currency: l.currency }}</td>
                    <td class="pf-num">{{ +l.paye_tax | currency: l.currency }}</td>
                    <td class="pf-num">{{ +l.employee_ni | currency: l.currency }}</td>
                    <td class="pf-num">{{ +l.net_pay | currency: l.currency }}</td>
                    <td>
                      <a
                        [routerLink]="['/payslips', r.id, l.employee_id]"
                        class="pf-button pf-button--ghost pf-button--small"
                      >
                        Payslip
                      </a>
                    </td>
                  </tr>
                }
              </tbody>
              <tfoot>
                <tr>
                  <td colspan="3"><strong>{{ r.employee_count }} employees</strong></td>
                  <td class="pf-num">
                    <strong>{{ +r.gross_earnings | currency: r.currency }}</strong>
                  </td>
                  <td class="pf-num">
                    <strong>{{ +r.total_paye_tax | currency: r.currency }}</strong>
                  </td>
                  <td class="pf-num">
                    <strong>{{ +r.total_employee_ni | currency: r.currency }}</strong>
                  </td>
                  <td class="pf-num">
                    <strong>{{ +r.net_pay | currency: r.currency }}</strong>
                  </td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        }
      }
    </section>
  `,
  styles: [
    PF_PAGE_STYLES,
    `
      .pf-button--small {
        padding: 5px 12px;
        font-size: 13px;
      }

      tfoot td {
        background: #f8fafc;
        border-top: 2px solid var(--pf-color-border);
      }
    `,
  ],
})
export class PayslipsComponent implements OnInit {
  private readonly api = inject(ApiService);

  readonly runs = signal<PayRunSummary[]>([]);
  readonly run = signal<PayRun | null>(null);
  readonly selectedId = signal<string>('');
  readonly loading = signal(true);
  readonly loadingRun = signal(false);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.loadRuns();
  }

  /** Retries whichever load failed: the run list, or the run that was selected. */
  retry(): void {
    this.error.set(null);
    const id = this.selectedId();
    if (id) {
      this.load(id);
    } else {
      this.loading.set(true);
      this.loadRuns();
    }
  }

  private loadRuns(): void {
    this.api.listPayRuns().subscribe({
      next: (runs) => {
        // Newest first, so the run somebody just calculated is the default.
        const ordered = [...runs].sort((a, b) => b.calculated_at.localeCompare(a.calculated_at));
        this.runs.set(ordered);
        this.loading.set(false);
        if (ordered.length) {
          this.load(ordered[0].id);
        }
      },
      error: (err: unknown) => {
        this.error.set(describeError(err));
        this.loading.set(false);
      },
    });
  }

  label(summary: PayRunSummary): string {
    // Before the full run is loaded there is no period to name, so fall back to
    // the calculation date rather than showing a bare id.
    const loaded = this.run();
    if (loaded && loaded.id === summary.id) {
      const p = loaded.pay_period;
      return `${periodLabel(p.pay_frequency, p.period_number)}, ${taxYearLabel(p.tax_year)}`;
    }
    return `Calculated ${summary.calculated_at.slice(0, 10)}`;
  }

  select(event: Event): void {
    this.load((event.target as HTMLSelectElement).value);
  }

  private load(id: string): void {
    this.selectedId.set(id);
    this.loadingRun.set(true);
    this.api.getPayRun(id).subscribe({
      next: (run) => {
        this.run.set(run);
        this.loadingRun.set(false);
      },
      error: (err: unknown) => {
        this.error.set(describeError(err));
        this.loadingRun.set(false);
      },
    });
  }
}
