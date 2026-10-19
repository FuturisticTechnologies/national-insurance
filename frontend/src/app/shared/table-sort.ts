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
