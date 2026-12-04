import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { PF_PAGE_STYLES } from './page-styles';

/**
 * Pagination arithmetic for the list screens.
 *
 * The API returns a bare array with no total, so the screens ask for one row
 * more than a page and treat the extra row as "there is a next page". That
 * means the total is only known on the last page; until then the label says
 * "of 50+" rather than inventing a number.
 */
export interface PageRange {
  from: number;
  to: number;
  /** Null while there are more rows beyond this page. */
  total: number | null;
}

export function pageRange(offset: number, count: number, hasMore: boolean): PageRange | null {
  if (count <= 0) {
    return null;
  }
  return { from: offset + 1, to: offset + count, total: hasMore ? null : offset + count };
}

export function rangeLabel(range: PageRange | null): string {
  if (!range) {
    return 'No rows on this page';
  }
  const format = (n: number) => n.toLocaleString('en-GB');
  const total = range.total === null ? `${format(range.to)}+` : format(range.total);
  return `Showing ${format(range.from)}–${format(range.to)} of ${total}`;
}

export function previousOffset(offset: number, pageSize: number): number {
  return Math.max(0, offset - pageSize);
}

export function nextOffset(offset: number, pageSize: number): number {
  return offset + pageSize;
}

/**
 * Previous / next controls, a rows-per-page selector and a "Showing X-Y"
 * label. It holds no state of its own: the screen owns the offset and page
 * size (in its URL) and is told what to do through the two outputs.
 */
@Component({
  selector: 'pf-pagination',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="pf-pager" aria-label="Pagination">
      <p class="pf-muted pf-pager__range" aria-live="polite">{{ label() }}</p>

      <div class="pf-field pf-pager__size">
        <label for="pf-page-size">Rows per page</label>
        <select id="pf-page-size" (change)="onPageSize($event)">
          @for (size of pageSizes(); track size) {
            <option [value]="size" [selected]="size === pageSize()">{{ size }}</option>
          }
        </select>
      </div>

      <div class="pf-pager__buttons">
        <button
          type="button"
          class="pf-button pf-button--ghost"
          [disabled]="offset() === 0"
          (click)="previous()"
        >
          Previous
        </button>
        <span class="pf-muted">Page {{ page() }}</span>
        <button
          type="button"
          class="pf-button pf-button--ghost"
          [disabled]="!hasMore()"
          (click)="next()"
        >
          Next
        </button>
      </div>
    </nav>
  `,
  styles: [
    PF_PAGE_STYLES,
    `
      .pf-pager {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 16px;
        margin-top: 16px;
      }

      .pf-pager__range {
        margin-right: auto;
        font-size: 13px;
      }

      .pf-pager__size {
        flex-direction: row;
        align-items: center;
      }

      .pf-pager__size select {
        padding: 6px 8px;
      }

      .pf-pager__buttons {
        display: flex;
        align-items: center;
        gap: 12px;
        font-size: 13px;
      }
    `,
  ],
})
export class PaginationComponent {
  readonly offset = input.required<number>();
  readonly pageSize = input.required<number>();
  /** Rows on the current page. */
  readonly count = input.required<number>();
  readonly hasMore = input(false);
  readonly pageSizes = input<readonly number[]>([25, 50, 100]);

  /** Emits the offset of the page the user asked for. */
  readonly pageChange = output<number>();
  readonly pageSizeChange = output<number>();

  readonly label = computed(() =>
    rangeLabel(pageRange(this.offset(), this.count(), this.hasMore())),
  );
  readonly page = computed(() => Math.floor(this.offset() / this.pageSize()) + 1);

  previous(): void {
    this.pageChange.emit(previousOffset(this.offset(), this.pageSize()));
  }

  next(): void {
    this.pageChange.emit(nextOffset(this.offset(), this.pageSize()));
  }

  onPageSize(event: Event): void {
    this.pageSizeChange.emit(Number((event.target as HTMLSelectElement).value));
  }
}
