/**
 * Sorting and searching for the list screens.
 *
 * The Employees screen is the first to need either, and the second is not far
 * behind, so the logic lives here as plain functions rather than inside a
 * component. That also means it can be tested without standing up a TestBed.
 */
export type SortDirection = 'asc' | 'desc';

export interface SortState {
  key: string;
  direction: SortDirection;
}

/**
 * What clicking a column header does: first click sorts ascending, second
 * descending, third puts the list back in the order the API returned it.
 * Clicking a different column always starts that column at ascending.
 */
export function nextSort(current: SortState | null, key: string): SortState | null {
  if (!current || current.key !== key) {
    return { key, direction: 'asc' };
  }
  return current.direction === 'asc' ? { key, direction: 'desc' } : null;
}

export function isEmpty(value: unknown): boolean {
  return value === null || value === undefined || value === '';
}

/**
 * Orders two cell values. Numbers compare as numbers; everything else compares
 * as text, with digit runs read as numbers so EMP-9 sorts before EMP-10, and
 * case ignored. The en-GB locale keeps accented names where a UK reader
 * expects them.
 */
export function compareValues(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }
  return String(a).localeCompare(String(b), 'en-GB', { numeric: true, sensitivity: 'base' });
}

/**
 * Returns a sorted copy. Empty cells always go last, whichever direction is
 * chosen - a job title of "-" is not "the smallest job title", and putting
 * blanks first on a descending sort buries the rows somebody is looking for.
 * Ties keep the order the API returned, so the sort is stable.
 */
export function sortRows<T>(
  rows: readonly T[],
  sort: SortState | null,
  value: (row: T, key: string) => unknown,
): T[] {
  if (!sort) {
    return [...rows];
  }
  const direction = sort.direction === 'asc' ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, cell: value(row, sort.key) }))
    .sort((x, y) => {
      const xEmpty = isEmpty(x.cell);
      const yEmpty = isEmpty(y.cell);
      if (xEmpty || yEmpty) {
        return xEmpty === yEmpty ? x.index - y.index : xEmpty ? 1 : -1;
      }
      return compareValues(x.cell, y.cell) * direction || x.index - y.index;
    })
    .map(({ row }) => row);
}

/**
 * Free-text search across several fields. Every word typed has to appear
 * somewhere in the combined text, in any order, so "smith london" narrows
 * rather than widens. Case is ignored; a blank query matches everything.
 */
export function matchesQuery(
  query: string,
  fields: readonly (string | null | undefined)[],
): boolean {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) {
    return true;
  }
  const haystack = fields
    .filter((f): f is string => !!f)
    .join(' ')
    .toLowerCase();
  return terms.every((term) => haystack.includes(term));
}
