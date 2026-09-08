import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';

import { AuthService } from '../services/auth.service';

/**
 * Endpoints that must not carry a bearer token.
 *
 * Only the two that issue one. Everything else on the API gets the token if
 * there is one - sending it to a public endpoint such as /health costs
 * nothing, and the alternative costs a great deal.
 *
 * This used to be the other way round: a list of paths that WOULD get a token,
 * and anything not on it went out bare. That fails open. /tax-code-history was
 * never added to the list, so the Tax codes screen called the API with no
 * Authorization header, got 401 "Authentication required", and - because the
 * screen loads its history, employees and catalogue together - reported "No
 * employees yet" alongside the error. Two wrong statements from one missing
 * line, on a screen that had been shipped and reviewed.
 *
 * Inverted, a new endpoint is authenticated by default and the only way to
 * make one anonymous is to say so here, deliberately.
 */
const TOKEN_FREE_PATHS = ['/auth/login', '/auth/csrf'];

export const authTokenInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (TOKEN_FREE_PATHS.some((path) => req.url.includes(path))) {
    return next(req);
  }

  const token = auth.token();
  const request = token
    ? req.clone({
        setHeaders: tenantHeaders(token, auth.tenantId()),
      })
    : req;

  // With no token, the request goes out as it is and the API decides. That is
  // better than guessing here which paths need one - the server is the only
  // thing that actually knows, and a 401 is handled below either way.
  return next(request).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        auth.logout();
        void router.navigateByUrl('/login');
      }
      return throwError(() => error);
    }),
  );
};

function tenantHeaders(token: string, tenantId: string | null): Record<string, string> {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (tenantId) {
    headers['X-Tenant-ID'] = tenantId;
  }
  return headers;
}
