#!/usr/bin/env bash
#
# Refuse a release whose new migrations are destructive.
#
# Why: during a blue/green window both images run against one schema. A DROP or
# a RENAME breaks the slot still running the old image, which is the slot
# holding live traffic until cutover. Additive changes are safe for both.
#
# A destructive change is not forbidden — it is a two-release change. Add the
# new shape in release N, remove the old one in release N+1 once nothing runs
# the old image.
set -euo pipefail

base="${RELEASE_BASE_REF:-origin/main}"
versions="backend/app/db/migrations/versions"

# Only revisions added since the last release matter; applied ones already ran.
new_files=$(git diff --name-only --diff-filter=A "${base}...HEAD" -- "${versions}" || true)

if [ -z "${new_files}" ]; then
  echo "ok: no new migrations in this release"
  exit 0
fi

status=0
for path in ${new_files}; do
  if grep -nEi "op\.(drop_table|drop_column|drop_constraint|alter_column.*new_column_name)" "${path}"; then
    echo "error: ${path} contains a destructive operation." >&2
    status=1
  fi
done

if [ "${status}" -ne 0 ]; then
  echo "       Split it: add in this release, remove in the next." >&2
  echo "       See docs/handbook/bluegreen-runbook.md §4." >&2
  exit 1
fi

echo "ok: all new migrations are additive"
