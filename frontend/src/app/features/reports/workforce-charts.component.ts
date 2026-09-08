import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { Employee } from '../../core/services/api.service';
import { CHART_TOKENS, sequentialStep } from '../../shared/chart-palette';

interface Bar {
  label: string;
  count: number;
  share: number;
  fill: string;
  note?: string;
}

/**
 * The shape of the workforce: NI categories and tax code treatments.
 *
 * Both are single-measure counts of one thing, so both are a single hue with
 * length carrying the magnitude - not eight categorical colours. Colour here is
 * a sequential ramp reinforcing the same value the bar length already shows,
 * which means the chart still reads correctly in greyscale, in print, and with
 * any colour vision.
 *
 * Every bar is labelled with its count, so nothing depends on comparing
 * lengths by eye either.
 */
@Component({
  selector: 'pf-workforce-charts',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pf-grid">
      <figure class="pf-chart">
        <figcaption>
          <h3>NI category</h3>
          <p class="pf-muted">
            The category sets which National Insurance rates apply. A is the standard case;
            the rest carry reliefs or deferments.
          </p>
        </figcaption>
        @for (bar of niCategories(); track bar.label) {
          <div class="pf-bar">
            <span class="pf-bar__label">{{ bar.label }}</span>
            <span class="pf-bar__track">
              <span
                class="pf-bar__fill"
                [style.width.%]="bar.share"
                [style.background]="bar.fill"
              ></span>
            </span>
            <span class="pf-bar__value">{{ bar.count }}</span>
          </div>
        }
      </figure>

      <figure class="pf-chart">
        <figcaption>
          <h3>Tax code treatment</h3>
          <p class="pf-muted">
            Grouped by how PAYE treats the code, not by the code itself - 1257L and 1185L take
            the same path with a different allowance.
          </p>
        </figcaption>
        @for (bar of taxTreatments(); track bar.label) {
          <div class="pf-bar">
            <span class="pf-bar__label">{{ bar.label }}</span>
            <span class="pf-bar__track">
              <span
                class="pf-bar__fill"
                [style.width.%]="bar.share"
                [style.background]="bar.fill"
              ></span>
            </span>
            <span class="pf-bar__value">{{ bar.count }}</span>
          </div>
        }
      </figure>
    </div>
  `,
  styles: [
    CHART_TOKENS,
    `
      .pf-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
        gap: 16px;
        margin-top: 16px;
      }

      .pf-chart {
        margin: 0;
        padding: 20px 22px;
        background: var(--pf-color-surface);
        border: 1px solid var(--pf-color-border);
        border-radius: var(--pf-radius);
        box-shadow: var(--pf-shadow);
      }

      figcaption h3 {
        margin: 0 0 4px;
        font-size: 16px;
      }

      .pf-muted {
        margin: 0 0 16px;
        color: var(--pf-color-ink-muted);
        font-size: 13px;
        line-height: 1.5;
      }

      .pf-bar {
        display: grid;
        grid-template-columns: minmax(120px, auto) 1fr 40px;
        align-items: center;
        gap: 10px;
        margin-bottom: 7px;
      }

      .pf-bar__label {
        font-size: 13px;
        color: var(--pf-color-ink-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .pf-bar__track {
        height: 14px;
        border-radius: 4px;
        background: var(--pf-chart-grid);
        overflow: hidden;
      }

      .pf-bar__fill {
        display: block;
        height: 100%;
        border-radius: 4px;
        min-width: 3px;
      }

      .pf-bar__value {
        font-size: 13px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        text-align: right;
      }
    `,
  ],
})
export class WorkforceChartsComponent {
  readonly employees = input.required<Employee[]>();

  readonly niCategories = computed<Bar[]>(() =>
    this.tally(this.employees().map((e) => e.ni_category)).map((bar) => ({
      ...bar,
      label: `Category ${bar.label}`,
    })),
  );

  readonly taxTreatments = computed<Bar[]>(() =>
    this.tally(this.employees().map((e) => treatmentOf(e.tax_code))),
  );

  /** Counts, largest first, each sized and coloured against the largest. */
  private tally(values: string[]): Bar[] {
    const counts = new Map<string, number>();
    for (const value of values) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    const max = Math.max(1, ...sorted.map(([, count]) => count));
    return sorted.map(([label, count]) => ({
      label,
      count,
      share: (count / max) * 100,
      fill: sequentialStep(count, max),
    }));
  }
}

/**
 * How PAYE will treat a tax code, rather than the code itself.
 *
 * A hundred employees produce a long tail of numeric codes that all behave
 * identically, and a chart with forty one-person bars says nothing. What
 * matters operationally is which of the six paths a code takes.
 */
export function treatmentOf(taxCode: string): string {
  const code = taxCode.trim().toUpperCase();
  const nonCumulative = /\s?(M1|W1|X)$/.test(code);
  const base = code.replace(/\s?(M1|W1|X)$/, '');
  const suffix = nonCumulative ? ' (week 1 / month 1)' : '';

  if (base === 'NT') {
    return 'NT - no tax';
  }
  if (base === 'BR') {
    return `BR - all at basic rate${suffix}`;
  }
  if (base === 'D0') {
    return `D0 - all at higher rate${suffix}`;
  }
  if (base === 'D1') {
    return `D1 - all at additional rate${suffix}`;
  }
  if (base === '0T') {
    return `0T - no allowance${suffix}`;
  }
  if (base.startsWith('K')) {
    return `K code - negative allowance${suffix}`;
  }
  return `Standard allowance${suffix}`;
}
