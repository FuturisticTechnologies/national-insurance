/**
 * Chart colours, and the reasons they are these ones.
 *
 * Three categorical slots, not eight. The set was run through a
 * colour-vision-deficiency validator: these three clear the all-pairs gates in
 * both light and dark (worst deuteranopia separation dE 9.2, worst
 * normal-vision separation dE 24.0). A fourth slot puts yellow next to orange,
 * which fails the same gate - so where a chart here would need a fourth
 * series, it folds the remainder into one "Other" band instead of inventing a
 * hue.
 *
 * The aqua sits at 2.74:1 against a white surface, under the 3:1 mark. That is
 * allowed only with relief, so every chart using it carries visible value
 * labels and the numbers also appear in a table on the same screen. Colour is
 * never the only way to read anything here.
 *
 * These are deliberately not the brand navy and teal. Brand colours identify
 * the product; series colours identify data, and reusing one for the other
 * means a chart changes meaning when somebody restyles a button.
 */
export const SERIES = {
  /** PAYE income tax. */
  one: 'var(--pf-series-1)',
  /** Employee National Insurance. */
  two: 'var(--pf-series-2)',
  /** Employer National Insurance. */
  three: 'var(--pf-series-3)',
} as const;

/** Light and dark steps for the same three hues, as CSS custom properties. */
export const CHART_TOKENS = `
  :host {
    --pf-series-1: #2a78d6;
    --pf-series-2: #eb6834;
    --pf-series-3: #1baf7a;
    --pf-chart-grid: #e2e8f0;
    --pf-chart-axis: #64748b;
    --pf-chart-surface: #ffffff;
  }

  @media (prefers-color-scheme: dark) {
    :host:where(:not([data-theme='light'])) {
      /* The same three hues, re-stepped for a dark surface rather than
         lightened automatically - an automatic flip fails the contrast gate. */
      --pf-series-1: #3987e5;
      --pf-series-2: #d95926;
      --pf-series-3: #199e70;
      --pf-chart-grid: #334155;
      --pf-chart-axis: #94a3b8;
      --pf-chart-surface: #1a1a19;
    }
  }
`;

/** A single sequential hue for magnitude, light to dark. Never a rainbow. */
export const SEQUENTIAL = [
  '#cde2fb',
  '#9ec5f4',
  '#6da7ec',
  '#3987e5',
  '#2a78d6',
  '#256abf',
  '#184f95',
] as const;

/**
 * The sequential step for a value's position in a range.
 *
 * Ordinal marks must stay readable against the surface, so this never returns
 * a step lighter than index 1 - the two palest steps are for continuous
 * encoding where "nearly nothing" is allowed to recede.
 */
export function sequentialStep(value: number, max: number): string {
  if (max <= 0) {
    return SEQUENTIAL[1];
  }
  const span = SEQUENTIAL.length - 2;
  const index = 1 + Math.min(span, Math.round((value / max) * span));
  return SEQUENTIAL[index];
}
