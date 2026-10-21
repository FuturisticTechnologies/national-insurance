import { SortState, compareValues, matchesQuery, nextSort, sortRows } from './table-sort';

describe('nextSort', () => {
  it('starts a new column at ascending', () => {
    expect(nextSort(null, 'name')).toEqual({ key: 'name', direction: 'asc' });
    expect(nextSort({ key: 'email', direction: 'desc' }, 'name')).toEqual({
      key: 'name',
      direction: 'asc',
    });
  });

  it('cycles ascending, descending, then back to unsorted', () => {
    const first = nextSort(null, 'name');
    const second = nextSort(first, 'name');
    expect(second).toEqual({ key: 'name', direction: 'desc' });
    expect(nextSort(second, 'name')).toBeNull();
  });
});

describe('compareValues', () => {
  it('reads digit runs as numbers so EMP-9 comes before EMP-10', () => {
    expect(compareValues('EMP-9', 'EMP-10')).toBeLessThan(0);
  });

  it('ignores case', () => {
    expect(compareValues('alice', 'ALICE')).toBe(0);
  });

  it('compares numbers numerically', () => {
    expect(compareValues(2, 10)).toBeLessThan(0);
  });
});

describe('sortRows', () => {
  const rows = [
    { id: 1, name: 'Charlie', title: 'Analyst' },
    { id: 2, name: 'alice', title: null },
    { id: 3, name: 'Bob', title: 'Director' },
  ];
  const value = (row: (typeof rows)[number], key: string) => row[key as 'name' | 'title'];
  const ids = (list: typeof rows) => list.map((r) => r.id);

  it('returns the rows unchanged when no sort is set', () => {
    expect(ids(sortRows(rows, null, value))).toEqual([1, 2, 3]);
  });

  it('sorts ascending and descending', () => {
    const asc: SortState = { key: 'name', direction: 'asc' };
    expect(ids(sortRows(rows, asc, value))).toEqual([2, 3, 1]);
    expect(ids(sortRows(rows, { ...asc, direction: 'desc' }, value))).toEqual([1, 3, 2]);
  });

  it('keeps empty cells last in both directions', () => {
    const asc = sortRows(rows, { key: 'title', direction: 'asc' }, value);
    const desc = sortRows(rows, { key: 'title', direction: 'desc' }, value);
    expect(ids(asc)).toEqual([1, 3, 2]);
    expect(ids(desc)).toEqual([3, 1, 2]);
  });

  it('keeps the original order for ties', () => {
    const tied = [
      { id: 1, name: 'Sam', title: 'A' },
      { id: 2, name: 'sam', title: 'B' },
      { id: 3, name: 'SAM', title: 'C' },
    ];
    const sorted = sortRows(tied, { key: 'name', direction: 'desc' }, (r) => r.name);
    expect(sorted.map((r) => r.id)).toEqual([1, 2, 3]);
  });

  it('does not mutate the input', () => {
    sortRows(rows, { key: 'name', direction: 'asc' }, value);
    expect(ids(rows)).toEqual([1, 2, 3]);
  });
});

describe('matchesQuery', () => {
  const fields = ['Alice Smith', 'alice@example.com', 'EMP-0001', 'AB123456C'];

  it('matches everything on a blank query', () => {
    expect(matchesQuery('', fields)).toBe(true);
    expect(matchesQuery('   ', fields)).toBe(true);
  });

  it('matches any field, ignoring case', () => {
    expect(matchesQuery('SMITH', fields)).toBe(true);
    expect(matchesQuery('ab123456c', fields)).toBe(true);
    expect(matchesQuery('emp-0001', fields)).toBe(true);
  });

  it('needs every word to match, in any order', () => {
    expect(matchesQuery('smith alice', fields)).toBe(true);
    expect(matchesQuery('smith bob', fields)).toBe(false);
  });

  it('copes with null fields', () => {
    expect(matchesQuery('alice', [null, undefined, 'Alice'])).toBe(true);
  });
});
