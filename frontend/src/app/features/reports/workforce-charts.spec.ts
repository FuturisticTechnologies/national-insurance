import { treatmentOf } from './workforce-charts.component';

describe('treatmentOf', () => {
  it('groups every numeric allowance code together', () => {
    // 1257L and 1185L take the same path with a different allowance. Charting
    // them apart produces a long tail of one-person bars that says nothing.
    expect(treatmentOf('1257L')).toBe('Standard allowance');
    expect(treatmentOf('1185L')).toBe('Standard allowance');
    expect(treatmentOf('944T')).toBe('Standard allowance');
  });

  it('names the flat-rate codes', () => {
    expect(treatmentOf('BR')).toBe('BR - all at basic rate');
    expect(treatmentOf('D0')).toBe('D0 - all at higher rate');
    expect(treatmentOf('D1')).toBe('D1 - all at additional rate');
  });

  it('separates NT and 0T, which look similar and behave oppositely', () => {
    // NT deducts nothing; 0T deducts from the first pound.
    expect(treatmentOf('NT')).toBe('NT - no tax');
    expect(treatmentOf('0T')).toBe('0T - no allowance');
  });

  it('recognises K codes by their prefix, whatever the number', () => {
    expect(treatmentOf('K475')).toBe('K code - negative allowance');
    expect(treatmentOf('K9999')).toBe('K code - negative allowance');
  });

  it('carries the non-cumulative marker through, in all three spellings', () => {
    for (const suffix of ['M1', 'W1', 'X']) {
      expect(treatmentOf(`1257L ${suffix}`)).toBe('Standard allowance (week 1 / month 1)');
      expect(treatmentOf(`BR${suffix}`)).toBe('BR - all at basic rate (week 1 / month 1)');
    }
  });

  it('does not treat NT as non-cumulative, since no tax is no tax either way', () => {
    expect(treatmentOf('NT M1')).toBe('NT - no tax');
  });

  it('is case and whitespace insensitive', () => {
    expect(treatmentOf('  br  ')).toBe('BR - all at basic rate');
    expect(treatmentOf('k475')).toBe('K code - negative allowance');
  });
});
