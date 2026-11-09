import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';

import { ToastService } from '../services/toast.service';

/**
 * What to tell the user about a failed request, or null if a toast would only
 * add noise.
 *
 * Only the failures the user did not cause and the calling screen cannot
 * explain get one. A 400 or 422 is a validation message that belongs next to
 * the field, a 404 belongs to the screen that asked, and a 401 is already
 * handled by sending the user to sign in. A 403, a 5xx and a dead network are
 * different: nothing on the page says what happened, and without a toast the
 * click just appears to do nothing.
 */
export function toastMessageFor(error: HttpErrorResponse): string | null {
  if (error.status === 0) {
    return 'Cannot reach the server. Check your connection and try again.';
  }
  if (error.status === 403) {
    return 'You do not have permission to do that.';
  }
  if (error.status >= 500) {
    return 'The server hit a problem. Try again in a moment.';
  }
  return null;
}

export const httpErrorInterceptor: HttpInterceptorFn = (req, next) => {
  const toast = inject(ToastService);

  return next(req).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse) {
        const message = toastMessageFor(error);
        if (message) {
          toast.error(message);
        }
      }
      // The error is re-thrown untouched so each screen can still show its own
      // inline message; the toast is in addition, not instead.
      return throwError(() => error);
    }),
  );
};
