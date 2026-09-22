import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { CHART_TOKENS } from '../../shared/chart-palette';
import { toPence } from '../../shared/money';

export interface LiabilityPoint {
  label: string;
  paye: string;
  employeeNi: string;
  employerNi: string;
  currency: string;
}

interface Segment {
  key: 'paye' | 'employeeNi' | 'employerNi';
  name: string;
  pence: number;
  width: number;
  offset: number;
}

interface Row {
  label: string;
  total: number;
  segments: Segment[];
}

const SERIES_NAMES: Record<Segment['key'], string> = {
  paye: 'PAYE',
  employeeNi: 'Employee NI',
  employerNi: 'Employer NI',
};

/**
 * What the employer owes HMRC each period, split into its three parts.
 *
 * A stacked horizontal bar rather than three lines or a pie: the question is
 * "how big is the bill and what is it made of", which is one magnitude with a
 * composition - and the period labels are words, which read far better along a
 * vertical axis than rotated under a horizontal one.
 *
 * Three series and no more. The palette was validated for colour-vision
 * deficiency at three slots; a fourth would put two colours on screen that
 * fail the separation gate. There is nothing to add here anyway - PAYE plus
 * both halves of NI is the whole liability.
 *
 * Colour is never the only encoding: every segment carries its value, the
 * legend names each series, and the same numbers appear in the table below the
 * chart on the Reports screen.
 */
@Component({
  selector: 'pf-liability-chart',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <figure class="pf-chart">
      <figcaption>
        <h3>{{ title() }}</h3>
        <p class="pf-muted">{{ caption() }}</p>
      </figcaption>

      <ul class="pf-legend">
        @for (key of legendKeys; track key) {
          <li>
            <span class="pf-swatch" [style.background]="colour(key)"></span>
            {{ names[key] }}
          </li>
        }
      </ul>

      <div class="pf-rows">
        @for (row of rows(); track row.label) {
          <div class="pf-row">
            <span class="pf-row__label">{{ row.label }}</span>
            <div
              class="pf-row__track"
              role="img"
              [attr.aria-label]="describe(row)"
            >
              @for (seg of row.segments; track seg.key) {
                <span
                  class="pf-seg"
                  [style.left.%]="seg.offset"
                  [style.width.%]="seg.width"
                  [style.background]="colour(seg.key)"
                  [title]="names[seg.key] + ': ' + money(seg.pence)"
                ></span>
              }
            </div>
            <span class="pf-row__total">{{ money(row.total) }}</span>
          </div>
        }
      </div>
    </figure>
  `,
  styles: [
    CHART_TOKENS,
    `
      .pf-chart {
        margin: 0;
        padding: 20px 22px;
        background: var(--pf-color-surface);
        border: 1px solid var(--pf-color-border);
        border-radius: var(--pf-radius);
        box-shadow: var(--pf-shadow);
      }

      figcaption h3 {
        margin: 0;
        font-size: 16px;
      }

      .pf-muted {
        margin: 4px 0 0;
        color: var(--pf-color-ink-muted);
        font-size: 13px;
      }

      .pf-legend {
        display: flex;
        flex-wrap: wrap;
        gap: 16px;
        margin: 16px 0 0;
        padding: 0;
        list-style: none;
        font-size: 12px;
        color: var(--pf-color-ink-muted);
      }

      .pf-legend li {
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .pf-swatch {
        width: 10px;
        height: 10px;
        border-radius: 2px;
      }

      .pf-rows {
        margin-top: 16px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .pf-row {
        display: grid;
        grid-template-columns: minmax(90px, auto) 1fr minmax(90px, auto);
        align-items: center;
        gap: 12px;
      }

      .pf-row__label {
        font-size: 13px;
        color: var(--pf-color-ink-muted);
        white-space: nowrap;
      }

      .pf-row__total {
        font-size: 13px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        text-align: right;
        white-space: nowrap;
      }

      .pf-row__track {
        position: relative;
        height: 18px;
        border-radius: 4px;
        background: var(--pf-chart-grid);
        overflow: hidden;
      }

      .pf-seg {
        position: absolute;
        top: 0;
        bottom: 0;
        /* A 2px surface gap between adjacent fills, so the boundary is a shape
           and not only a colour change. */
        border-right: 2px solid var(--pf-chart-surface);
      }

      .pf-seg:last-child {
        border-right: none;
        border-radius: 0 4px 4px 0;
      }

      .pf-seg:first-child {
        border-radius: 4px 0 0 4px;
      }
    `,
  ],
})
export class LiabilityChartComponent {
  readonly points = input.required<LiabilityPoint[]>();
  readonly title = input('Due to HMRC by period');
  readonly caption = input('PAYE plus both halves of National Insurance.');

  readonly names = SERIES_NAMES;
  readonly legendKeys: Segment['key'][] = ['paye', 'employeeNi', 'employerNi'];

  readonly rows = computed<Row[]>(() => {
    const points = this.points();
    // Every bar is measured against the largest period, so the lengths are
    // comparable across rows rather than each row filling its own track.
    const totals = points.map((p) => toPence(p.paye) + toPence(p.employeeNi) + toPence(p.employerNi));
    const max = Math.max(1, ...totals);

    return points.map((point, index) => {
      const parts: { key: Segment['key']; pence: number }[] = [
        { key: 'paye', pence: toPence(point.paye) },
        { key: 'employeeNi', pence: toPence(point.employeeNi) },
        { key: 'employerNi', pence: toPence(point.employerNi) },
      ];
      let offset = 0;
      const segments: Segment[] = parts.map((part) => {
        const width = (part.pence / max) * 100;
        const segment: Segment = {
          key: part.key,
          name: SERIES_NAMES[part.key],
          pence: part.pence,
          width,
          offset,
        };
        offset += width;
        return segment;
      });
      return { label: point.label, total: totals[index], segments };
    });
  });

  colour(key: Segment['key']): string {
    return {
      paye: 'var(--pf-series-1)',
      employeeNi: 'var(--pf-series-2)',
      employerNi: 'var(--pf-series-3)',
    }[key];
  }

  money(pence: number): string {
    return `£${(pence / 100).toLocaleString('en-GB', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }

  /** The row as a sentence, for anyone reading with a screen reader. */
  describe(row: Row): string {
    const parts = row.segments.map((s) => `${s.name} ${this.money(s.pence)}`).join(', ');
    return `${row.label}: ${this.money(row.total)} total - ${parts}`;
  }
}
