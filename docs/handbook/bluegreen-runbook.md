# Blue/green release runbook

Owner: DevOps. Operational companion to `docs/07-deployment.md`.

This is the procedure for the M5 release and every release after it. It is
written **before** the dry run rather than after it, so that M5-15 has something
specific to execute and disprove -- a dry run against an unwritten procedure
only tells you the deployment worked on the day.

Two of the steps below are not part of a generic blue/green procedure. They are
here because payroll has two hazards that most services do not.

## 1. The two payroll-specific hazards

**A pay run in flight.** A pay run is *calculated* first and *committed*
separately. Between those two steps the figures exist but the ledger entry does
not. If the image changes in between, the commit is written by an engine that
did not produce the figures — and the ledger stops being the record of what was
calculated. `scripts/check-no-open-pay-runs.sh` blocks the release; it is a
pre-flight gate, not a warning.

**One database, two versions.** Blue and green share a schema. A migration that
drops or renames anything breaks the slot still serving live traffic.
`scripts/check-migrations-additive.sh` blocks the release. Destructive changes
are not banned — they are split across two releases.

## 2. Release window

Releases go out **between pay cycles**, not on a fixed day. For the current
client that means after the monthly run commits and before the next period
opens — roughly the 5th to the 20th.

Never on the 25th to the 3rd. That is the monthly run window, and no release is
urgent enough to justify deploying into it.

## 3. Sequence

| # | Step | Reversible | Gate |
|---|---|---|---|
| 1 | Pre-flight checks | n/a | Both scripts pass |
| 2 | Build and push images | Yes | Tagged with the release version |
| 3 | Apply migrations | **No** | Additive-only check passed |
| 4 | Deploy green | Yes | Green is not serving traffic |
| 5 | Verify green directly | Yes | See §5 |
| 6 | Cut over | Yes | Manual, explicit `cutover: true` |
| 7 | Hold blue | Yes | One full pay cycle |

Step 3 is the only irreversible one, which is precisely why the check in front
of it is a hard gate.

## 4. Migrations across a blue/green window

Safe in a single release:

- `ADD COLUMN` nullable, or with a default
- `CREATE TABLE`, `CREATE INDEX CONCURRENTLY`
- Widening a type — `varchar(20)` to `varchar(40)`
- Adding an enum value

Requires two releases:

- `DROP COLUMN` — release N stops writing it, release N+1 drops it
- `RENAME` — release N adds the new name and writes both, release N+1 drops
  the old
- `NOT NULL` on an existing column — release N backfills, release N+1 constrains
- Narrowing a type

The rule in one line: **after the migration, the previous image must still
work.** If it would not, the change is not one release.

`20260814_0006_widen_payroll_line_item_type` is the worked example — widening a
type is additive, so it went out in one release.

## 5. Verifying green

Health and version checks confirm the deployment. They do not confirm the
release is correct. The check that matters:

> Recalculate a **committed** pay run on green. Compare the result against its
> stored `ledger_entry_hash`.

Same inputs must produce the same figures. If the hash differs, the release
changes historic payroll — stop, do not cut over. That is a correctness
failure, not a deployment failure, and rolling forward would file different
numbers to HMRC than the ones already reported.

This is the step the dry run exists to prove. Verifying that green is *up*
tells you nothing about whether it is *right*, and "right" is the only thing
that matters when the output is what gets filed to HMRC.

## 6. Cutover and rollback

Cutover is a traffic switch. Blue stays running, unchanged, for one full pay
cycle.

Rollback is therefore switching traffic back — seconds, no redeploy, no image
pull. The exception is the schema: migrations already applied stay applied,
which is why step 3 is gated on being additive. If blue still works against the
new schema, rollback is complete. That is the whole reason for the constraint.

Retiring blue is a separate, deliberate action after a clean pay cycle.

## 7. What the dry run must demonstrate — M5-15

The dry run runs this procedure against staging on the M5 candidate. It is not
a smoke test of the deployment tooling; it is an attempt to make each of these
fail.

| # | Check | Passes when |
|---|---|---|
| 1 | Open pay run gate | A deliberately open pay run **blocks** the release |
| 2 | Destructive migration gate | A planted `DROP COLUMN` **blocks** the release |
| 3 | Additive migration | `0006`, a widening, is allowed through |
| 4 | Green deploy | Green serves on its own hostname, blue untouched |
| 5 | Version check | Green reports the candidate version |
| 6 | **Recalculation** | A committed pay run recalculates to an identical `ledger_entry_hash` |
| 7 | Cutover | Public traffic moves to green |
| 8 | Rollback | Traffic returns to blue in under 30 seconds, no redeploy |

Checks 1 and 2 are written as **negative** tests on purpose. A gate that has
never refused anything has not been shown to work — it has only been shown not
to fire.

Check 6 is the one that would stop a release. The other seven are deployment
mechanics and can be retried; a hash mismatch means the candidate changes
historic payroll, and no amount of retrying fixes that.

Record the outcome against this table on M5-15 rather than in a chat thread, so
the next release has something to compare against.
