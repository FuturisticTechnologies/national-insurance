/**
 * Turns an HttpErrorResponse from the FastAPI backend into a sentence.
 *
 * Validation failures arrive as a list of objects under `detail`, so the
 * obvious `err.error.detail` renders as "[object Object]" - which tells
 * somebody who mistyped an NI number precisely nothing. This pulls the field
 * name and message out of each entry instead.
 */
export function describeError(err: unknown): string {
  const detail = (err as { error?: { detail?: unknown } })?.error?.detail;
  if (typeof detail === 'string') {
    return detail;
  }
  if (Array.isArray(detail)) {
    return detail
      .map((d: { loc?: unknown[]; msg?: string }) => {
        const field = Array.isArray(d.loc) ? d.loc[d.loc.length - 1] : null;
        return field ? `${String(field)}: ${d.msg ?? 'invalid'}` : (d.msg ?? 'invalid');
      })
      .join('; ');
  }
  return (err as { message?: string })?.message ?? 'Unknown error';
}
