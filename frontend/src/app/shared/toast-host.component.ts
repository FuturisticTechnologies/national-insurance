import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { ToastService } from '../core/services/toast.service';

/**
 * Draws the toasts the ToastService holds. It lives once, in the app shell,
 * so a toast raised by a service or an interceptor shows up whichever screen
 * is open. Errors are announced assertively, everything else politely.
 */
@Component({
  selector: 'pf-toast-host',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pf-toasts" role="region" aria-label="Notifications">
      @for (toast of toastService.toasts(); track toast.id) {
        <div
          class="pf-toast"
          [class.pf-toast--success]="toast.kind === 'success'"
          [class.pf-toast--error]="toast.kind === 'error'"
          [class.pf-toast--info]="toast.kind === 'info'"
          [attr.role]="toast.kind === 'error' ? 'alert' : 'status'"
        >
          <span class="pf-toast__message">{{ toast.message }}</span>
          <button
            type="button"
            class="pf-toast__close"
            aria-label="Dismiss notification"
            (click)="toastService.dismiss(toast.id)"
          >
            &times;
          </button>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .pf-toasts {
        position: fixed;
        right: 24px;
        bottom: 24px;
        z-index: 1000;
        display: flex;
        flex-direction: column;
        gap: 8px;
        width: min(380px, calc(100vw - 48px));
        pointer-events: none;
      }

      .pf-toast {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
        padding: 12px 14px;
        font-size: 14px;
        color: var(--pf-color-ink);
        background: var(--pf-color-surface);
        border: 1px solid var(--pf-color-border);
        border-left-width: 4px;
        border-radius: var(--pf-radius);
        box-shadow: var(--pf-shadow);
        pointer-events: auto;
      }

      @keyframes pf-toast-in {
        from {
          opacity: 0;
          transform: translateY(8px);
        }
      }

      @media (prefers-reduced-motion: no-preference) {
        .pf-toast {
          animation: pf-toast-in 0.18s ease-out;
        }
      }

      @media (max-width: 760px) {
        .pf-toasts {
          right: 24px;
          left: 24px;
          width: auto;
        }
      }

      .pf-toast--success {
        border-left-color: var(--pf-color-accent);
      }

      .pf-toast--error {
        border-left-color: var(--pf-color-danger);
      }

      .pf-toast--info {
        border-left-color: var(--pf-color-primary);
      }

      .pf-toast__close {
        padding: 0 2px;
        font-size: 18px;
        line-height: 1;
        color: var(--pf-color-ink-muted);
        background: none;
        border: none;
        cursor: pointer;
      }

      .pf-toast__close:hover {
        color: var(--pf-color-ink);
      }
    `,
  ],
})
export class ToastHostComponent {
  readonly toastService = inject(ToastService);
}
