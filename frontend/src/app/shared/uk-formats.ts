/**
 * The UK payroll identifier formats the forms validate against.
 *
 * They live together because they are HMRC's rules rather than this
 * application's, they are easy to get subtly wrong, and a wrong one is not
 * caught by anything until a submission is rejected weeks later. Kept in one
 * file they can be tested directly, which the components could not be without
 * standing up a TestBed.
 */

/**
 * National Insurance number.
 *
 * The excluded letters are HMRC's, not arbitrary: D, F, I, Q, U and V are
 * never the first letter; O is never the second; the prefixes BG, GB, KN, NK,
 * NT, TN and ZZ are reserved; and the suffix is A-D. The reserved prefixes are
 * deliberately not encoded here - they need a lookahead that makes the
 * expression unreadable, and the API rejects them anyway.
 */
export const NINO = /^[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z]\d{6}[A-D]$/i;

/**
 * Employer PAYE reference: three digits for the tax office, then the
 * office's own reference. Appears on every FPS and on the P60.
 */
export const PAYE_REFERENCE = /^\d{3}\/[A-Za-z0-9]{1,10}$/;

/**
 * Accounts Office reference: three digits, "P", a checksum letter, then eight
 * digits. This is what payments to HMRC are matched against, so a wrong one
 * means the money arrives and is not allocated.
 */
export const ACCOUNTS_OFFICE_REFERENCE = /^\d{3}P[A-Za-z]\d{8}$/;

/** Lower-case, hyphen-separated identifier used in URLs. */
export const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Turns a display name into a candidate slug. */
export function toSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * The UK tax year runs 6 April to 5 April, so a single year number is
 * ambiguous on its own. 2026 means 2026/27, and a payslip that says "2026"
 * is the sort of thing that gets queried.
 */
export function taxYearLabel(startYear: number): string {
  const end = (startYear + 1) % 100;
  return `${startYear}/${end.toString().padStart(2, '0')}`;
}

/**
 * What a pay period is called on a payslip. HMRC counts monthly payrolls in
 * tax months and everything else in tax weeks, and RTI reports the two
 * differently, so the label follows the frequency rather than always saying
 * "period".
 */
export function periodLabel(payFrequency: string, periodNumber: number): string {
  return payFrequency === 'monthly'
    ? `Month ${periodNumber}`
    : `Week ${periodNumber}`;
}
