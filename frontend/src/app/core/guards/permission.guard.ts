import { CanActivateFn, Router } from '@angular/router';
import { inject } from '@angular/core';

import { AuthService } from '../services/auth.service';

/**
 * Route guard for a screen that needs a specific permission.
 *
 * Sends somebody who is signed in but not entitled to the dashboard rather
 * than to the login page - being asked to sign in again when you are already
 * signed in reads as a bug, not as a refusal.
 */
export function requirePermission(...permissions: string[]): CanActivateFn {
  return () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    if (!auth.isAuthenticated()) {
      return router.createUrlTree(['/login']);
    }
    return auth.canAny(permissions) ? true : router.createUrlTree(['/']);
  };
}
