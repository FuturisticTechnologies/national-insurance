import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, switchMap, tap } from 'rxjs';

import { environment } from '../../../environments/environment';

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  tenant_id: string;
  permissions: string[];
}

interface CsrfTokenResponse {
  csrf_token: string;
}

interface LoginPayload {
  email: string;
  password: string;
}

const TOKEN_KEY = 'pf.accessToken';
const TENANT_KEY = 'pf.tenantId';
// The token carries a user id, a role and permissions, but not an email.
// Self-service matches a sign-in to an employee record by email, so the
// address typed at sign-in is kept alongside the token rather than adding a
// claim the API does not issue.
const EMAIL_KEY = 'pf.email';
const TOKEN_EXPIRY_SKEW_MS = 5_000;

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;

  readonly authenticated = signal(this.hasCurrentStoredToken());

  token(): string | null {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) {
      return null;
    }
    if (!this.isTokenCurrent(token)) {
      this.clearStoredSession();
      this.authenticated.set(false);
      return null;
    }
    return token;
  }

  /**
   * The role and permissions the token was issued with.
   *
   * These gate what the interface offers. They do not gate what the system
   * allows - every endpoint checks the same claims server-side, so a token
   * edited in a browser console buys nothing but a screen full of 403s. The
   * point of reading them here is that somebody without payroll:run should not
   * be shown a Run payroll button that is going to refuse them.
   */
  role(): string | null {
    const payload = this.claims();
    return typeof payload?.role === 'string' ? payload.role : null;
  }

  permissions(): string[] {
    const payload = this.claims();
    return Array.isArray(payload?.permissions) ? (payload.permissions as string[]) : [];
  }

  can(permission: string): boolean {
    return this.permissions().includes(permission);
  }

  canAny(permissions: string[]): boolean {
    return permissions.some((p) => this.can(p));
  }

  private claims(): { role?: unknown; permissions?: unknown } | null {
    const token = this.token();
    return token ? (this.decodeJwtPayload(token) as { role?: unknown; permissions?: unknown }) : null;
  }

  tenantId(): string | null {
    return localStorage.getItem(TENANT_KEY);
  }

  email(): string | null {
    return localStorage.getItem(EMAIL_KEY);
  }

  isAuthenticated(): boolean {
    return this.token() !== null;
  }

  login(payload: LoginPayload): Observable<TokenResponse> {
    return this.http.get<CsrfTokenResponse>(`${this.base}/auth/csrf`).pipe(
      switchMap((csrf) =>
        this.http.post<TokenResponse>(`${this.base}/auth/login`, payload, {
          headers: new HttpHeaders({ 'X-CSRF-Token': csrf.csrf_token }),
        }),
      ),
      tap((token) => this.storeToken(token, payload.email)),
    );
  }

  logout(): void {
    this.clearStoredSession();
    this.authenticated.set(false);
  }

  private clearStoredSession(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TENANT_KEY);
    localStorage.removeItem(EMAIL_KEY);
  }

  private storeToken(token: TokenResponse, email: string): void {
    localStorage.setItem(TOKEN_KEY, token.access_token);
    localStorage.setItem(TENANT_KEY, token.tenant_id);
    localStorage.setItem(EMAIL_KEY, email);
    this.authenticated.set(true);
  }

  private hasCurrentStoredToken(): boolean {
    const token = localStorage.getItem(TOKEN_KEY);
    return Boolean(token && this.isTokenCurrent(token));
  }

  private isTokenCurrent(token: string): boolean {
    const payload = this.decodeJwtPayload(token);
    if (!payload?.exp) {
      return false;
    }
    return payload.exp * 1000 > Date.now() + TOKEN_EXPIRY_SKEW_MS;
  }

  private decodeJwtPayload(token: string): { exp?: number; role?: unknown; permissions?: unknown } | null {
    const payload = token.split('.')[1];
    if (!payload) {
      return null;
    }
    try {
      const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
      const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
      return JSON.parse(atob(padded)) as { exp?: number; role?: unknown; permissions?: unknown };
    } catch {
      return null;
    }
  }
}
