import {
  ACCOUNTS_OFFICE_REFERENCE,
  NINO,
  PAYE_REFERENCE,
  SLUG,
  enumLabel,
  formatDate,
  formatDateTime,
  humanize,
  periodLabel,
  taxYearLabel,
  toSlug,
} from './uk-formats';

describe('NINO', () => {
  it('accepts a well-formed number', () => {
    for (const value of ['AB123456C', 'JG501234D', 'ZR501234A', 'ab123456c']) {
      expect(NINO.test(value)).withContext(value).toBe(true);
    }
  });

  it('rejects QQ123456C, which HMRC uses in documentation and never issues', () => {
    expect(NINO.test('QQ123456C')).toBe(false);
  });

  it('rejects the letters HMRC never issues in the first position', () => {
    // D, F, I, Q, U and V. Getting the character class wrong here is the easy
    // mistake, and it fails open - every one of these would be accepted.
    for (const value of ['DA123456A', 'FA123456A', 'IA123456A', 'QA123456A', 'UA123456A', 'VA123456A']) {
      expect(NINO.test(value)).withContext(value).toBe(false);
    }
  });

  it('rejects O in the second position', () => {
    expect(NINO.test('AO123456A')).toBe(false);
  });

  it('rejects a suffix outside A-D', () => {
    expect(NINO.test('AB123456E')).toBe(false);
    expect(NINO.test('AB123456')).toBe(false);
  });

  it('rejects the wrong number of digits', () => {
    expect(NINO.test('AB12345C')).toBe(false);
    expect(NINO.test('AB1234567C')).toBe(false);
  });

  it('is anchored, so a valid number inside other text does not pass', () => {
    expect(NINO.test('NI: QQ123456C please')).toBe(false);
  });
});

describe('PAYE_REFERENCE', () => {
  it('accepts three digits, a slash and an office reference', () => {
    expect(PAYE_REFERENCE.test('123/AB45678')).toBe(true);
    expect(PAYE_REFERENCE.test('083/A1')).toBe(true);
  });

  it('rejects a missing or misplaced slash', () => {
    expect(PAYE_REFERENCE.test('123AB45678')).toBe(false);
    expect(PAYE_REFERENCE.test('12/3AB45678')).toBe(false);
  });
});

describe('ACCOUNTS_OFFICE_REFERENCE', () => {
  it('accepts the 123PA00012345 form', () => {
    expect(ACCOUNTS_OFFICE_REFERENCE.test('123PA00012345')).toBe(true);
  });

  it('rejects a wrong-length numeric tail', () => {
    expect(ACCOUNTS_OFFICE_REFERENCE.test('123PA0001234')).toBe(false);
    expect(ACCOUNTS_OFFICE_REFERENCE.test('123PA000123456')).toBe(false);
  });

  it('requires the literal P', () => {
    expect(ACCOUNTS_OFFICE_REFERENCE.test('123XA00012345')).toBe(false);
  });
});

describe('toSlug', () => {
  it('lower-cases and hyphenates', () => {
    expect(toSlug('Snovasys Futuristic Technologies')).toBe('snovasys-futuristic-technologies');
  });

  it('collapses runs of punctuation rather than leaving empty segments', () => {
    expect(toSlug('Acme  &  Co. Ltd')).toBe('acme-co-ltd');
  });

  it('does not leave a leading or trailing hyphen', () => {
    expect(toSlug('  Acme Ltd.  ')).toBe('acme-ltd');
  });

  it('always produces something the slug validator accepts', () => {
    for (const name of ['Snovasys Ltd', 'Acme  &  Co.', 'ABC 123']) {
      expect(SLUG.test(toSlug(name))).withContext(name).toBe(true);
    }
  });
});

describe('taxYearLabel', () => {
  it('renders the two-year span the tax year actually spans', () => {
    expect(taxYearLabel(2026)).toBe('2026/27');
    expect(taxYearLabel(2025)).toBe('2025/26');
  });

  it('pads the end year across a century boundary', () => {
    // 2099/00, not 2099/0. Far off, but the padding is free.
    expect(taxYearLabel(2099)).toBe('2099/00');
  });
});

describe('periodLabel', () => {
  it('counts monthly payrolls in tax months', () => {
    expect(periodLabel('monthly', 5)).toBe('Month 5');
  });

  it('counts every other frequency in tax weeks', () => {
    // HMRC reports fortnightly and four-weekly payrolls on a week number too.
    expect(periodLabel('weekly', 22)).toBe('Week 22');
    expect(periodLabel('fortnightly', 11)).toBe('Week 11');
    expect(periodLabel('four_weekly', 5)).toBe('Week 5');
  });
});

describe('formatDate', () => {
  it('writes an ISO date the UK way', () => {
    expect(formatDate('2024-04-06')).toBe('6 Apr 2024');
    expect(formatDate('2026-12-25')).toBe('25 Dec 2026');
  });

  it('keeps September as Sep whatever the browser locale says', () => {
    expect(formatDate('2026-09-03')).toBe('3 Sep 2026');
  });

  it('drops the time from a full timestamp rather than failing', () => {
    expect(formatDate('2024-04-06T00:00:00Z')).toBe('6 Apr 2024');
  });

  it('returns a malformed date unchanged', () => {
    expect(formatDate('2024-13-01')).toBe('2024-13-01');
    expect(formatDate('06/04/2024')).toBe('06/04/2024');
  });

  it('shows the placeholder for a missing date', () => {
    expect(formatDate(null)).toBe('-');
    expect(formatDate(undefined, 'Open-ended')).toBe('Open-ended');
  });
});

describe('humanize', () => {
  it('turns a code into a readable phrase', () => {
    expect(humanize('director_ni_method')).toBe('Director ni method');
    expect(humanize('non-cumulative')).toBe('Non cumulative');
  });
});

describe('enumLabel', () => {
  it('prefers the catalogue wording', () => {
    expect(enumLabel('four_weekly', [{ code: 'four_weekly', label: 'Every 4 weeks' }])).toBe(
      'Every 4 weeks',
    );
  });

  it('falls back to the built-in labels', () => {
    expect(enumLabel('hmrc_notice')).toBe('HMRC notice');
    expect(enumLabel('non_cumulative')).toBe('Non-cumulative');
  });

  it('humanises a code it has never seen', () => {
    expect(enumLabel('on_leave')).toBe('On leave');
  });

  it('shows a dash for an empty value', () => {
    expect(enumLabel(null)).toBe('-');
    expect(enumLabel('')).toBe('-');
  });
});

describe('formatDateTime', () => {
  it('renders a UTC timestamp in British Summer Time', () => {
    expect(formatDateTime('2026-07-01T12:30:00Z')).toBe('1 Jul 2026, 13:30');
  });

  it('moves a late-evening UTC time over midnight into the next London day', () => {
    expect(formatDateTime('2026-06-30T23:30:00+00:00')).toBe('1 Jul 2026, 00:30');
  });

  it('leaves winter time alone', () => {
    expect(formatDateTime('2026-01-15T09:05:00Z')).toBe('15 Jan 2026, 09:05');
  });

  it('reads a timestamp with no offset as UTC', () => {
    expect(formatDateTime('2026-07-01T12:30:00')).toBe('1 Jul 2026, 13:30');
  });

  it('returns unparseable input unchanged', () => {
    expect(formatDateTime('not a date')).toBe('not a date');
    expect(formatDateTime(null)).toBe('-');
  });
});
