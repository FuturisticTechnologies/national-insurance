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

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * An API date (2024-04-06) the way a UK reader writes it: 6 Apr 2024.
 *
 * The string is split rather than passed through Date. new Date('2024-04-06')
 * is midnight UTC, and anywhere west of Greenwich that is still the 5th - on
 * a tax-year boundary that is the difference between two tax years. Month
 * names come from the table above because en-GB's own short form of September
 * is "Sept" in some browsers and "Sep" in others.
 *
 * A value that is not a date comes back untouched rather than as "NaN Undefined".
 */
export function formatDate(value: string | null | undefined, empty = '-'): string {
  if (!value) {
    return empty;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  const month = match ? MONTHS[Number(match[2]) - 1] : undefined;
  return match && month ? `${Number(match[3])} ${month} ${match[1]}` : value;
}

export interface CatalogueEntry {
  code: string;
  label: string;
}

/**
 * Labels for the codes the framework catalogue does not cover. Contract types
 * and pay frequencies are in the catalogue and are looked up there first, so
 * a new one added on the server needs no change here.
 */
const ENUM_LABELS: Record<string, string> = {
  cumulative: 'Cumulative',
  non_cumulative: 'Non-cumulative',
  manual: 'Manual entry',
  hmrc_notice: 'HMRC notice',
  employee_create: 'Set when hired',
  p45: 'P45',
  p46: 'P46',
  annual: 'Annual',
  alternative: 'Alternative',
  active: 'Active',
  superseded: 'Superseded',
};

/** 'director_ni_method' becomes 'Director ni method' - a last resort, but readable. */
export function humanize(code: string): string {
  const text = code.replace(/[_-]+/g, ' ').trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1).toLowerCase() : code;
}

/**
 * The label to show for an enum code: the catalogue's own wording if it has
 * one, then the table above, then a humanised version of the code itself.
 */
export function enumLabel(
  code: string | null | undefined,
  catalogue?: readonly CatalogueEntry[],
): string {
  if (!code) {
    return '-';
  }
  return catalogue?.find((c) => c.code === code)?.label ?? ENUM_LABELS[code] ?? humanize(code);
}

const LONDON_PARTS = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/**
 * A timestamp in UK local time: 1 Jul 2026, 13:30.
 *
 * The API sends UTC. A pay run calculated at 00:30 on 1 July is 1 July in
 * London but 30 June in UTC, and the payslip date has to be the London one.
 * A timestamp with no offset is read as UTC, because that is what the API
 * means by it; the browser would otherwise read it as local time.
 */
export function formatDateTime(value: string | null | undefined, empty = '-'): string {
  if (!value) {
    return empty;
  }
  const hasOffset = /(Z|[+-]\d{2}:?\d{2})$/i.test(value);
  const date = new Date(hasOffset ? value : `${value}Z`);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  const parts = Object.fromEntries(LONDON_PARTS.formatToParts(date).map((p) => [p.type, p.value]));
  return `${Number(parts['day'])} ${MONTHS[Number(parts['month']) - 1]} ${parts['year']}, ${parts['hour']}:${parts['minute']}`;
}
