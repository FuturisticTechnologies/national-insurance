/**
 * Styles shared by the screens that list and create records.
 *
 * The first few screens each carried their own copy of the page, table and
 * card rules. That was tolerable at two screens and is not at eight - the
 * table borders had already drifted apart by a pixel between Employees and
 * Payroll runs. Component styles are still scoped per component, so this is
 * a shared source string rather than a global stylesheet: nothing here leaks
 * into a component that does not ask for it.
 */
export const PF_PAGE_STYLES = `
  .pf-page {
    max-width: 1180px;
  }

  .pf-page__header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
  }

  h1 {
    margin: 0 0 4px;
    font-size: 26px;
  }

  h2 {
    margin: 0 0 16px;
    font-size: 18px;
  }

  .pf-muted {
    color: var(--pf-color-ink-muted);
    margin: 0;
  }

  .pf-error {
    color: var(--pf-color-danger);
    margin: 8px 0 0;
    font-size: 13px;
  }

  .pf-ok {
    color: var(--pf-color-accent);
    margin: 8px 0 0;
    font-size: 13px;
    font-weight: 600;
  }

  .pf-card {
    margin-top: 24px;
    padding: 20px 22px;
    background: var(--pf-color-surface);
    border: 1px solid var(--pf-color-border);
    border-radius: var(--pf-radius);
    box-shadow: var(--pf-shadow);
  }

  .pf-empty {
    margin-top: 24px;
    padding: 24px;
    background: var(--pf-color-surface);
    border: 1px dashed var(--pf-color-border);
    border-radius: var(--pf-radius);
  }

  .pf-table-wrap {
    margin-top: 24px;
    overflow-x: auto;
    background: var(--pf-color-surface);
    box-shadow: var(--pf-shadow);
    border-radius: var(--pf-radius);
  }

  .pf-table {
    width: 100%;
    border-collapse: collapse;

    th,
    td {
      padding: 12px 14px;
      text-align: left;
      border-bottom: 1px solid var(--pf-color-border);
      font-size: 14px;
      white-space: nowrap;
    }

    th {
      background: #f1f5f9;
      font-weight: 600;
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--pf-color-ink-muted);
    }

    tbody tr:last-child td {
      border-bottom: none;
    }

    td.pf-num {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
  }

  .pf-toolbar {
    display: flex;
    align-items: flex-end;
    flex-wrap: wrap;
    gap: 16px;
    margin-top: 24px;
  }

  .pf-toolbar__search {
    flex: 1 1 280px;
  }

  .pf-toolbar__count {
    margin-left: auto;
    font-size: 13px;
  }

  .pf-sort {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0;
    font: inherit;
    color: inherit;
    text-transform: inherit;
    letter-spacing: inherit;
    background: none;
    border: none;
    cursor: pointer;
  }

  .pf-sort:hover,
  .pf-sort:focus-visible {
    color: var(--pf-color-primary);
  }

  .pf-sort__icon {
    font-size: 10px;
    opacity: 0.55;
  }

  th[aria-sort='ascending'] .pf-sort__icon,
  th[aria-sort='descending'] .pf-sort__icon {
    opacity: 1;
    color: var(--pf-color-primary);
  }

  .pf-form-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 16px;
  }

  .pf-field {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .pf-field label {
    font-size: 13px;
    font-weight: 600;
    color: var(--pf-color-ink-muted);
  }

  .pf-field input,
  .pf-field select {
    padding: 9px 11px;
    font: inherit;
    font-size: 14px;
    color: var(--pf-color-ink);
    background: var(--pf-color-surface);
    border: 1px solid var(--pf-color-border);
    border-radius: var(--pf-radius);
  }

  .pf-field input:focus,
  .pf-field select:focus {
    outline: 2px solid var(--pf-color-primary);
    outline-offset: 1px;
  }

  .pf-field--invalid input,
  .pf-field--invalid select {
    border-color: var(--pf-color-danger);
  }

  .pf-field__hint {
    font-size: 12px;
    color: var(--pf-color-ink-muted);
  }

  .pf-field__error {
    font-size: 12px;
    color: var(--pf-color-danger);
  }

  .pf-check {
    flex-direction: row;
    align-items: center;
    gap: 8px;
  }

  .pf-check input {
    width: 16px;
    height: 16px;
  }

  .pf-actions {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 20px;
  }

  .pf-button {
    padding: 10px 18px;
    font: inherit;
    font-weight: 600;
    font-size: 14px;
    color: #fff;
    background: var(--pf-color-primary);
    border: 1px solid transparent;
    border-radius: var(--pf-radius);
    cursor: pointer;
  }

  .pf-button:hover:not(:disabled) {
    background: var(--pf-color-primary-strong);
  }

  .pf-button:disabled {
    background: #94a3b8;
    cursor: not-allowed;
  }

  .pf-button--ghost {
    color: var(--pf-color-primary);
    background: transparent;
    border-color: var(--pf-color-border);
  }

  .pf-button--ghost:hover:not(:disabled) {
    background: #eef2f7;
    color: var(--pf-color-primary-strong);
  }

  .pf-link {
    color: var(--pf-color-primary);
    font-weight: 600;
    text-decoration: none;
  }

  .pf-link:hover {
    text-decoration: underline;
  }

  .pf-pill {
    display: inline-block;
    padding: 2px 9px;
    font-size: 12px;
    font-weight: 600;
    border-radius: 999px;
    background: #e2e8f0;
    color: var(--pf-color-ink-muted);
  }

  .pf-pill--active {
    background: #d1fae5;
    color: #065f46;
  }
`;
