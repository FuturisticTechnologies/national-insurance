import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { environment } from '../../../environments/environment';
import { PF_PAGE_STYLES } from '../../shared/page-styles';

/**
 * A slot for a Power BI report, and an honest account of what it needs.
 *
 * Embedding a Power BI report is not a matter of pasting a URL. It needs a
 * workspace and a report that exist in your tenant, an Entra app registration
 * with Power BI permissions, and an embed token minted server-side per viewer -
 * a token is short-lived and scoped to a report, which is exactly why it cannot
 * be baked into a front-end build.
 *
 * None of that exists for this deployment, so rather than shipping a decorative
 * iframe pointing at nothing, this component shows what is missing and how to
 * supply it. Fill in `environment.powerBiEmbedUrl` and the report renders; leave
 * it empty and the screen says so instead of showing a broken frame.
 *
 * The charts elsewhere on this screen are not placeholders for this. They read
 * live payroll data from the API and work today.
 */
@Component({
  selector: 'pf-power-bi',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pf-card">
      <div class="pf-card__head">
        <h2>{{ title() }}</h2>
        @if (configured()) {
          <span class="pf-pill pf-pill--active">connected</span>
        } @else {
          <span class="pf-pill">not configured</span>
        }
      </div>

      @if (configured()) {
        <div class="pf-frame">
          <iframe
            [src]="safeUrl()"
            [title]="title()"
            frameborder="0"
            allowfullscreen
          ></iframe>
        </div>
      } @else {
        <p class="pf-muted">
          No Power BI report is connected to this environment. The slot is wired and will render a
          report as soon as one is configured - it needs four things that cannot be invented here:
        </p>
        <ol class="pf-steps">
          <li>
            A <strong>workspace and report</strong> in your Power BI tenant, with this payroll
            database or an export of it as its dataset.
          </li>
          <li>
            An <strong>Entra app registration</strong> granted the Power BI service permissions,
            and a service principal added to that workspace.
          </li>
          <li>
            An <strong>embed token endpoint</strong> on the API. Tokens are short-lived and scoped
            per report and per viewer, so they are minted server-side on request - a token in a
            front-end build would be both expired and over-shared.
          </li>
          <li>
            <code>powerBiEmbedUrl</code> set in the environment file, pointing at that report.
          </li>
        </ol>
        <p class="pf-muted">
          Until then the charts above read live data from the payroll API directly, which needs
          none of the above.
        </p>
      }
    </section>
  `,
  styles: [
    PF_PAGE_STYLES,
    `
      .pf-card__head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
      }

      .pf-card__head h2 {
        margin: 0;
      }

      .pf-frame {
        margin-top: 16px;
        position: relative;
        padding-top: 56.25%;
        border-radius: var(--pf-radius);
        overflow: hidden;
        border: 1px solid var(--pf-color-border);
      }

      .pf-frame iframe {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
      }

      .pf-steps {
        margin: 12px 0 0;
        padding-left: 20px;
        font-size: 14px;
        line-height: 1.6;
        color: var(--pf-color-ink-muted);
      }

      .pf-steps li {
        margin-bottom: 8px;
      }
    `,
  ],
})
export class PowerBiComponent {
  readonly title = input('Power BI');

  readonly configured = computed(() => Boolean(environment.powerBiEmbedUrl));

  /**
   * Only an app.powerbi.com URL is ever put in a frame.
   *
   * The value comes from a build-time environment file rather than from user
   * input, but a report URL is exactly the kind of setting that gets pasted in
   * from an email, and an iframe src is a place a javascript: URL would run.
   */
  safeUrl(): string {
    const url = environment.powerBiEmbedUrl ?? '';
    try {
      const parsed = new URL(url);
      const allowed =
        parsed.protocol === 'https:' &&
        (parsed.hostname === 'app.powerbi.com' || parsed.hostname.endsWith('.powerbi.com'));
      return allowed ? url : '';
    } catch {
      return '';
    }
  }
}
