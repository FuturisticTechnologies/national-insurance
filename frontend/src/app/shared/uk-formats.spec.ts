import {
  ACCOUNTS_OFFICE_REFERENCE,
  NINO,
  PAYE_REFERENCE,
  SLUG,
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
