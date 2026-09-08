/**
 * Adding up money that arrives as decimal strings.
 *
 * The API sends amounts as strings ("1243.33") because they are exact decimals
 * on the server and would stop being exact the moment they became JavaScript
 * numbers. Summing a column with `values.reduce((a, b) => a + +b, 0)` puts
 * them straight back into binary floating point, and 0.1 + 0.2 is famously not
 * 0.3: totalling a few hundred payslips that way drifts by pennies, and a
 * penny out on a PAYE liability is a real reconciliation problem.
 *
 * So the arithmetic happens in integer pence and the string is parsed by
 * splitting on the decimal point rather than by Number(), which never
 * introduces a fraction in the first place.
 *
 * Sterling only, and deliberately: the pay run carries one currency, and a
 * general money type is not wanted here.
 */

/** Exact pence for a decimal string. Throws rather than silently returning NaN. */
export function toPence(value: string): number {
  const match = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) {
    throw new Error(`Not a decimal amount: ${value}`);
  }
  const [, sign, whole, fraction = ''] = match;
  const pence = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return sign ? -pence : pence;
}

/** The decimal string for a whole number of pence. */
export function fromPence(pence: number): string {
  const sign = pence < 0 ? '-' : '';
  const abs = Math.abs(pence);
  return `${sign}${Math.floor(abs / 100)}.${(abs % 100).toString().padStart(2, '0')}`;
}

/** Total of decimal amounts, exact. */
export function sumMoney(values: readonly string[]): string {
  return fromPence(values.reduce((total, value) => total + toPence(value), 0));
}
