import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/**
 * The three states every data screen has besides "here is the data": still
 * loading, failed, and nothing there.
 *
 * Each screen used to write its own - a bare "Loading..." paragraph, an error
 * paragraph in whatever colour that file's author remembered, and an empty
 * block with a slightly different margin. The Employees screen was showing
 * err.message, which for an HTTP failure is "Http failure response for
 * http://...: 500 Internal Server Error", and none of them offered a way to
 * try again.
 */

/** A spinner and a label, announced to screen readers as a status update. */
@Component({
  selector: 'pf-loading',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="pf-loading" role="status" aria-live="polite">
      <span class="pf-loading__spinner" aria-hidden="true"></span>
      {{ label() }}
    </p>
  `,
  styles: [
    `
      .pf-loading {
        display: flex;
        align-items: center;
        gap: 10px;
        margin: 24px 0 0;
        font-size: 14px;
        color: var(--pf-color-ink-muted);
      }

      .pf-loading__spinner {
        width: 14px;
        height: 14px;
        border: 2px solid var(--pf-color-border);
        border-top-color: var(--pf-color-primary);
        border-radius: 50%;
        animation: pf-spin 0.8s linear infinite;
      }

      @keyframes pf-spin {
        to {
          transform: rotate(360deg);
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .pf-loading__spinner {
          animation: none;
        }
      }
    `,
  ],
})
export class PfLoadingComponent {
  readonly label = input('Loading...');
}

/**
 * A failed load. The message is expected to come from describeError, not from
 * err.message, so a validation or permission failure reads as a sentence.
 * Retry is on by default; a screen that cannot usefully retry turns it off.
 */
@Component({
  selector: 'pf-error-banner',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pf-banner" role="alert">
      <div>
        <strong>{{ title() }}</strong>
        <p>{{ message() }}</p>
      </div>
      @if (retryable()) {
        <button type="button" class="pf-banner__retry" (click)="retry.emit()">Retry</button>
      }
    </div>
  `,
  styles: [
    `
      .pf-banner {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        padding: 14px 16px;
        color: #7f1d1d;
        background: #fef2f2;
        border: 1px solid var(--pf-color-danger);
        border-radius: var(--pf-radius);
      }

      .pf-banner p {
        margin: 4px 0 0;
        font-size: 14px;
      }

      .pf-banner__retry {
        padding: 8px 16px;
        font: inherit;
        font-weight: 600;
        font-size: 14px;
        color: var(--pf-color-danger);
        background: #fff;
        border: 1px solid var(--pf-color-danger);
        border-radius: var(--pf-radius);
        cursor: pointer;
      }

      .pf-banner__retry:hover {
        background: #fee2e2;
      }
    `,
  ],
})
export class PfErrorBannerComponent {
  readonly title = input('Something went wrong');
  readonly message = input.required<string>();
  readonly retryable = input(true);

  readonly retry = output<void>();
}
