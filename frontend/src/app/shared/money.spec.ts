import { fromPence, sumMoney, toPence } from './money';

describe('toPence', () => {
  it('converts a two-decimal amount exactly', () => {
    expect(toPence('1243.33')).toBe(124333);
    expect(toPence('0.01')).toBe(1);
    expect(toPence('0.00')).toBe(0);
  });

  it('pads a single decimal place', () => {
    expect(toPence('5.7')).toBe(570);
  });

  it('handles a whole number with no decimal point', () => {
    expect(toPence('52000')).toBe(5200000);
  });

  it('handles negatives, which is what an adjustment or a refund is', () => {
    expect(toPence('-12.34')).toBe(-1234);
  });

  it('throws on anything that is not an amount', () => {
    // Silently returning NaN would propagate into a total and show as
    // "£NaN" three screens away from the cause.
    expect(() => toPence('')).toThrowError(/Not a decimal amount/);
    expect(() => toPence('twelve')).toThrowError(/Not a decimal amount/);
    expect(() => toPence('1.234')).toThrowError(/Not a decimal amount/);
  });
});

describe('fromPence', () => {
  it('always renders two decimal places', () => {
    expect(fromPence(124333)).toBe('1243.33');
    expect(fromPence(500)).toBe('5.00');
    expect(fromPence(5)).toBe('0.05');
    expect(fromPence(0)).toBe('0.00');
  });

  it('renders negatives with the sign in front of the pounds', () => {
    expect(fromPence(-1234)).toBe('-12.34');
    expect(fromPence(-5)).toBe('-0.05');
  });

  it('round-trips through toPence', () => {
    for (const value of ['0.00', '0.01', '1243.33', '52000.00', '-12.34']) {
      expect(fromPence(toPence(value))).withContext(value).toBe(value);
    }
  });
});

describe('sumMoney', () => {
  it('adds a column exactly', () => {
    expect(sumMoney(['1243.33', '0.00', '1833.33'])).toBe('3076.66');
  });

  it('does not drift the way floating point does', () => {
    // 0.1 + 0.2 === 0.30000000000000004, and the naive reduce over these
    // hundred entries lands 0.01 short of the truth.
    const tenPences = Array.from({ length: 100 }, () => '0.10');
    expect(sumMoney(tenPences)).toBe('10.00');

    expect(sumMoney(['0.10', '0.20'])).toBe('0.30');
  });

  it('is empty-safe', () => {
    expect(sumMoney([])).toBe('0.00');
  });

  it('nets off negatives', () => {
    expect(sumMoney(['100.00', '-25.50'])).toBe('74.50');
  });
});
