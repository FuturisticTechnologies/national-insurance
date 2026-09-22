import { HttpErrorResponse } from '@angular/common/http';

import { describeError } from './api-error';

describe('describeError', () => {
  it('passes a plain string detail through', () => {
    const err = new HttpErrorResponse({
      status: 409,
      error: { detail: 'An employee with that NI number already exists.' },
    });
    expect(describeError(err)).toBe('An employee with that NI number already exists.');
  });

  it('names the field for a FastAPI validation error', () => {
    // This is the shape that used to render as "[object Object]".
    const err = new HttpErrorResponse({
      status: 422,
      error: {
        detail: [
          {
            loc: ['body', 'national_insurance_number'],
            msg: 'string does not match regex',
            type: 'value_error.str.regex',
          },
        ],
      },
    });
    expect(describeError(err)).toBe('national_insurance_number: string does not match regex');
  });

  it('joins several validation errors', () => {
    const err = new HttpErrorResponse({
      status: 422,
      error: {
        detail: [
          { loc: ['body', 'email'], msg: 'value is not a valid email address' },
          { loc: ['body', 'employment_start_date'], msg: 'invalid date format' },
        ],
      },
    });
    expect(describeError(err)).toBe(
      'email: value is not a valid email address; employment_start_date: invalid date format',
    );
  });

  it('copes with a detail entry that has no loc', () => {
    const err = new HttpErrorResponse({ status: 422, error: { detail: [{ msg: 'nope' }] } });
    expect(describeError(err)).toBe('nope');
  });

  it('falls back to the transport message when there is no detail', () => {
    // A network failure or a CORS rejection has no body at all.
    const err = new HttpErrorResponse({ status: 0, statusText: 'Unknown Error' });
    expect(describeError(err)).toContain('Http failure');
  });

  it('does not throw on something that is not an error object', () => {
    expect(describeError(null)).toBe('Unknown error');
    expect(describeError('boom')).toBe('Unknown error');
  });
});
