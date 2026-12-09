import { nextOffset, pageRange, previousOffset, rangeLabel } from './pagination.component';

describe('pageRange', () => {
  it('describes a full first page that has more behind it', () => {
    expect(pageRange(0, 25, true)).toEqual({ from: 1, to: 25, total: null });
  });

  it('knows the total once the last page is reached', () => {
    expect(pageRange(50, 7, false)).toEqual({ from: 51, to: 57, total: 57 });
  });

  it('returns null for an empty page', () => {
    expect(pageRange(0, 0, false)).toBeNull();
    expect(pageRange(100, 0, false)).toBeNull();
  });
});

describe('rangeLabel', () => {
  it('marks an open-ended total with a plus', () => {
    expect(rangeLabel(pageRange(0, 25, true))).toBe('Showing 1–25 of 25+');
  });

  it('shows the exact total on the last page', () => {
    expect(rangeLabel(pageRange(50, 7, false))).toBe('Showing 51–57 of 57');
  });

  it('uses UK thousands separators', () => {
    expect(rangeLabel(pageRange(900, 100, false))).toBe('Showing 901–1,000 of 1,000');
  });

  it('says so when a page has no rows', () => {
    expect(rangeLabel(null)).toBe('No rows on this page');
  });
});

describe('previousOffset and nextOffset', () => {
  it('steps by one page', () => {
    expect(nextOffset(0, 25)).toBe(25);
    expect(previousOffset(50, 25)).toBe(25);
  });

  it('works for other page sizes', () => {
    expect(nextOffset(50, 50)).toBe(100);
    expect(previousOffset(100, 50)).toBe(50);
  });

  it('never goes below the first row', () => {
    expect(previousOffset(10, 25)).toBe(0);
    expect(previousOffset(0, 25)).toBe(0);
  });
});
