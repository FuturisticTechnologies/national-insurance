import { HttpErrorResponse } from '@angular/common/http';

import { toastMessageFor } from './http-error.interceptor';

const failure = (status: number) => new HttpErrorResponse({ status });

describe('toastMessageFor', () => {
  it('reports a dead network, which the browser surfaces as status 0', () => {
    expect(toastMessageFor(failure(0))).toContain('Cannot reach the server');
  });

  it('reports a permission failure', () => {
    expect(toastMessageFor(failure(403))).toBe('You do not have permission to do that.');
  });

  it('reports any server error', () => {
    for (const status of [500, 502, 503]) {
      expect(toastMessageFor(failure(status))).withContext(String(status)).toContain('server');
    }
  });

  it('stays quiet for failures the screen or the auth flow already handles', () => {
    for (const status of [400, 401, 404, 409, 422]) {
      expect(toastMessageFor(failure(status))).withContext(String(status)).toBeNull();
    }
  });
});
