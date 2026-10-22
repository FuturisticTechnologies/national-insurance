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
