"""Generate a demo workforce and import it through the API.

Why the API rather than the database: the point of a demo dataset is that it
looks like data the product produced. Writing rows directly would skip employee
number allocation, the tax code history that every employee create writes, the
idempotency keys and the tenant checks - and would happily create records the
application itself would reject.

Nothing here is random in the sense of arbitrary. The distributions are chosen
to exercise the payroll engine rather than to fill a table:

  - salaries spread across all three income tax bands, including a few above
    100,000 where the personal allowance starts to taper
  - a handful under the NI primary threshold, who pay no employee NI
  - every NI category the engine supports, weighted towards A as a real
    workforce is
  - directors on both the annual and alternative NI methods
  - tax codes including BR, D0, NT, K codes and week 1/month 1 markers
  - a few leavers and people on leave, who must be skipped by a pay run
  - weekly, fortnightly, four-weekly and monthly contracts

Usage:

    python scripts/seed_demo_workforce.py --count 100
    python scripts/seed_demo_workforce.py --api https://host --count 25

The seed is fixed, so the same command produces the same people. Re-running it
creates a second set: the API has no delete, and this script will not pretend
otherwise.
"""
from __future__ import annotations

import argparse
import random
import sys
from datetime import date, timedelta

import httpx

DEFAULT_API = "http://127.0.0.1:8000"
DEFAULT_EMAIL = "admin@payrollfuturistic.co.uk"
DEFAULT_PASSWORD = "Admin12345!"

FIRST_NAMES = [
    "Amelia", "Oliver", "Priya", "Daniel", "Aisha", "Callum", "Grace", "Rhys",
    "Sofia", "Ethan", "Niamh", "Marcus", "Leila", "Owen", "Chloe", "Idris",
    "Freya", "Jacob", "Zara", "Harun", "Isla", "Theo", "Meera", "Finlay",
    "Rosa", "Kai", "Anaya", "Struan", "Bethan", "Yusuf", "Elsie", "Roman",
]
LAST_NAMES = [
    "Hartley", "Okafor", "Raman", "Whitfield", "Ahmed", "MacLeod", "Bennett",
    "Nkemelu", "Fairbrother", "Osei", "Lindqvist", "Grewal", "Thorne", "Devlin",
    "Castellanos", "Ferreira", "Bright", "Kowalski", "Aduba", "Pemberton",
    "Iqbal", "Sandoval", "Kelleher", "Farrow", "Nakamura", "Boateng",
]
JOB_TITLES = [
    "Payroll Administrator", "Software Engineer", "Financial Analyst",
    "Customer Support Adviser", "Warehouse Operative", "HR Business Partner",
    "Site Supervisor", "Data Engineer", "Account Manager", "Quality Inspector",
    "Delivery Driver", "Compliance Officer", "Product Designer", "Team Lead",
]

# Weighted towards A, as any real workforce is, but every category the engine
# knows how to calculate appears at least once in a hundred people.
NI_CATEGORY_WEIGHTS = {
    "A": 62, "M": 8, "H": 4, "C": 5, "B": 3, "J": 4,
    "Z": 3, "V": 2, "F": 2, "I": 2, "S": 2, "L": 1, "N": 1, "X": 1,
}

# Tax codes worth having in a demo set, because each one takes a different path
# through the PAYE calculation.
TAX_CODE_WEIGHTS = {
    "1257L": 66,      # the standard allowance
    "1257L M1": 6,    # non-cumulative
    "BR": 7,          # everything at basic rate, common for a second job
    "D0": 4,          # everything at higher rate
    "D1": 2,          # everything at additional rate
    "NT": 2,          # no tax
    "0T": 4,          # no allowance, banded from the first pound
    "K475": 5,        # negative allowance, exercises the 50% cap
    "1185L": 4,       # a P6 uplift
}

PAY_FREQUENCY_WEIGHTS = {"monthly": 74, "weekly": 14, "fortnightly": 6, "four_weekly": 6}
CONTRACT_TYPE_WEIGHTS = {"permanent": 80, "fixed_term": 10, "apprentice": 6, "casual": 4}
STATUS_WEIGHTS = {"active": 92, "on_leave": 5, "leaver": 3}

# Salary bands, chosen so the workforce straddles every threshold that matters.
SALARY_BANDS = [
    #  weight, low,     high,   what it exercises
    (10, 9_000, 12_500),      # below the NI primary threshold and the personal allowance
    (26, 12_600, 24_000),     # basic rate
    (30, 24_000, 45_000),     # basic rate, above both NI thresholds
    (20, 45_000, 70_000),     # crosses the upper earnings limit and higher rate
    (9, 70_000, 100_000),     # higher rate
    (5, 100_001, 160_000),    # personal allowance taper and additional rate
]

# HMRC never issues these as the first letter of an NI number, and O is never
# the second. Generating one would be rejected by the API's own validator.
NI_FIRST = "ABCEGHJKLMNOPRSTWXYZ".replace("O", "")
NI_SECOND = "ABCEGHJKLMNPRSTWXYZ"
NI_SUFFIX = "ABCD"


def _weighted(rng: random.Random, weights: dict[str, int]) -> str:
    return rng.choices(list(weights), weights=list(weights.values()), k=1)[0]


def _ni_number(rng: random.Random, used: set[str]) -> str:
    while True:
        candidate = (
            rng.choice(NI_FIRST)
            + rng.choice(NI_SECOND)
            + f"{rng.randrange(1_000_000):06d}"
            + rng.choice(NI_SUFFIX)
        )
        # BG, GB, KN, NK, NT, TN and ZZ are reserved prefixes.
        if candidate[:2] in {"BG", "GB", "KN", "NK", "NT", "TN", "ZZ"}:
            continue
        if candidate in used:
            continue
        used.add(candidate)
        return candidate


def _salary(rng: random.Random) -> int:
    weights = [band[0] for band in SALARY_BANDS]
    low, high = rng.choices([(b[1], b[2]) for b in SALARY_BANDS], weights=weights, k=1)[0]
    # Rounded to 500, the way salaries are actually set.
    return int(round(rng.uniform(low, high) / 500) * 500)


def build_workforce(count: int, seed: int) -> list[dict]:
    rng = random.Random(seed)
    used_ni: set[str] = set()
    used_email: set[str] = set()
    today = date.today()
    people: list[dict] = []

    for index in range(count):
        first = rng.choice(FIRST_NAMES)
        last = rng.choice(LAST_NAMES)
        email = f"{first}.{last}{index}".lower().replace(" ", "") + "@example.co.uk"
        if email in used_email:
            continue
        used_email.add(email)

        # Anything from eleven years ago to last month, so year-to-date figures
        # and length-of-service both vary.
        started = today - timedelta(days=rng.randrange(30, 4_000))
        is_director = rng.random() < 0.05
        status = _weighted(rng, STATUS_WEIGHTS)

        people.append(
            {
                "employee": {
                    "first_name": first,
                    "last_name": last,
                    "email": email,
                    "national_insurance_number": _ni_number(rng, used_ni),
                    "tax_code": _weighted(rng, TAX_CODE_WEIGHTS),
                    "ni_category": _weighted(rng, NI_CATEGORY_WEIGHTS),
                    "is_director": is_director,
                    "director_ni_method": (
                        rng.choice(["annual", "alternative"]) if is_director else "annual"
                    ),
                    "employment_start_date": started.isoformat(),
                    "employment_status": status,
                    "job_title": rng.choice(JOB_TITLES),
                },
                "contract": {
                    "contract_type": _weighted(rng, CONTRACT_TYPE_WEIGHTS),
                    "pay_frequency": _weighted(rng, PAY_FREQUENCY_WEIGHTS),
                    "annual_salary": f"{_salary(rng)}.00",
                    "weekly_hours": f"{rng.choice([16, 21, 25, 30, 35, 37.5, 40]):.2f}",
                    "effective_from": started.isoformat(),
                    "is_primary": True,
                    "currency": "GBP",
                },
            }
        )
    return people


def _login(client: httpx.Client, api: str, email: str, password: str) -> dict[str, str]:
    response = client.post(
        f"{api}/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    response.raise_for_status()
    body = response.json()
    return {
        "Authorization": f"Bearer {body['access_token']}",
        "X-Tenant-ID": body["tenant_id"],
    }


def import_workforce(api: str, people: list[dict], email: str, password: str) -> int:
    created = 0
    with httpx.Client(timeout=30.0) as client:
        headers = _login(client, api, email, password)
        for index, person in enumerate(people, start=1):
            response = client.post(
                f"{api}/api/v1/employees",
                json=person["employee"],
                headers={**headers, "Idempotency-Key": f"seed-employee-{index}"},
            )
            if response.status_code == 409:
                print(f"  {index:3d} exists already, skipped")
                continue
            if response.status_code != 201:
                print(f"  {index:3d} FAILED {response.status_code}: {response.text[:160]}")
                continue

            employee = response.json()
            contract = client.post(
                f"{api}/api/v1/employment-contracts",
                json={**person["contract"], "employee_id": employee["id"]},
                headers={**headers, "Idempotency-Key": f"seed-contract-{index}"},
            )
            if contract.status_code != 201:
                # An employee without a contract is not payable, so this is
                # worth shouting about rather than counting as a success.
                print(
                    f"  {index:3d} {employee['employee_number']} created but the "
                    f"contract FAILED {contract.status_code}: {contract.text[:120]}"
                )
                continue
            created += 1
            if index % 10 == 0:
                print(f"  {index:3d} imported")
    return created


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--api", default=DEFAULT_API)
    parser.add_argument("--count", type=int, default=100)
    parser.add_argument("--seed", type=int, default=20260908)
    parser.add_argument("--email", default=DEFAULT_EMAIL)
    parser.add_argument("--password", default=DEFAULT_PASSWORD)
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Print a summary of the generated workforce without importing it.",
    )
    args = parser.parse_args()

    people = build_workforce(args.count, args.seed)

    salaries = sorted(int(float(p["contract"]["annual_salary"])) for p in people)
    categories: dict[str, int] = {}
    codes: dict[str, int] = {}
    for person in people:
        categories[person["employee"]["ni_category"]] = (
            categories.get(person["employee"]["ni_category"], 0) + 1
        )
        codes[person["employee"]["tax_code"]] = codes.get(person["employee"]["tax_code"], 0) + 1

    print(f"{len(people)} people, seed {args.seed}")
    print(f"  salary   min {salaries[0]:,}  median {salaries[len(salaries) // 2]:,}  "
          f"max {salaries[-1]:,}")
    print(f"  NI cats  {dict(sorted(categories.items(), key=lambda kv: -kv[1]))}")
    print(f"  codes    {dict(sorted(codes.items(), key=lambda kv: -kv[1]))}")
    print(f"  directors {sum(1 for p in people if p['employee']['is_director'])}")

    if args.dry_run:
        return 0

    print(f"Importing into {args.api} ...")
    created = import_workforce(args.api, people, args.email, args.password)
    print(f"Done: {created} employees with contracts.")
    return 0 if created else 1


if __name__ == "__main__":
    sys.exit(main())
