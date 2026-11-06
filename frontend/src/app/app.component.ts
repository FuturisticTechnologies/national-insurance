import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { AuthService } from './core/services/auth.service';
import { ToastHostComponent } from './shared/toast-host.component';

interface NavItem {
  label: string;
  link: string;
  exact: boolean;
  /** Any one of these is enough to see the item. Empty means always visible. */
  permissions: string[];
}

/**
 * The navigation is filtered by the permissions on the token.
 *
 * This is not a security control - the API checks the same claims on every
 * request, and a link somebody types by hand is refused there. It is so that a
 * payroll viewer is not shown four screens that will all say 403, and so an
 * employee with self-service access sees the one screen that is theirs rather
 * than the whole back office.
 */
const NAV: NavItem[] = [
  { label: 'Dashboard', link: '/', exact: true, permissions: [] },
  { label: 'My payroll', link: '/me', exact: false, permissions: [] },
  { label: 'Employers', link: '/organisation', exact: false, permissions: ['employees:read'] },
  { label: 'Employees', link: '/employees', exact: false, permissions: ['employees:read'] },
  {
    label: 'Contracts',
    link: '/contracts',
    exact: false,
    permissions: ['contracts:manage', 'employees:read'],
  },
  { label: 'Tax codes', link: '/tax-codes', exact: false, permissions: ['employees:read'] },
  { label: 'Payroll framework', link: '/framework', exact: false, permissions: ['employees:read'] },
  { label: 'Payroll runs', link: '/pay-runs', exact: false, permissions: ['payroll:read'] },
  { label: 'Payslips', link: '/payslips', exact: false, permissions: ['payroll:read'] },
  { label: 'Reports', link: '/reports', exact: false, permissions: ['payroll:read'] },
  {
    label: 'Administration',
    link: '/admin',
    exact: false,
    permissions: ['rbac:manage', 'tenants:manage'],
  },
  { label: 'System health', link: '/health', exact: false, permissions: [] },
];

@Component({
  selector: 'pf-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ToastHostComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pf-shell">
      <aside class="pf-sidebar">
        <div class="pf-brand">
          <span class="pf-brand__mark">PF</span>
          <div class="pf-brand__text">
            <strong>PayrollFuturistic</strong>
            <small>Snovasys - UK HMRC-ready</small>
          </div>
        </div>

        <nav class="pf-nav">
          @for (item of visibleNav(); track item.link) {
            <a
              [routerLink]="item.link"
              routerLinkActive="pf-nav__item--active"
              [routerLinkActiveOptions]="{ exact: item.exact }"
              class="pf-nav__item"
            >
              {{ item.label }}
            </a>
          }
        </nav>

        <footer class="pf-sidebar__footer">
          @if (auth.authenticated()) {
            <small class="pf-role">{{ roleLabel() }}</small>
            <button type="button" class="pf-logout" (click)="logout()">Sign out</button>
          }
          <small>Milestone 5 - Aug&nbsp;2026</small>
        </footer>
      </aside>

      <main class="pf-main">
        <router-outlet />
      </main>
    </div>

    <pf-toast-host />
  `,
  styles: [
    `
      :host {
        display: block;
        height: 100%;
      }

      .pf-shell {
        display: grid;
        grid-template-columns: 260px 1fr;
        min-height: 100vh;
      }

      .pf-sidebar {
        background: var(--pf-color-primary);
        color: #fff;
        padding: 24px 20px;
        display: flex;
        flex-direction: column;
        gap: 24px;
      }

      .pf-brand {
        display: flex;
        align-items: center;
        gap: 12px;
      }

      .pf-brand__mark {
        width: 40px;
        height: 40px;
        border-radius: 8px;
        background: var(--pf-color-accent);
        color: #072a43;
        display: grid;
        place-items: center;
        font-weight: 800;
      }

      .pf-brand__text strong {
        display: block;
        font-size: 15px;
      }

      .pf-brand__text small {
        opacity: 0.75;
        font-size: 11px;
      }

      .pf-nav {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .pf-nav__item {
        color: #dbeafe;
        padding: 10px 12px;
        border-radius: 8px;
        font-size: 14px;
      }

      .pf-nav__item:hover {
        background: rgba(255, 255, 255, 0.06);
        text-decoration: none;
      }

      .pf-nav__item--active {
        background: rgba(255, 255, 255, 0.12);
        color: #fff;
      }

      .pf-role {
        display: block;
        margin-bottom: 8px;
        font-size: 11px;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        opacity: 0.75;
      }

      .pf-sidebar__footer {
        margin-top: auto;
        opacity: 0.6;
      }

      .pf-logout {
        display: block;
        width: 100%;
        margin-bottom: 10px;
        border: 1px solid rgba(255, 255, 255, 0.22);
        border-radius: 8px;
        background: transparent;
        color: #fff;
        padding: 8px 10px;
        cursor: pointer;
      }

      .pf-main {
        padding: 32px 40px;
        overflow-y: auto;
      }

      @media (max-width: 760px) {
        .pf-shell {
          grid-template-columns: 1fr;
        }

        .pf-sidebar {
          position: static;
        }
      }
    `,
  ],
})
export class AppComponent {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  visibleNav(): NavItem[] {
    if (!this.auth.authenticated()) {
      return NAV.filter((item) => item.link === '/health');
    }
    return NAV.filter((item) => item.permissions.length === 0 || this.auth.canAny(item.permissions));
  }

  roleLabel(): string {
    return this.auth.role()?.replace(/_/g, ' ') ?? 'signed in';
  }

  logout(): void {
    this.auth.logout();
    void this.router.navigateByUrl('/login');
  }
}
