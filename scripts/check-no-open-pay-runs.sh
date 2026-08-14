#!/usr/bin/env bash
#
# Refuse a release while a pay run is calculated but not yet committed.
#
# Why: blue and green share a database. A pay run is calculated by one image
# and committed by whichever image serves the commit request. If those are
# different versions, the ledger entry is written by an engine that did not
# produce the figures it is attesting to — and the ledger is supposed to be the
# record of what was actually calculated.
#
# Usage: check-no-open-pay-runs.sh <environment>
set -euo pipefail

environment="${1:?usage: check-no-open-pay-runs.sh <environment>}"

: "${DATABASE_URL_SYNC:?DATABASE_URL_SYNC must be set for ${environment}}"

open_runs=$(
  psql "${DATABASE_URL_SYNC}" -tA -c \
    "SELECT count(*) FROM pay_runs WHERE status = 'calculated';"
)

if [ "${open_runs}" -ne 0 ]; then
  echo "error: ${open_runs} pay run(s) are calculated but not committed in ${environment}." >&2
  echo "       Commit or discard them before releasing — see docs/handbook/bluegreen-runbook.md." >&2
  exit 1
fi

echo "ok: no open pay runs in ${environment}"
